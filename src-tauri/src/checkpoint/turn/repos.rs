//! Turns in a folder that is not a Git repository but holds some. Every
//! repository inside is recorded by its own store under the session's
//! directory, and the results are shown as one list.
use super::*;
use std::time::{Duration, SystemTime};

/// How long sending a message may wait for one repository. A slower one is left
/// out of that turn while its first recording finishes in the background.
const BEGIN_LIMIT: Duration = Duration::from_secs(3);
const FINISH_LIMIT: Duration = Duration::from_secs(30);
/// Repositories looked for in the folder and in the folders directly inside it.
const SEARCH_DEPTH: usize = 2;
const MAX_FOLDERS: usize = 500;
const MAX_REPOS: usize = 16;

#[derive(Serialize, Deserialize)]
pub(in crate::checkpoint) struct RepoGroup {
    cwd: String,
    repos: Vec<GroupRepo>,
}

#[derive(Serialize, Deserialize)]
struct GroupRepo {
    /// Folder of the repository relative to the session's, with `/`.
    folder: String,
    /// Not recorded for the current turn.
    #[serde(default)]
    skipped: bool,
}

impl RepoGroup {
    /// The repository a path belongs to, and the path inside it.
    fn locate<'a, 'b>(&'a self, relative: &'b str) -> Option<(&'a GroupRepo, &'b str)> {
        self.repos.iter().find_map(|repo| {
            let inside = relative.strip_prefix(&repo.folder)?.strip_prefix('/')?;
            Some((repo, inside))
        })
    }
}

impl CheckpointStore {
    fn repo_store(&self, session_id: &str, folder: &str) -> Self {
        Self {
            root: self.repo_stores(session_id).join(folder_key(folder)),
            gate: Arc::new(Mutex::new(())),
            home: Some(self.home().to_owned()),
        }
    }

    pub(super) fn repo_stores(&self, session_id: &str) -> PathBuf {
        self.session_dir(session_id).join("repos")
    }

    pub(in crate::checkpoint) fn repo_group(
        &self,
        session_id: &str,
        cwd: &str,
    ) -> Result<Option<RepoGroup>, String> {
        let Some(group) = self.saved_group(session_id)? else {
            return Ok(None);
        };
        let root = std::fs::canonicalize(project_root(cwd)?).map_err(|e| e.to_string())?;
        Ok((group.cwd == path_to_js(&root)).then_some(group))
    }

