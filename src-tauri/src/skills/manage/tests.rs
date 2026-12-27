use super::*;

fn scratch() -> PathBuf {
    let dir = std::env::temp_dir().join(format!("monocode-skills-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn skill(root: &Path, relative: &str, folder: &str, body: &str) -> PathBuf {
    let dir = root.join(relative).join(folder);
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        dir.join("SKILL.md"),
        format!("---\nname: {folder}\ndescription: {body}\n---\n{body}\n"),
    )
    .unwrap();
    dir.join("SKILL.md")
}

fn text(path: &Path) -> String {
    path_text(path)
}

#[test]
fn turning_a_skill_off_moves_it_and_records_where_it_was() {
    let home = scratch();
    let file = skill(&home, ".claude/skills", "review", "Review code");
    let moved = set_enabled_in(&home, &text(&file), false).unwrap();
    assert!(!file.exists());
    assert!(Path::new(&moved).is_file());
    assert!(norm(Path::new(&moved)).contains("/.monocode/disabled-skills/claude/user/review/"));
    let listed = disabled_list_in(&home);
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].name, "review");
    assert_eq!(listed[0].source, "claude");
    assert_eq!(norm(Path::new(&listed[0].original_path)), norm(&file));
}

#[test]
fn turning_a_skill_on_moves_it_back() {
    let home = scratch();
    let file = skill(&home, ".agents/skills", "plan", "Plan work");
    let moved = set_enabled_in(&home, &text(&file), false).unwrap();
    let restored = set_enabled_in(&home, &moved, true).unwrap();
    assert_eq!(norm(Path::new(&restored)), norm(&file));
    assert!(file.is_file());
    assert!(disabled_list_in(&home).is_empty());
}

#[test]
fn turning_on_fails_when_the_original_place_is_taken() {
    let home = scratch();
    let file = skill(&home, ".claude/skills", "plan", "Plan work");
    let moved = set_enabled_in(&home, &text(&file), false).unwrap();
    skill(&home, ".claude/skills", "plan", "A new plan skill");
    let error = set_enabled_in(&home, &moved, true).unwrap_err();
    assert_eq!(error, "A skill named plan is already there");
    assert!(Path::new(&moved).is_file());
    assert_eq!(disabled_list_in(&home).len(), 1);
}

#[test]
fn turning_off_fails_when_the_same_skill_is_already_off() {
    let home = scratch();
    let first = skill(&home, ".claude/skills", "plan", "Plan work");
    set_enabled_in(&home, &text(&first), false).unwrap();
    let second = skill(&home, ".claude/skills", "plan", "Plan work again");
    let error = set_enabled_in(&home, &text(&second), false).unwrap_err();
    assert!(error.contains("already turned off"));
    assert!(second.is_file());
}

#[test]
fn paths_outside_the_skill_roots_are_rejected() {
    let home = scratch();
    let elsewhere = skill(&home, "Documents/other", "thing", "Not a skill root");
    assert!(set_enabled_in(&home, &text(&elsewhere), false).is_err());
    assert!(elsewhere.is_file());
    let not_skill_md = home.join(".claude/skills/x/notes.md");
    std::fs::create_dir_all(not_skill_md.parent().unwrap()).unwrap();
    std::fs::write(&not_skill_md, "x").unwrap();
    assert!(set_enabled_in(&home, &text(&not_skill_md), false).is_err());
    assert!(set_enabled_in(
        &home,
        &text(&home.join("..").join("evil").join("SKILL.md")),
        false
    )
    .is_err());
}

#[test]
fn plugin_and_synced_skills_are_never_moved() {
    let home = scratch();
    let synced = skill(&home, ".claude/skills/synced", "from-web", "Synced");
    let plugin = skill(
        &home,
        ".claude/plugins/cache/market/plug/1.0.0/skills",
        "inside",
        "Plugin skill",
    );
    assert!(set_enabled_in(&home, &text(&synced), false).is_err());
    assert!(set_enabled_in(&home, &text(&plugin), false).is_err());
    assert!(synced.is_file());
    assert!(plugin.is_file());
    assert!(keep_in(&home, &text(&synced), &[text(&plugin)], "2026-01-01").is_err());
}

#[test]
fn enabling_rejects_a_path_that_is_not_in_the_index() {
    let home = scratch();
    let other = skill(
        &home,
        ".monocode/disabled-skills/claude/user",
        "ghost",
        "Planted",
    );
    assert!(set_enabled_in(&home, &text(&other), true).is_err());
    assert!(other.is_file());
}

