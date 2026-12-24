//! Records a workspace as a Git commit without touching the user's index. Each
//! workspace keeps its own index between recordings, so Git only reads the
//! files that changed since the last one.
use super::*;
use sha2::{Digest, Sha256};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime};

/// The error of a recording that did not finish within its limit.
pub(super) const TOO_SLOW: &str = "This repository took too long to record";
/// Indexes of workspaces nobody opened for this long are deleted.
const STALE_INDEX: Duration = Duration::from_secs(30 * 24 * 60 * 60);

/// Indexes in use, so a recording still running in the background and a new
/// one never write the same file.
static CLAIMED: Mutex<BTreeSet<PathBuf>> = Mutex::new(BTreeSet::new());

struct IndexClaim(PathBuf);

impl IndexClaim {
    fn take(path: PathBuf) -> Option<Self> {
        // The guard must be gone, and no claim made, when the index is taken:
        // dropping one locks again and would release the owner's claim.
        let free = CLAIMED.lock().ok()?.insert(path.clone());
        free.then(|| Self(path))
    }
}

impl Drop for IndexClaim {
    fn drop(&mut self) {
        if let Ok(mut claimed) = CLAIMED.lock() {
            claimed.remove(&self.0);
        }
    }
}

struct PrivateIndex(PathBuf);

impl Drop for PrivateIndex {
    fn drop(&mut self) {
        remove_index(&self.0);
    }
}

fn lock_path(index: &Path) -> PathBuf {
    let mut name = index.as_os_str().to_owned();
    name.push(".lock");
    name.into()
}

fn remove_index(index: &Path) {
    let _ = std::fs::remove_file(index);
    let _ = std::fs::remove_file(lock_path(index));
}

fn index_path(indexes: &Path, root: &Path) -> PathBuf {
    let digest = Sha256::digest(root.to_string_lossy().as_bytes());
    let name: String = digest[..12].iter().map(|b| format!("{b:02x}")).collect();
    indexes.join(name)
}

/// Record `root`. With a limit, a slow recording returns `TOO_SLOW` and goes on
/// in the background, which leaves its index ready for the next turn.
pub(super) fn capture_workspace(
    root: &Path,
    reference: &str,
    indexes: &Path,
    limit: Option<Duration>,
) -> Result<String, String> {
    let Some(limit) = limit else {
        return record(root, reference, indexes, &AtomicBool::new(false), true);
    };
    let abandoned = Arc::new(AtomicBool::new(false));
    let (send, receive) = std::sync::mpsc::channel();
    let (root, reference, indexes) = (root.to_owned(), reference.to_owned(), indexes.to_owned());
    let stop = abandoned.clone();
    std::thread::spawn(move || {
        let _ = send.send(record(&root, &reference, &indexes, &stop, false));
    });
    receive.recv_timeout(limit).unwrap_or_else(|_| {
        abandoned.store(true, Ordering::SeqCst);
        Err(TOO_SLOW.into())
    })
}

