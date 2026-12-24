//! Which of a turn's files were committed while it ran, from the reflog lines
//! added since it started. Files that arrive by a pull, merge or branch switch
//! have no commit of their own there, so they are never taken for the turn's work.
use super::*;

fn reflog_path(root: &Path) -> Option<PathBuf> {
    git_text(&mut git_command(
        root,
        &["rev-parse", "--git-path", "logs/HEAD"],
    ))
    .ok()
    .map(|path| root.join(path))
}

/// Where the next reflog line will start. The file only grows, so this marks
/// the beginning of a turn.
pub(super) fn reflog_end(root: &Path) -> Option<u64> {
    Some(
        std::fs::metadata(reflog_path(root)?)
            .map(|meta| meta.len())
            .unwrap_or(0),
    )
}

/// New commits made here: `commit`, `cherry-pick` and `revert` entries.
fn commits_since(root: &Path, start: u64) -> Vec<String> {
    let Some(log) = reflog_path(root).and_then(|path| std::fs::read(path).ok()) else {
        return Vec::new();
    };
    let Some(added) = usize::try_from(start).ok().and_then(|at| log.get(at..)) else {
        return Vec::new();
    };
    String::from_utf8_lossy(added)
        .lines()
        .filter_map(|line| {
            let (entry, action) = line.split_once('\t')?;
            let made = ["commit", "cherry-pick", "revert"].iter().any(|name| {
                action
                    .strip_prefix(name)
                    .is_some_and(|rest| rest.starts_with([':', ' ']))
            });
            made.then(|| entry.split(' ').nth(1).map(str::to_string))?
        })
        .collect()
}

/// Recorded files whose final contents one of the turn's own commits saved.
pub(super) fn committed_paths(
    root: &Path,
    turn: &RecordedTurn,
    recorded: &[Change],
) -> Result<BTreeSet<String>, String> {
    let (Some(start), Some(after)) = (turn.reflog, turn.after.as_deref()) else {
        return Ok(BTreeSet::new());
    };
    let commits = commits_since(root, start);
    if commits.is_empty() || recorded.is_empty() {
        return Ok(BTreeSet::new());
    }
    let mut touched = HashSet::new();
    for commit in &commits {
        touched.extend(git_paths(
            root,
            &[
                "diff-tree",
                "--root",
                "--no-commit-id",
                "--name-only",
                "--no-renames",
                "--relative",
                "-r",
                "-z",
                commit,
                "--",
                ".",
            ],
        )?);
    }
    // Edited again after the commit: still waiting to be committed.
    let unsaved = git_paths(
        root,
        &[
            "diff",
            "--relative",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
            "--name-only",
            "-z",
            after,
            "HEAD",
            "--",
            ".",
        ],
    )?;
    Ok(recorded
        .iter()
        .map(|change| &change.relative)
        .filter(|path| touched.contains(*path) && !unsaved.contains(*path))
        .cloned()
        .collect())
}