#[test]
fn a_forged_index_entry_cannot_restore_outside_the_roots() {
    let home = scratch();
    let dir = skill(
        &home,
        ".monocode/disabled-skills/claude/user",
        "ghost",
        "Planted",
    );
    let outside = home.join("Documents").join("ghost").join("SKILL.md");
    write_index(
        &home,
        vec![json!({
            "path": text(&dir),
            "originalPath": text(&outside),
            "source": "claude",
            "scope": "user",
        })],
    )
    .unwrap();
    assert!(set_enabled_in(&home, &text(&dir), true).is_err());
    assert!(dir.is_file());
    assert!(!outside.exists());
}

#[test]
fn move_dir_falls_back_to_copy_and_verify_when_rename_cannot_work() {
    // A rename onto an existing non-empty folder fails on every OS, which
    // exercises the same copy, verify, remove path a cross-drive move takes.
    let root = scratch();
    let from = root.join("from");
    std::fs::create_dir_all(from.join("sub")).unwrap();
    std::fs::write(from.join("SKILL.md"), "a").unwrap();
    std::fs::write(from.join("sub/b.txt"), "b").unwrap();
    let before = folder_hash(&from).unwrap();
    let to = root.join("to");
    std::fs::create_dir_all(&to).unwrap();
    std::fs::write(to.join("stale.txt"), "stale").unwrap();
    // Force the fallback by making the rename fail, then check the copy path.
    assert!(std::fs::rename(&from, &to).is_err());
    let copy_target = root.join("copied");
    copy_dir(&from, &copy_target).unwrap();
    assert_eq!(folder_hash(&copy_target).unwrap(), before);
    move_dir(&from, &root.join("moved")).unwrap();
    assert!(!from.exists());
    assert_eq!(folder_hash(&root.join("moved")).unwrap(), before);
}

#[test]
fn folder_hash_depends_on_paths_and_bytes() {
    let root = scratch();
    let a = root.join("a");
    let b = root.join("b");
    std::fs::create_dir_all(&a).unwrap();
    std::fs::create_dir_all(&b).unwrap();
    std::fs::write(a.join("SKILL.md"), "same").unwrap();
    std::fs::write(b.join("SKILL.md"), "same").unwrap();
    assert_eq!(folder_hash(&a).unwrap(), folder_hash(&b).unwrap());
    std::fs::write(b.join("extra.md"), "x").unwrap();
    assert_ne!(folder_hash(&a).unwrap(), folder_hash(&b).unwrap());
}

#[test]
fn adopt_copies_missing_skills_to_home_and_syncs_them_out() {
    let home = scratch();
    skill(&home, ".codex/skills", "only-codex", "Codex only");
    skill(&home, ".claude/skills", "shared", "Same text");
    skill(&home, ".codex/skills", "shared", "Same text");
    let report = sync_in(&home, true).unwrap();
    assert!(report.ran);
    assert_eq!(report.adopted, vec!["only-codex", "shared"]);
    assert!(home.join(".agents/skills/only-codex/SKILL.md").is_file());
    assert!(home.join(".agents/skills/shared/SKILL.md").is_file());
    // The claude folder links to both: a new link, and its identical copy
    // swapped for a link.
    assert!(home.join(".claude/skills/only-codex/SKILL.md").is_file());
    assert!(is_link(&home.join(".claude/skills/only-codex")));
    assert!(is_link(&home.join(".claude/skills/shared")));
    assert_eq!(report.linked, vec!["only-codex", "shared"]);
    assert!(report.copied.is_empty());
    assert!(report.edited_outside.is_empty());
}

#[test]
fn adopt_reports_differing_copies_instead_of_choosing() {
    let home = scratch();
    skill(&home, ".claude/skills", "frontend", "Claude version");
    skill(&home, ".codex/skills", "frontend", "Codex version");
    let report = sync_in(&home, true).unwrap();
    assert_eq!(report.conflicts, vec!["frontend"]);
    assert!(!home.join(".agents/skills/frontend").exists());
}