    fn saved_group(&self, session_id: &str) -> Result<Option<RepoGroup>, String> {
        match std::fs::read(group_path(&self.session_dir(session_id))) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map(Some)
                .map_err(|e| e.to_string()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }

    pub(super) fn drop_group(&self, session_id: &str) {
        let _ = std::fs::remove_file(group_path(&self.session_dir(session_id)));
    }

    /// Start a turn in every repository under `root`. False when it has none.
    pub(super) fn begin_group(
        &self,
        session_id: &str,
        cwd: &str,
        root: &Path,
        id: &str,
    ) -> Result<bool, String> {
        let folders = repo_folders(root);
        for old in self.saved_group(session_id)?.iter().flat_map(|g| &g.repos) {
            if !folders.contains(&old.folder) {
                // A removed repository must not look busy to other sessions.
                self.repo_store(session_id, &old.folder)
                    .drop_active(session_id)?;
            }
        }
        if folders.is_empty() {
            self.drop_group(session_id);
            return Ok(false);
        }
        // Edits next to the repositories keep their structured review.
        self.ensure(session_id, cwd)?;
        let _ = std::fs::remove_file(self.session_dir(session_id).join("turn-review.json"));
        let mut group = RepoGroup {
            cwd: path_to_js(root),
            repos: folders
                .into_iter()
                .map(|folder| GroupRepo {
                    folder,
                    skipped: false,
                })
                .collect(),
        };
        let results = self.each_repo(&group, session_id, cwd, |store, repo_cwd| {
            store.begin_turn_within(session_id, repo_cwd, id, Some(BEGIN_LIMIT))
        });
        for (repo, result) in group.repos.iter_mut().zip(&results) {
            repo.skipped = result.is_err();
        }
        write_json(&group_path(&self.session_dir(session_id)), &group)?;
        Ok(true)
    }

    pub(super) fn finish_group(
        &self,
        group: &RepoGroup,
        session_id: &str,
        cwd: &str,
        id: &str,
    ) -> Result<(), String> {
        let results = self.each_repo(group, session_id, cwd, |store, repo_cwd| {
            store.finish_turn_within(session_id, repo_cwd, id, Some(FINISH_LIMIT))
        });
        merged(group, results).map(|_| ())
    }

    pub(in crate::checkpoint) fn group_status(
        &self,
        group: &RepoGroup,
        session_id: &str,
        cwd: &str,
        outside: CheckpointStatus,
    ) -> Result<CheckpointStatus, String> {
        let results = self.each_repo(group, session_id, cwd, |store, repo_cwd| {
            store.turn_status(session_id, repo_cwd)
        });
        let mut files: Vec<_> = outside
            .files
            .into_iter()
            .filter(|file| group.locate(&file.relative).is_none())
            .collect();
        for (repo, status) in merged(group, results)? {
            for mut file in status.map(|status| status.files).unwrap_or_default() {
                file.relative = format!("{}/{}", repo.folder, file.relative);
                files.push(file);
            }
        }
        files.sort_by(|a, b| a.relative.cmp(&b.relative));
        Ok(CheckpointStatus { files })
    }

    /// Hand each path to the repository it is in and return the others.
    pub(in crate::checkpoint) fn capture_group_paths(
        &self,
        session_id: &str,
        cwd: &str,
        paths: &[String],
    ) -> Result<Vec<String>, String> {
        self.outside_group_paths(session_id, cwd, paths, |store, repo_cwd, inside| {
            store
                .capture_turn_paths(session_id, repo_cwd, &[inside])
                .map(|_| ())
        })
    }

    /// The paths no recorded repository covers.
    pub(in crate::checkpoint) fn outside_group_paths(
        &self,
        session_id: &str,
        cwd: &str,
        paths: &[String],
        inside: impl Fn(&Self, &str, String) -> Result<(), String>,
    ) -> Result<Vec<String>, String> {
        let Some(group) = self.repo_group(session_id, cwd)? else {
            return Ok(paths.to_vec());
        };
        let root = project_root(cwd)?;
        let mut outside = Vec::new();
        for path in paths {
            let found = resolve_edit_path(&root, Path::new(&group.cwd), path)
                .ok()
                .and_then(|relative| {
                    let (repo, rest) = group.locate(&relative)?;
                    Some((repo, rest.to_string()))
                });
            match found {
                Some((repo, rest)) => inside(
                    &self.repo_store(session_id, &repo.folder),
                    &repo_cwd(&root, repo),
                    rest,
                )?,
                None => outside.push(path.clone()),
            }
        }
        Ok(outside)
    }

    pub(in crate::checkpoint) fn group_file_diff(
        &self,
        group: &RepoGroup,
        session_id: &str,
        cwd: &str,
        relative: &str,
    ) -> Result<Option<CheckpointFileDiff>, String> {
        let Some((repo, inside)) = group.locate(relative) else {
            return Ok(None);
        };
        let diff = self.repo_store(session_id, &repo.folder).turn_file_diff(
            session_id,
            &repo_cwd(&project_root(cwd)?, repo),
            inside,
        )?;
        Ok(diff.map(|mut diff| {
            diff.relative = relative.to_string();
            diff
        }))
    }

    /// Keep or undo the shown `files` inside the repositories. `outside` does the same for files
    /// next to them, and only runs when the choice covers any.
    #[allow(clippy::too_many_arguments)]
    pub(in crate::checkpoint) fn change_group(
        &self,
        group: &RepoGroup,
        files: &[CheckpointFile],
        session_id: &str,
        cwd: &str,
        relative: Option<&str>,
        change: impl Fn(&Self, &str, Option<&str>) -> Result<Option<CheckpointStatus>, String>,
        outside: impl FnOnce() -> Result<CheckpointStatus, String>,
    ) -> Result<(), String> {
        let root = project_root(cwd)?;
        if let Some(relative) = relative {
            return match group.locate(relative) {
                Some((repo, inside)) => change(
                    &self.repo_store(session_id, &repo.folder),
                    &repo_cwd(&root, repo),
                    Some(inside),
                )
                .map(|_| ()),
                None => outside().map(|_| ()),
            };
        }
        let shown = |repo: &&GroupRepo| {
            files.iter().any(|file| {
                group
                    .locate(&file.relative)
                    .is_some_and(|(found, _)| found.folder == repo.folder)
            })
        };
        for repo in group.repos.iter().filter(shown) {
            change(
                &self.repo_store(session_id, &repo.folder),
                &repo_cwd(&root, repo),
                None,
            )?;
        }
        outside().map(|_| ())
    }

    fn drop_active(&self, session_id: &str) -> Result<(), String> {
        let dir = self.session_dir(session_id);
        if let Some(mut review) = read_review(&dir)? {
            if review.active.take().is_some() {
                write_review(&dir, &review)?;
            }
        }
        Ok(())
    }

    /// Run one operation in every repository at the same time.
    fn each_repo<T: Send>(
        &self,
        group: &RepoGroup,
        session_id: &str,
        cwd: &str,
        operation: impl Fn(&Self, &str) -> Result<T, String> + Sync,
    ) -> Vec<Result<T, String>> {
        let root = match project_root(cwd) {
            Ok(root) => root,
            Err(error) => return group.repos.iter().map(|_| Err(error.clone())).collect(),
        };
        std::thread::scope(|scope| {
            let running: Vec<_> = group
                .repos
                .iter()
                .map(|repo| {
                    let store = self.repo_store(session_id, &repo.folder);
                    let cwd = repo_cwd(&root, repo);
                    let operation = &operation;
                    scope.spawn(move || operation(&store, &cwd))
                })
                .collect();
            running
                .into_iter()
                .map(|thread| {
                    thread
                        .join()
                        .unwrap_or_else(|_| Err("Recording a repository failed".into()))
                })
                .collect()
        })
    }
}

/// The results that worked. One broken or slow repository must not hide the
/// others, so an error counts only when no repository has a result.
fn merged<T>(
    group: &RepoGroup,
    results: Vec<Result<T, String>>,
) -> Result<Vec<(&GroupRepo, T)>, String> {
    let mut first_error = None;
    let mut found = Vec::new();
    for (repo, result) in group.repos.iter().zip(results) {
        match result {
            Ok(value) => found.push((repo, value)),
            Err(error) if !repo.skipped => first_error = first_error.or(Some(error)),
            Err(_) => {}
        }
    }
    match first_error {
        Some(error) if found.is_empty() => Err(error),
        _ => Ok(found),
    }
}

fn group_path(dir: &Path) -> PathBuf {
    dir.join("repo-group.json")
}

fn repo_cwd(root: &Path, repo: &GroupRepo) -> String {
    root.join(&repo.folder).to_string_lossy().into_owned()
}

fn folder_key(folder: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(folder.as_bytes())[..6]
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// Folders of the repositories inside `root`; the most recently used when
/// there are more than a turn can record.
fn repo_folders(root: &Path) -> Vec<String> {
    let mut found = Vec::new();
    let mut level = vec![(root.to_owned(), String::new())];
    let mut seen = 0;
    for _ in 0..SEARCH_DEPTH {
        let mut next = Vec::new();
        for (dir, prefix) in level {
            let Ok(entries) = std::fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                let is_dir = entry.file_type().is_ok_and(|kind| kind.is_dir());
                if !is_dir || name.starts_with('.') || name == "node_modules" {
                    continue;
                }
                seen += 1;
                if seen > MAX_FOLDERS {
                    break;
                }
                let folder = format!("{prefix}{name}");
                let git = entry.path().join(".git");
                if git.exists() {
                    found.push((last_used(&git), folder));
                } else {
                    next.push((entry.path(), format!("{folder}/")));
                }
            }
        }
        level = next;
    }
    found.sort_by_key(|(modified, _)| std::cmp::Reverse(*modified));
    found.truncate(MAX_REPOS);
    let mut folders: Vec<_> = found.into_iter().map(|(_, folder)| folder).collect();
    folders.sort();
    folders
}

fn last_used(git: &Path) -> SystemTime {
    [git.join("index"), git.to_owned()]
        .iter()
        .filter_map(|path| {
            std::fs::metadata(path)
                .and_then(|meta| meta.modified())
                .ok()
        })
        .max()
        .unwrap_or(SystemTime::UNIX_EPOCH)
}