fn record(
    root: &Path,
    reference: &str,
    indexes: &Path,
    abandoned: &AtomicBool,
    wait: bool,
) -> Result<String, String> {
    if run_git(root, &["config", "--bool", "core.sparseCheckout"])
        .ok()
        .is_some_and(|bytes| bytes.starts_with(b"true"))
    {
        return Err("Workspace checkpoints are unavailable for sparse checkouts".into());
    }
    let born = run_git(root, &["rev-parse", "--verify", "HEAD"]).is_ok();
    let path = index_path(indexes, root);
    let tree = match IndexClaim::take(path) {
        Some(claim) => {
            std::fs::create_dir_all(indexes).map_err(|e| e.to_string())?;
            // Only a crash leaves a lock behind while nobody holds the claim.
            let _ = std::fs::remove_file(lock_path(&claim.0));
            if !claim.0.exists() {
                remove_stale_indexes(indexes);
                seed_index(root, &claim.0);
            }
            reused_tree(root, &claim.0, born).or_else(|_| {
                remove_index(&claim.0);
                fresh_tree(root, &claim.0, born)
            })?
        }
        // The background recording of an earlier turn still owns the index.
        None if !wait => return Err(TOO_SLOW.into()),
        None => {
            let index = PrivateIndex(
                std::env::temp_dir().join(format!("monocode-checkpoint-{}", uuid::Uuid::new_v4())),
            );
            fresh_tree(root, &index.0, born)?
        }
    };
    if abandoned.load(Ordering::SeqCst) {
        return Err(TOO_SLOW.into());
    }
    let commit = git_text(
        durable(
            root,
            &["commit-tree", &tree, "-m", "MonoCode workspace checkpoint"],
        )
        .env("GIT_AUTHOR_NAME", "MonoCode")
        .env("GIT_AUTHOR_EMAIL", "checkpoint@monocode.local")
        .env("GIT_COMMITTER_NAME", "MonoCode")
        .env("GIT_COMMITTER_EMAIL", "checkpoint@monocode.local"),
    )?;
    checked_output(&mut durable(root, &["update-ref", reference, &commit]))?;
    Ok(commit)
}

/// Start from a copy of the user's index: it already knows which files are
/// unchanged. Its time is kept because Git compares file times against it.
fn seed_index(root: &Path, index: &Path) {
    let Ok(source) = git_text(&mut git_command(
        root,
        &["rev-parse", "--git-path", "index"],
    )) else {
        return;
    };
    let source = root.join(source);
    let copied = std::fs::copy(&source, index)
        .and_then(|_| std::fs::metadata(&source)?.modified())
        .and_then(|time| {
            std::fs::OpenOptions::new()
                .write(true)
                .open(index)?
                .set_modified(time)
        });
    if copied.is_err() {
        remove_index(index);
    }
}

fn remove_stale_indexes(indexes: &Path) {
    let Ok(entries) = std::fs::read_dir(indexes) else {
        return;
    };
    for entry in entries.flatten() {
        let old = entry
            .metadata()
            .and_then(|meta| meta.modified())
            .is_ok_and(|time| {
                SystemTime::now()
                    .duration_since(time)
                    .is_ok_and(|age| age > STALE_INDEX)
            });
        if old {
            if let Some(claim) = IndexClaim::take(entry.path()) {
                remove_index(&claim.0);
            }
        }
    }
}

/// The same tree as `fresh_tree`, without reading files Git knows are unchanged.
fn reused_tree(root: &Path, index: &Path, born: bool) -> Result<String, String> {
    if !index.exists() {
        return Err("No saved index".into());
    }
    if born {
        // Back to HEAD, keeping what is known about files that match it.
        with_index(root, index, &["read-tree", "-m", "HEAD"])?;
    }
    let tree = staged_tree(root, index)?;
    // Without a HEAD to go back to, a file ignored since the last recording
    // would stay in the index.
    if !born
        && !with_index(
            root,
            index,
            &["ls-files", "--cached", "--ignored", "--exclude-standard"],
        )?
        .is_empty()
    {
        return Err("The saved index has ignored files".into());
    }
    Ok(tree)
}

fn fresh_tree(root: &Path, index: &Path, born: bool) -> Result<String, String> {
    let start = if born { "HEAD" } else { "--empty" };
    with_index(root, index, &["read-tree", start])?;
    staged_tree(root, index)
}

fn staged_tree(root: &Path, index: &Path) -> Result<String, String> {
    checked_output(durable(root, &["add", "-A", "--", "."]).env("GIT_INDEX_FILE", index))?;
    git_text(durable(root, &["write-tree"]).env("GIT_INDEX_FILE", index))
}

fn with_index(root: &Path, index: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    checked_output(git_command(root, args).env("GIT_INDEX_FILE", index))
}

fn durable(root: &Path, args: &[&str]) -> Command {
    let sync = [
        "-c",
        "core.fsync=objects,reference",
        "-c",
        "core.fsyncMethod=fsync",
    ];
    git_command(root, &[sync.as_slice(), args].concat())
}