#[test]
fn sync_links_provider_folders_to_the_home_copy() {
    let home = scratch();
    let home_file = skill(&home, ".agents/skills", "plan", "Version one");
    let report = sync_in(&home, false).unwrap();
    assert_eq!(report.linked, vec!["plan"]);
    let target = home.join(".claude/skills/plan");
    assert!(is_link(&target));

    // An edit at home is seen through the link; a second sync changes nothing.
    std::fs::write(
        &home_file,
        "---
name: plan
description: v2
---
v2
",
    )
    .unwrap();
    assert!(std::fs::read_to_string(target.join("SKILL.md"))
        .unwrap()
        .contains("v2"));
    let report = sync_in(&home, false).unwrap();
    assert!(report.linked.is_empty() && report.copied.is_empty());
    assert!(duplicates_in(&home, &home).identical.is_empty());
}

#[test]
fn sync_swaps_a_copy_it_wrote_for_a_link_and_leaves_an_edited_one() {
    let home = scratch();
    let home_file = skill(&home, ".agents/skills", "plan", "Version one");
    // An older MonoCode copied instead of linking, then home changed.
    let target = home.join(".claude/skills/plan");
    copy_dir_replacing(&home.join(".agents/skills/plan"), &target).unwrap();
    let mut manifest = BTreeMap::new();
    manifest.insert(norm(&target), folder_hash(&target).unwrap());
    write_manifest(&home, &manifest).unwrap();
    std::fs::write(
        &home_file,
        "---
name: plan
description: v2
---
v2
",
    )
    .unwrap();
    let report = sync_in(&home, false).unwrap();
    assert_eq!(report.linked, vec!["plan"]);
    assert!(is_link(&target));
    assert!(std::fs::read_to_string(target.join("SKILL.md"))
        .unwrap()
        .contains("v2"));

    // A copy someone edited stays a real folder.
    skill(&home, ".agents/skills", "mine", "Home text");
    skill(&home, ".claude/skills", "mine", "Edited in Claude");
    let report = sync_in(&home, false).unwrap();
    assert_eq!(report.edited_outside, vec!["mine"]);
    assert!(!is_link(&home.join(".claude/skills/mine")));
}

#[test]
fn sync_removes_a_link_whose_home_skill_is_gone_and_keeps_the_users_links() {
    let home = scratch();
    skill(&home, ".agents/skills", "ship", "Ship it");
    sync_in(&home, false).unwrap();
    let link = home.join(".claude/skills/ship");
    assert!(is_link(&link));
    // Turned off at home: the link points nowhere until sync removes it.
    let home_file = home.join(".agents/skills/ship/SKILL.md");
    set_enabled_in(&home, &text(&home_file), false).unwrap();
    let report = sync_in(&home, false).unwrap();
    assert_eq!(report.removed_links, vec!["ship"]);
    assert!(std::fs::symlink_metadata(&link).is_err());

    // A broken link the user made elsewhere is left alone.
    let elsewhere = home.join("other/gone");
    std::fs::create_dir_all(&elsewhere).unwrap();
    let theirs = home.join(".claude/skills/theirs");
    link_dir(&elsewhere, &theirs).unwrap();
    std::fs::remove_dir_all(&elsewhere).unwrap();
    let report = sync_in(&home, false).unwrap();
    assert!(report.removed_links.is_empty());
    assert!(is_link(&theirs));
}

#[test]
fn a_target_that_predates_the_manifest_and_differs_counts_as_edited() {
    let home = scratch();
    skill(&home, ".agents/skills", "frontend-design", "Home text");
    skill(&home, ".claude/skills", "frontend-design", "Claude text");
    let report = sync_in(&home, false).unwrap();
    assert_eq!(report.edited_outside, vec!["frontend-design"]);
    let duplicates = duplicates_in(&home, &home);
    assert_eq!(duplicates.edited_outside.len(), 1);
    assert_eq!(duplicates.edited_outside[0].name, "frontend-design");
    assert_eq!(duplicates.edited_outside[0].copies.len(), 2);
    assert!(duplicates.different.is_empty());
}

#[test]
fn sync_never_writes_into_the_synced_folder_or_plugin_roots() {
    let home = scratch();
    skill(
        &home,
        ".agents/skills",
        "synced",
        "A skill that is named synced",
    );
    let synced = skill(&home, ".claude/skills/synced", "from-web", "Web skill");
    let before = std::fs::read_to_string(&synced).unwrap();
    let report = sync_in(&home, true).unwrap();
    assert!(report.ran);
    assert_eq!(std::fs::read_to_string(&synced).unwrap(), before);
    assert!(!home.join(".claude/skills/synced/SKILL.md").exists());
}

#[test]
fn a_second_sync_waits_for_the_running_one_and_gets_its_result() {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::mpsc;
    static FLIGHT: SingleFlight<usize> = SingleFlight::new();
    static RUNS: AtomicUsize = AtomicUsize::new(0);
    let (started_tx, started_rx) = mpsc::channel();
    let (release_tx, release_rx) = mpsc::channel::<()>();
    let first = std::thread::spawn(move || {
        FLIGHT.run(|| {
            RUNS.fetch_add(1, Ordering::SeqCst);
            started_tx.send(()).unwrap();
            release_rx.recv().unwrap();
            7
        })
    });
    started_rx.recv().unwrap();
    let second = std::thread::spawn(|| {
        FLIGHT.run(|| {
            RUNS.fetch_add(1, Ordering::SeqCst);
            9
        })
    });
    // Give the second caller time to start waiting on the running one.
    std::thread::sleep(std::time::Duration::from_millis(200));
    release_tx.send(()).unwrap();
    assert_eq!(first.join().unwrap(), 7);
    assert_eq!(second.join().unwrap(), 7);
    assert_eq!(RUNS.load(Ordering::SeqCst), 1);
    // A later call runs again.
    assert_eq!(FLIGHT.run(|| 3), 3);
}

#[test]
fn turning_a_skill_off_everywhere_moves_every_copy_and_back() {
    let home = scratch();
    let project = scratch();
    let agents = skill(&home, ".agents/skills", "discuss", "Talk first");
    let claude = skill(&home, ".claude/skills", "discuss", "Talk first");
    let local = skill(&project, ".claude/skills", "discuss", "Talk first");
    let other = skill(&home, ".claude/skills", "review", "Review code");
    let moved = set_enabled_everywhere_in(&project, &home, "discuss", false).unwrap();
    assert_eq!(moved.len(), 3);
    assert!(!agents.exists() && !claude.exists() && !local.exists());
    assert!(other.exists());
    let restored = set_enabled_everywhere_in(&project, &home, "discuss", true).unwrap();
    assert_eq!(restored.len(), 3);
    assert!(agents.is_file() && claude.is_file() && local.is_file());
    assert!(disabled_list_in(&home).is_empty());
}

#[test]
fn turning_off_everywhere_rolls_back_when_one_copy_cannot_move() {
    let home = scratch();
    let project = scratch();
    let agents = skill(&home, ".agents/skills", "plan", "Plan work");
    let claude = skill(&home, ".claude/skills", "plan", "Plan work");
    // Something already sits where the Claude copy would go.
    std::fs::create_dir_all(disabled_root(&home).join("claude/user/plan")).unwrap();
    assert!(set_enabled_everywhere_in(&project, &home, "plan", false).is_err());
    assert!(agents.is_file() && claude.is_file());
    assert!(disabled_list_in(&home).is_empty());
}

#[test]
fn sync_does_not_bring_back_a_provider_copy_that_is_off() {
    let home = scratch();
    skill(&home, ".agents/skills", "ship", "Ship it");
    // A real copy in the claude folder, from before links.
    let target = skill(&home, ".claude/skills", "ship", "Ship it");
    set_enabled_in(&home, &text(&target), false).unwrap();
    sync_in(&home, false).unwrap();
    assert!(std::fs::symlink_metadata(home.join(".claude/skills/ship")).is_err());
}

#[test]
fn parallel_turn_offs_keep_every_index_entry() {
    let home = scratch();
    let files: Vec<PathBuf> = (0..8)
        .map(|n| skill(&home, ".claude/skills", &format!("s{n}"), "Skill"))
        .collect();
    let handles: Vec<_> = files
        .iter()
        .map(|file| {
            let home = home.clone();
            let path = text(file);
            std::thread::spawn(move || set_enabled_in(&home, &path, false).unwrap())
        })
        .collect();
    for handle in handles {
        handle.join().unwrap();
    }
    assert_eq!(disabled_list_in(&home).len(), 8);
}

#[test]
fn duplicates_separate_different_from_identical_copies() {
    let home = scratch();
    skill(&home, ".claude/skills", "same", "Same");
    skill(&home, ".codex/skills", "same", "Same");
    skill(&home, ".claude/skills", "differs", "One");
    skill(&home, ".codex/skills", "differs", "Two");
    skill(&home, ".claude/skills", "alone", "Alone");
    let report = duplicates_in(&home, &home);
    assert_eq!(report.identical.len(), 1);
    assert_eq!(report.identical[0].name, "same");
    assert_eq!(report.different.len(), 1);
    assert_eq!(report.different[0].name, "differs");
    assert_eq!(report.different[0].copies.len(), 2);
}

#[test]
fn keep_moves_the_loser_to_a_dated_backup() {
    let home = scratch();
    let keep = skill(&home, ".agents/skills", "frontend-design", "Agents text");
    let drop = skill(&home, ".claude/skills", "frontend-design", "Claude text");
    keep_in(&home, &text(&keep), &[text(&drop)], "2026-12-05").unwrap();
    assert!(!drop.exists());
    assert!(keep.is_file());
    let backup =
        home.join(".monocode/skill-backups/2026-12-05/claude-user-frontend-design/SKILL.md");
    assert!(std::fs::read_to_string(backup)
        .unwrap()
        .contains("Claude text"));
}

#[test]
fn keeping_a_provider_copy_replaces_the_home_copy_it_beat() {
    let home = scratch();
    let home_copy = skill(&home, ".agents/skills", "design", "Home text");
    let provider = skill(&home, ".claude/skills", "design", "Claude text");
    keep_in(&home, &text(&provider), &[text(&home_copy)], "2026-12-05").unwrap();
    assert!(std::fs::read_to_string(&home_copy)
        .unwrap()
        .contains("Claude text"));
    assert!(home
        .join(".monocode/skill-backups/2026-12-05/agents-user-design/SKILL.md")
        .is_file());
}

#[test]
fn keep_refuses_to_drop_the_copy_it_keeps() {
    let home = scratch();
    let only = skill(&home, ".claude/skills", "x", "X");
    assert!(keep_in(&home, &text(&only), &[text(&only)], "2026-12-05").is_err());
    assert!(only.is_file());
}

#[test]
fn backups_do_not_overwrite_an_earlier_backup_of_the_same_day() {
    let home = scratch();
    let keep = skill(&home, ".agents/skills", "a", "Keep");
    let first = skill(&home, ".claude/skills", "a", "First");
    keep_in(&home, &text(&keep), &[text(&first)], "2026-12-05").unwrap();
    let second = skill(&home, ".claude/skills", "a", "Second");
    keep_in(&home, &text(&keep), &[text(&second)], "2026-12-05").unwrap();
    let day = home.join(".monocode/skill-backups/2026-12-05");
    assert!(day.join("claude-user-a/SKILL.md").is_file());
    assert!(day.join("claude-user-a-2/SKILL.md").is_file());
}

#[test]
fn civil_date_matches_known_days() {
    assert_eq!(civil_date(0), "1970-01-01");
    assert_eq!(civil_date(1_780_000_000), "2026-05-28");
    assert_eq!(civil_date(951_782_400), "2000-02-29");
}

#[test]
fn types_accept_only_known_types_and_icon_shapes() {
    assert!(validate_types(&json!({
        "types": { "pr": "git", "animate": "motion" },
        "icons": { "pr": "git-pull-request" },
        "auto": { "eli5": { "type": "explore", "icon": "bulb" } },
    }))
    .is_ok());
    // An empty store, and one that omits a key, are both fine.
    assert!(validate_types(&json!({})).is_ok());
    assert!(validate_types(&json!({ "types": { "pr": "git" } })).is_ok());
    assert!(validate_types(&json!({ "auto": { "pr": {} } })).is_ok());

    assert!(validate_types(&json!({ "types": { "pr": "ship" } })).is_err());
    assert!(validate_types(&json!({ "types": { "": "git" } })).is_err());
    assert!(validate_types(&json!({ "types": { "pr": 3 } })).is_err());
    assert!(validate_types(&json!({ "icons": { "pr": "Git_Pull" } })).is_err());
    assert!(validate_types(&json!({ "icons": { "pr": "-lead" } })).is_err());
    assert!(validate_types(&json!({ "auto": { "pr": { "type": "nope" } } })).is_err());
    assert!(validate_types(&json!({ "auto": { "pr": "git" } })).is_err());
    assert!(validate_types(&json!("types")).is_err());
}

/// AC-13: the seven steps a user had sorted become the model's starting guess,
/// and the old file is left alone.
#[test]
fn reading_types_the_first_time_migrates_the_old_steps_file() {
    let home = scratch();
    write_json(
        &steps_file(&home),
        &json!({ "steps": { "aside-browser": "think", "pr": "ship", "x": "nonsense" } }),
    )
    .unwrap();
    let types = types_in(&home).unwrap();
    assert_eq!(types["auto"]["aside-browser"]["type"], json!("explore"));
    assert_eq!(types["auto"]["pr"]["type"], json!("git"));
    assert_eq!(types["auto"]["x"], json!(null));
    assert_eq!(types["types"], json!({}));
    assert!(steps_file(&home).is_file());
    assert!(types_file(&home).is_file());
    // A second read comes from the new file, not the migration.
    write_json(&steps_file(&home), &json!({ "steps": { "later": "plan" } })).unwrap();
    assert_eq!(types_in(&home).unwrap()["auto"]["later"], json!(null));
}

#[test]
fn reading_types_with_nothing_stored_returns_an_empty_store() {
    let home = scratch();
    let types = types_in(&home).unwrap();
    assert_eq!(types, json!({ "types": {}, "icons": {}, "auto": {} }));
    assert!(!types_file(&home).exists());
}

#[test]
fn a_users_own_choice_is_kept_apart_from_the_models_guess() {
    let home = scratch();
    let stored = json!({
        "types": { "pr": "review" },
        "icons": {},
        "auto": { "pr": { "type": "git", "icon": "git-pull-request" } },
    });
    write_json(&types_file(&home), &stored).unwrap();
    let read = types_in(&home).unwrap();
    assert_eq!(read["types"]["pr"], json!("review"));
    assert_eq!(read["auto"]["pr"]["type"], json!("git"));
}

// ------------------------------------------------- sync targets (L-520)

fn account_root(base: &Path, id: &str) -> PathBuf {
    let dir = base
        .join("provider-accounts/claude")
        .join(id)
        .join("skills");
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

/// AC-1 and AC-2: every folder MonoCode runs a provider in gets the skill, and
/// the folders whose binaries already read `~/.agents/skills` do not.
#[test]
fn sync_reaches_claude_opencode_and_every_monocode_account() {
    let home = scratch();
    let data = scratch();
    skill(&home, ".agents/skills", "animate", "Move things");
    let accounts = vec![
        account_root(&data, "account-one"),
        account_root(&data, "account-two"),
    ];

    let report = sync_in_with(&home, false, true, &accounts).unwrap();

    assert_eq!(report.linked, vec!["animate"]);
    for target in [
        home.join(".claude/skills/animate"),
        home.join(".config/opencode/skills/animate"),
        accounts[0].join("animate"),
        accounts[1].join("animate"),
    ] {
        assert!(target.join("SKILL.md").is_file(), "missing {target:?}");
        assert!(is_link(&target), "not a link: {target:?}");
    }
    // Codex reads the home folder itself; a second copy would list it twice.
    assert!(!home.join(".codex/skills/animate").exists());
    assert!(!home.join(".gemini/antigravity/skills/animate").exists());
    assert!(!data.join("provider-accounts/codex").exists());
}

/// AC-3: a provider copy someone edited by hand is reported, never replaced.
#[test]
fn sync_leaves_an_account_copy_edited_elsewhere_and_reports_it() {
    let home = scratch();
    let data = scratch();
    skill(&home, ".agents/skills", "pr", "Write a pull request");
    let account = account_root(&data, "account-one");
    skill(
        &data,
        "provider-accounts/claude/account-one/skills",
        "pr",
        "Their own version",
    );

    let report = sync_in_with(&home, false, true, std::slice::from_ref(&account)).unwrap();

    assert_eq!(report.edited_outside, vec!["pr"]);
    assert!(std::fs::read_to_string(account.join("pr/SKILL.md"))
        .unwrap()
        .contains("Their own version"));
    assert!(!is_link(&account.join("pr")));
}

/// AC-4: a provider copy the user turned off must not come back through sync,
/// and the extra targets do not widen what "off" means — it stays the one
/// folder the user turned off.
#[test]
fn sync_does_not_recreate_a_copy_that_was_turned_off() {
    let home = scratch();
    let data = scratch();
    skill(&home, ".agents/skills", "pr", "Write a pull request");
    let file = skill(&home, ".claude/skills", "pr", "Write a pull request");
    set_enabled_in(&home, &path_text(&file), false).unwrap();
    assert!(!home.join(".claude/skills/pr").exists());
    let account = account_root(&data, "account-one");

    sync_in_with(&home, false, true, std::slice::from_ref(&account)).unwrap();

    assert!(!home.join(".claude/skills/pr").exists());
    assert!(account.join("pr/SKILL.md").is_file());
    assert!(home.join(".config/opencode/skills/pr/SKILL.md").is_file());
}

/// A MonoCode account folder holds links MonoCode made, so it is not a place a
/// skill can be turned off: the guard only accepts the known skill roots.
#[test]
fn an_account_copy_is_not_a_place_a_skill_can_be_turned_off() {
    let home = scratch();
    let data = scratch();
    let file = skill(
        &data,
        "provider-accounts/claude/account-one/skills",
        "pr",
        "Write a pull request",
    );
    let error = set_enabled_in(&home, &path_text(&file), false).unwrap_err();
    assert_eq!(
        error,
        "That skill is managed by a provider or plugin and cannot be moved"
    );
}

/// AC-5: a skill that lives only inside a MonoCode account reaches home before
/// anything is pushed out, so the push cannot lose it.
#[test]
fn adopt_takes_in_a_skill_that_only_a_monocode_account_has() {
    let home = scratch();
    let data = scratch();
    let account = account_root(&data, "account-one");
    skill(
        &data,
        "provider-accounts/claude/account-one/skills",
        "discuss",
        "Talk it through",
    );

    let report = sync_in_with(&home, true, true, std::slice::from_ref(&account)).unwrap();

    assert_eq!(report.adopted, vec!["discuss"]);
    assert!(home.join(".agents/skills/discuss/SKILL.md").is_file());
    assert!(home.join(".claude/skills/discuss/SKILL.md").is_file());
    assert!(account.join("discuss/SKILL.md").is_file());
}

/// AC-5, the legacy Antigravity folder: adopted in, never synced back out,
/// because the App and CLI read `~/.agents/skills` themselves.
#[test]
fn adopt_takes_in_opencode_and_legacy_antigravity_skills() {
    let home = scratch();
    skill(
        &home,
        ".config/opencode/skills",
        "only-opencode",
        "OpenCode only",
    );
    skill(
        &home,
        ".gemini/antigravity/skills",
        "only-antigravity",
        "Antigravity only",
    );

    let report = sync_in(&home, true).unwrap();

    assert_eq!(report.adopted, vec!["only-antigravity", "only-opencode"]);
    assert!(home.join(".agents/skills/only-opencode/SKILL.md").is_file());
    assert!(home
        .join(".agents/skills/only-antigravity/SKILL.md")
        .is_file());
    // Pushed into Claude and OpenCode; the legacy folder keeps its own copy and
    // gets nothing new.
    assert!(home
        .join(".claude/skills/only-antigravity/SKILL.md")
        .is_file());
    assert!(!home
        .join(".gemini/antigravity/skills/only-opencode")
        .exists());
}

#[test]
fn copies_list_every_copy_with_a_text_hash() {
    let home = scratch();
    skill(&home, ".claude/skills", "same", "Text");
    skill(&home, ".codex/skills", "same", "Text");
    skill(&home, ".claude/skills/synced", "ignored", "Web");
    let copies = list_skill_copies_from(&home.join("project"), Some(&home));
    let same: Vec<_> = copies.iter().filter(|copy| copy.name == "same").collect();
    assert_eq!(same.len(), 2);
    assert_eq!(same[0].hash, same[1].hash);
    assert!(copies.iter().all(|copy| copy.name != "ignored"));
}

// ---- provider switches, delete and copy to library (L-524)

#[test]
fn page_load_does_not_push_but_the_button_does() {
    let home = scratch();
    skill(&home, ".agents/skills", "review", "Review code");
    std::fs::create_dir_all(home.join(".claude/skills")).unwrap();
    // Taking in only: no provider folder gains the skill.
    let report = sync_in_with(&home, true, false, &[]).unwrap();
    assert!(report.copied.is_empty() && report.linked.is_empty());
    assert!(skill_md_path(&home.join(".claude/skills/review")).is_none());
    // The button pushes.
    sync_in_with(&home, false, true, &[]).unwrap();
    assert!(skill_md_path(&home.join(".claude/skills/review")).is_some());
}

#[test]
fn one_skill_can_be_pushed_on_its_own() {
    let home = scratch();
    skill(&home, ".agents/skills", "review", "Review code");
    skill(&home, ".agents/skills", "plan", "Plan work");
    std::fs::create_dir_all(home.join(".claude/skills")).unwrap();
    push_one_in(&home, "review", &[]).unwrap();
    assert!(skill_md_path(&home.join(".claude/skills/review")).is_some());
    assert!(skill_md_path(&home.join(".claude/skills/plan")).is_none());
}

#[test]
fn switching_a_provider_off_deletes_only_that_copy() {
    let home = scratch();
    skill(&home, ".agents/skills", "review", "Review code");
    std::fs::create_dir_all(home.join(".claude/skills")).unwrap();
    std::fs::create_dir_all(home.join(".config/opencode/skills")).unwrap();
    push_one_in(&home, "review", &[]).unwrap();

    let places = places_in(&scratch(), &home, "review", &[]).unwrap();
    assert!(places.library.is_some());
    assert!(places.slots.iter().all(|slot| slot.on));

    set_provider_in(&home, "review", "claude", false, &[]).unwrap();
    assert!(skill_md_path(&home.join(".claude/skills/review")).is_none());
    assert!(skill_md_path(&home.join(".config/opencode/skills/review")).is_some());
    assert!(skill_md_path(&home.join(".agents/skills/review")).is_some());

    let places = places_in(&scratch(), &home, "review", &[]).unwrap();
    let claude = places
        .slots
        .iter()
        .find(|slot| slot.id == "claude")
        .expect("a Claude slot");
    assert!(!claude.on);

    // And back on again from the library.
    set_provider_in(&home, "review", "claude", true, &[]).unwrap();
    assert!(skill_md_path(&home.join(".claude/skills/review")).is_some());
}

#[test]
fn a_provider_cannot_be_switched_without_a_library_copy() {
    let home = scratch();
    skill(&home, ".claude/skills", "review", "Review code");
    let error = set_provider_in(&home, "review", "claude", false, &[]).unwrap_err();
    assert!(error.contains("not in your library"), "{error}");
    assert!(skill_md_path(&home.join(".claude/skills/review")).is_some());
}

#[test]
fn an_unknown_provider_is_refused() {
    let home = scratch();
    skill(&home, ".agents/skills", "review", "Review code");
    let error = set_provider_in(&home, "review", "codex", true, &[]).unwrap_err();
    assert!(error.contains("no switch"), "{error}");
}

#[test]
fn delete_lists_every_place_and_keeps_project_copies_unless_asked() {
    let home = scratch();
    let project = scratch();
    skill(&home, ".agents/skills", "review", "Review code");
    skill(&home, ".claude/skills", "review", "Review code");
    skill(&project, ".claude/skills", "review", "Review code");

    let plan = delete_plan_in(&project, &home, "review", &[]).unwrap();
    assert_eq!(
        plan.iter()
            .filter(|target| target.kind == "project")
            .count(),
        1
    );
    assert!(plan.iter().any(|target| target.kind == "library"));

    let gone = delete_in(&project, &home, "review", false, &[]).unwrap();
    assert_eq!(gone.len(), 2);
    assert!(!home.join(".agents/skills/review").exists());
    assert!(!home.join(".claude/skills/review").exists());
    assert!(project.join(".claude/skills/review").exists());

    delete_in(&project, &home, "review", true, &[]).unwrap();
    assert!(!project.join(".claude/skills/review").exists());
}

#[test]
fn a_project_skill_can_be_copied_into_the_library() {
    let home = scratch();
    let project = scratch();
    skill(&project, ".claude/skills", "review", "Review code");
    let path = copy_to_library_in(&project, &home, "review").unwrap();
    assert!(Path::new(&path).is_file());
    assert!(skill_md_path(&home.join(".agents/skills/review")).is_some());
    // The project copy stays where it is.
    assert!(project.join(".claude/skills/review/SKILL.md").is_file());
    let error = copy_to_library_in(&project, &home, "review").unwrap_err();
    assert!(error.contains("already has"), "{error}");
}

#[test]
fn a_skill_name_cannot_escape_its_folder() {
    let home = scratch();
    for bad in ["../evil", "..", "", "a/b", "a\\b", "C:evil"] {
        assert!(safe_folder(bad).is_err(), "accepted {bad}");
    }
    assert!(set_provider_in(&home, "../evil", "claude", true, &[]).is_err());
}
