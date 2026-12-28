use tauri::Manager;

mod account_identity;
mod activity;
mod antigravity_cli;
mod artifacts;
mod aside_link;
mod attachment_storage;
mod automations;
mod azure_devops;
mod background_work;
mod browser_link;
// Only Windows uses all of this module; the rest compiles it for its tests.
#[cfg_attr(not(windows), allow(dead_code))]
mod browser_servers;
#[cfg_attr(not(windows), allow(dead_code))]
mod browser_view;
mod chat_background;
mod checkpoint;
mod claude_folder_trust;
mod claude_interactive;
mod clickup;
mod cloud_sync;
mod codex_mono_store;
mod command_code;
mod command_code_usage;
mod control;
pub mod control_cli;
mod cursor_store;
mod debug_inspector;
mod devin_config;
mod devin_usage;
mod external_editor;
mod fs;
mod git_admission;
mod gitlab;
mod harness;
mod harness_updates;
mod inbox_media;
mod interactive_delivery;
mod jira;
mod jsonc;
// Fork (L-565): the Learn page's records.
mod learn;
mod linear;
mod link_preview;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
mod macos_background;
mod mcp;
mod menu;
mod mobile_access;
mod mobile_bookmarks;
mod mobile_router;
mod mobile_tools;
// Fork (Hari, L-277): the always-open event stream to the phone.
mod mobile_events;
// Fork (Hari, L-275): the bell's history for the phone.
mod mobile_notifications;
// Fork (Hari, L-279): Share between the computer and the phone.
mod mobile_pc;
mod mobile_pc_extra;
// Fork (Hari, L-292, L-468): auto-hibernate when idle.
mod idle_hibernate;
mod mobile_share;
// Fork (Hari, L-325): the phone's notifications in Share.
mod mobile_phone_notifications;
mod mobile_phone_usage;
mod mono;
// Fork (L-370): repositories inside a project folder that isn't one.
mod nested_repos;
// Fork (Hari, L-307): extra dimming of the screens from the phone.
#[cfg(target_os = "macos")]
mod mono_chat;
mod mono_transcript;
mod notes;
mod notifications;
mod pasteboard;
mod perf_probe;
mod pi_usage;
mod process_gpu;
mod process_metrics;
mod process_stats;
mod process_stop;
mod project_logo;
mod prompts;
mod provider_session_transfer;
mod provider_sessions;
mod pty;
#[cfg(any(target_os = "macos", target_os = "windows"))]
mod quick_composer;
mod rate_limits;
mod reminders;
mod remote;
mod remote_ssh;
// Fork (L-529 to L-532): the Resources library (files, git sync, capture).
mod resource_cloud;
mod resource_library;
mod resource_phone;
mod resource_preview;
mod resource_video;
mod resources;
mod scheduled_prompts;
mod screen_dim;
mod search;
mod session_board;
mod session_import;
mod session_metadata;
mod session_panel;
mod session_store;
#[cfg(target_os = "windows")]
mod share_bar;
mod skills;
pub mod ssh_askpass;
#[cfg(target_os = "windows")]
mod startup;
mod tasks;
mod tool_detail;
#[cfg(target_os = "macos")]
mod trackpad_zoom;
#[cfg(target_os = "windows")]
mod tray;
// Only Windows uses all of this module; the rest compiles it for its tests.
#[cfg_attr(not(windows), allow(dead_code))]
mod webview_recovery;
mod window;
mod window_transfer;
#[cfg(windows)]
mod windows;
mod worktree_lifecycle;
mod worktrees;
mod zen_window;

// Phase 1 seam: spawn / kill harness children per MonoCode thread.
// Adapters own the protocol; this host only supervises processes.

/// Project directory for new sessions — prefer cwd, else home.
#[tauri::command]
fn default_cwd() -> String {
    if let Ok(cwd) = std::env::current_dir() {
        return fs::path_to_js(&cwd);
    }
    dirs_home()
        .map(|home| fs::path_to_js(std::path::Path::new(&home)))
        .unwrap_or_else(|| "~".into())
}

#[tauri::command]
fn home_dir() -> String {
    dirs_home()
        .map(|home| fs::path_to_js(std::path::Path::new(&home)))
        .unwrap_or_else(|| "~".into())
}

pub(crate) struct PasswdIdentity {
    pub home: String,
    pub user: String,
    pub shell: String,
}

pub(crate) fn dirs_home() -> Option<String> {
    #[cfg(windows)]
    let keys = ["USERPROFILE", "HOME"];
    #[cfg(not(windows))]
    let keys = ["HOME", "USERPROFILE"];
    for key in keys {
        if let Some(home) = std::env::var_os(key) {
            let home = home.to_string_lossy().into_owned();
            if !home.is_empty() {
                return Some(home);
            }
        }
    }
    #[cfg(windows)]
    if let Some(home) = windows_home_from_parts(
        std::env::var_os("USERPROFILE"),
        std::env::var_os("HOMEDRIVE"),
        std::env::var_os("HOMEPATH"),
    ) {
        return Some(home);
    }
    passwd_identity().map(|id| id.home)
}

/// Hide the console window that Windows allocates for GUI-spawned children.
pub(crate) fn hide_window_console(cmd: &mut std::process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(WINDOWS_BACKGROUND_CREATION_FLAGS);
    }
    let _ = cmd;
}

#[cfg(windows)]
fn windows_home_from_parts(
    user_profile: Option<std::ffi::OsString>,
    home_drive: Option<std::ffi::OsString>,
    home_path: Option<std::ffi::OsString>,
) -> Option<String> {
    let non_empty = |value: Option<std::ffi::OsString>| {
        value
            .map(|value| value.to_string_lossy().into_owned())
            .filter(|value| !value.trim().is_empty())
    };
    if let Some(profile) = non_empty(user_profile) {
        return Some(profile);
    }
    let drive = non_empty(home_drive)?;
    let path = non_empty(home_path)?;
    let separator = if drive.ends_with(['\\', '/']) || path.starts_with(['\\', '/']) {
        ""
    } else {
        "\\"
    };
    Some(format!("{drive}{separator}{path}"))
}

#[cfg(windows)]
pub(crate) const WINDOWS_BACKGROUND_CREATION_FLAGS: u32 = 0x0800_0000; // CREATE_NO_WINDOW

#[cfg(all(test, windows))]
mod background_command_tests {
    use super::*;

    #[test]
    fn background_commands_keep_piped_output_and_exit_status() {
        assert_eq!(WINDOWS_BACKGROUND_CREATION_FLAGS, 0x0800_0000);

        let mut cmd = std::process::Command::new("cmd.exe");
        cmd.args(["/D", "/C", "(echo stdout)&(echo stderr 1>&2)&exit /b 7"]);
        hide_window_console(&mut cmd);

        let output = cmd.output().expect("background command should run");
        assert_eq!(output.status.code(), Some(7));
        assert!(String::from_utf8_lossy(&output.stdout).contains("stdout"));
        assert!(String::from_utf8_lossy(&output.stderr).contains("stderr"));
    }
}

/// Finder-launched .app bundles often omit HOME/USER/SHELL. Fall back to the
/// passwd database so harness CLIs still find `~/.fx` and the login keychain.
pub(crate) fn passwd_identity() -> Option<PasswdIdentity> {
    #[cfg(unix)]
    {
        let uid = unsafe { libc::getuid() };
        let mut buf = vec![0u8; 4096];
        let mut pwd = unsafe { std::mem::zeroed::<libc::passwd>() };
        let mut result = std::ptr::null_mut::<libc::passwd>();
        let rc = unsafe {
            libc::getpwuid_r(
                uid,
                &mut pwd,
                buf.as_mut_ptr() as *mut libc::c_char,
                buf.len(),
                &mut result,
            )
        };
        if rc != 0 || result.is_null() {
            return None;
        }
        unsafe {
            let user = std::ffi::CStr::from_ptr(pwd.pw_name)
                .to_string_lossy()
                .into_owned();
            let home = std::ffi::CStr::from_ptr(pwd.pw_dir)
                .to_string_lossy()
                .into_owned();
            let shell = std::ffi::CStr::from_ptr(pwd.pw_shell)
                .to_string_lossy()
                .into_owned();
            if user.is_empty() || home.is_empty() {
                return None;
            }
            Some(PasswdIdentity { home, user, shell })
        }
    }
    #[cfg(not(unix))]
    {
        None
    }
}

#[cfg(all(test, windows))]
mod home_tests {
    use std::ffi::OsString;

    use super::windows_home_from_parts;

    #[test]
    fn windows_home_prefers_user_profile_when_home_is_missing() {
        assert_eq!(
            windows_home_from_parts(
                Some(OsString::from(r"C:\Users\Nakul")),
                Some(OsString::from("D:")),
                Some(OsString::from(r"\Fallback")),
            ),
            Some(r"C:\Users\Nakul".into())
        );
    }

    #[test]
    fn windows_home_combines_drive_and_path_without_user_profile() {
        assert_eq!(
            windows_home_from_parts(
                None,
                Some(OsString::from("C:")),
                Some(OsString::from(r"\Users\Nakul")),
            ),
            Some(r"C:\Users\Nakul".into())
        );
    }
}

#[tauri::command]
fn set_traffic_lights_visible(
    #[allow(unused_variables)] window: tauri::Window,
    #[allow(unused_variables)] visible: bool,
) {
    // Fork (L-218): a Browser page in the window stops it counting as a
    // `WebviewWindow`, so take the plain window and look the pair up here.
    #[cfg(target_os = "macos")]
    if let Some(window) = window.get_webview_window(window.label()) {
        macos::set_visible(&window, visible);
    }
}

#[tauri::command]
fn set_window_background_blur(
    #[allow(unused_variables)] window: tauri::Window,
    #[allow(unused_variables)] radius: u8,
) {
    // Fork (L-218): a Browser page in the window stops it counting as a
    // `WebviewWindow`, so take the plain window and look the pair up here.
    #[cfg(target_os = "macos")]
    if let Some(window) = window.get_webview_window(window.label()) {
        macos::set_background_blur_radius(&window, radius);
    }
}

#[tauri::command]
fn set_dock_badge(
    #[allow(unused_variables)] window: tauri::Window,
    #[allow(unused_variables)] count: u32,
) {
    // Fork (L-218): a Browser page in the window stops it counting as a
    // `WebviewWindow`, so take the plain window and look the pair up here.
    #[cfg(target_os = "macos")]
    if let Some(window) = window.get_webview_window(window.label()) {
        macos::set_window_badge(&window, count);
    }
}

#[tauri::command]
fn set_trackpad_zoom_enabled(
    #[allow(unused_variables)] window: tauri::Window,
    #[allow(unused_variables)] enabled: bool,
) {
    // Fork (L-218): a Browser page in the window stops it counting as a
    // `WebviewWindow`, so take the plain window and look the pair up here.
    #[cfg(target_os = "macos")]
    if let Some(window) = window.get_webview_window(window.label()) {
        trackpad_zoom::set_enabled(&window, enabled);
    }
}

// Async so the window is built off the main thread. Building it from a sync
// command deadlocks WebView2 on Windows and leaves the new window blank.
#[tauri::command]
async fn open_new_window(app: tauri::AppHandle) -> Result<(), String> {
    window::open_new_window(&app)
}

fn should_request_quit(code: Option<i32>) -> bool {
    code.is_some() || cfg!(any(target_os = "linux", target_os = "windows"))
}

/// Fork (Hari, L-303): the files after `--share` (Explorer's "Share with Hari"
/// and Send to). None when the app wasn't started for that.
#[cfg(any(target_os = "windows", test))]
fn share_args(argv: &[String]) -> Option<Vec<String>> {
    let at = argv.iter().position(|arg| arg == "--share")?;
    Some(
        argv[at + 1..]
            .iter()
            .filter(|arg| !arg.is_empty())
            .cloned()
            .collect(),
    )
}

#[cfg(target_os = "windows")]
fn launch_share_args() -> Option<Vec<String>> {
    share_args(&std::env::args().collect::<Vec<_>>())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    #[cfg(all(debug_assertions, target_os = "macos"))]
    {
        let version = context.package_info().version.to_string();
        let bundle_version = context
            .config()
            .bundle
            .macos
            .bundle_version
            .as_deref()
            .unwrap_or(&version);
        macos::ensure_dev_bundle(&version, bundle_version);
    }
    #[cfg(target_os = "macos")]
    macos::register_spellcheck_default();
    #[cfg(windows)]
    windows::initialize().expect("Failed to initialize Windows process safety");
    let builder = tauri::Builder::default();
    // Closing to the tray leaves the process running without a taskbar entry,
    // so a second launch must reopen it instead of starting another instance.
    // Registered first so the duplicate exits before any setup runs.
    #[cfg(target_os = "windows")]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        // Fork (Hari, L-303): Explorer's "Share with Hari" sends without
        // showing or focusing the app.
        if let Some(paths) = share_args(&argv) {
            mobile_share::share_from_explorer(app, paths);
            return;
        }
        // Fork (Hari, L-314): a sign-in launch with Hari already running.
        if startup::at_sign_in(&argv) {
            return;
        }
        let _ = window::show_hidden_or_open_new(app);
    }));
    // Fork (Hari, L-314): Launch on startup (the Settings switch).
    #[cfg(target_os = "windows")]
    let builder = builder.plugin(tauri_plugin_autostart::init(
        tauri_plugin_autostart::MacosLauncher::LaunchAgent,
        Some(vec![startup::ARG]),
    ));
    let app = builder
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_filter(window::is_workspace_window)
                .build(),
        )
        .register_uri_scheme_protocol(artifacts::HTML_SCHEME, |ctx, request| {
            artifacts::serve_html(ctx.app_handle(), &request)
        })
        .manage(harness::HarnessHost::new())
        .manage(std::sync::Arc::new(skills::install::InstallHost::default()))
        .manage(pty::PtyHost::new())
        .manage(claude_interactive::InteractiveHost::default())
        .manage(process_stats::ProcessStats::default())
        .manage(activity::agent::NotesAgent::new())
        .manage(browser_view::BrowserTabs::default())
        .manage(webview_recovery::WebviewRecovery::default())
        .manage(remote::RemoteConnections::default())
        .manage(window_transfer::WindowTransferState::new())
        .setup(|app| {
            harness::reap_orphaned_harness_processes();
            session_store::init(app.handle())?;
            control::init(app.handle())?;
            // Fork (Hari, L-277): a broken outbox file must not stop the app.
            if let Err(error) = mobile_events::init(app.handle()) {
                eprintln!("monocode: phone outbox: {error}");
            }
            if let Err(error) = mobile_share::init(app.handle()) {
                eprintln!("monocode: Share history: {error}");
            }
            // Fork (Hari, L-280): the phone's chosen apps.
            if let Err(error) = mobile_pc::init(app.handle()) {
                eprintln!("monocode: phone apps: {error}");
            }
            mobile_access::init(app.handle())?;
            // Fork (Hari, L-578): the user's own online copy, when it is on.
            cloud_sync::init(app.handle());
            // Fork (L-468): after the phone link, so its signal reaches Hari.
            idle_hibernate::init(app.handle());
            // Fork (Hari, L-303): started by "Share with Hari" with the app
            // closed: it starts minimised and sends.
            #[cfg(target_os = "windows")]
            if let Some(paths) = launch_share_args() {
                if let Some(window) = app.get_window("main") {
                    let _ = window.minimize();
                }
                mobile_share::share_from_explorer(app.handle(), paths);
            }
            aside_link::init(app.handle())?;
            browser_link::init(app.handle())?;
            reminders::init(app.handle());
            scheduled_prompts::init(app.handle());
            checkpoint::init(app.handle())?;
            activity::init(app.handle());
            menu::install(app.handle())?;
            #[cfg(target_os = "windows")]
            tray::install(app.handle())?;
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            {
                quick_composer::init(app.handle())?;
            }
            #[cfg(target_os = "windows")]
            share_bar::init(app.handle());
            #[cfg(target_os = "macos")]
            {
                mono_chat::init(app.handle())?;
                macos::install_dock_menu(app.handle());
                if let Some(window) = app.get_webview_window("main") {
                    macos::install(&window);
                }
            }
            #[cfg(target_os = "linux")]
            {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_decorations(false);
                    let _ = window.set_shadow(true);
                }
            }
            #[cfg(target_os = "windows")]
            {
                if let Some(window) = app.get_webview_window("main") {
                    window::prepare_windows_window(window.as_ref());
                    webview_recovery::install(&window);
                    // Fork (Hari, L-314): started at sign-in, it stays in
                    // the tray: hidden here, at once. Not hidden in the window config: a
                    // window created hidden lost its see-through glass (L-314 fix).
                    if startup::at_sign_in(&std::env::args().collect::<Vec<_>>()) {
                        let _ = window.hide();
                    } else {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            menu::dispatch(app, event.id().as_ref());
        })
        .invoke_handler(tauri::generate_handler![
            browser_view::browser_open,
            browser_view::browser_select,
            browser_view::browser_preload,
            browser_view::browser_zoom,
            browser_view::browser_devtools,
            browser_view::browser_screenshot,
            browser_view::browser_pick,
            browser_view::browser_response_body,
            browser_view::browser_local_servers,
            browser_view::browser_set_bounds,
            browser_view::browser_set_visible,
            browser_view::browser_history,
            browser_view::browser_close,
            browser_view::browser_context_element,
            browser_view::browser_page_action,
            aside_link::aside_link_status,
            aside_link::aside_link_configure,
            aside_link::aside_link_attach,
            aside_link::aside_link_detach,
            aside_link::aside_link_push,
            aside_link::aside_link_finish,
            aside_link::aside_link_write_models,
            aside_link::aside_link_project,
            aside_link::aside_link_resume,
            aside_link::aside_link_attachment,
            aside_link::aside_link_open_app,
            browser_link::browser_link_status,
            browser_link::browser_link_configure,
            browser_link::browser_link_pair_code,
            browser_link::browser_link_unpair,
            browser_link::browser_link_attach,
            browser_link::browser_link_detach,
            browser_link::browser_link_reply,
            browser_link::browser_link_install_extension,
            browser_link::browser_link_open_extensions_page,
            mobile_access::mobile_status,
            mobile_access::mobile_configure,
            mobile_access::mobile_invite,
            mobile_access::mobile_cancel_invite,
            mobile_access::mobile_revoke,
            mobile_access::mobile_publish,
            mobile_access::mobile_reply,
            mobile_notifications::mobile_notifications_publish,
            mobile_share::mobile_share_list,
            mobile_share::mobile_share_send_text,
            mobile_share::mobile_share_send_clipboard,
            mobile_share::mobile_share_send_files,
            mobile_share::mobile_share_remove,
            mobile_share::mobile_share_mark,
            mobile_share::mobile_share_clear,
            mobile_share::mobile_share_storage,
            mobile_share::mobile_share_set_limit,
            mobile_share::mobile_phone_files_list,
            mobile_phone_notifications::mobile_phone_notifications_list,
            mobile_phone_notifications::mobile_phone_notification_dismiss,
            mobile_phone_notifications::mobile_phone_notifications_clear,
            mobile_share::mobile_phone_files_send,
            mobile_pc::mobile_pc_phone_stats,
            mobile_pc::mobile_pc_ring,
            mobile_pc::mobile_pc_apps_list,
            mobile_pc::mobile_pc_apps_add,
            mobile_pc::mobile_pc_apps_remove,
            mobile_pc::mobile_pc_apps_reset,
            mobile_pc::minimal::mobile_pc_minimal_list,
            mobile_pc::minimal::mobile_pc_minimal_add,
            mobile_pc::minimal::mobile_pc_minimal_remove,
            idle_hibernate::idle_hibernate_get,
            idle_hibernate::idle_hibernate_set,
            idle_hibernate::idle_hibernate_snooze,
            idle_hibernate::idle_hibernate_busy,
            mobile_access::mobile_push,
            remote::remote_machines,
            remote::remote_connect,
            remote::remote_disconnect,
            remote::remote_request,
            remote::remote_ssh_begin,
            remote::remote_ssh_reconnect,
            remote::remote_ssh_poll,
            remote::remote_ssh_answer,
            remote::remote_ssh_cancel,
            control::control_enable,
            control::control_disable,
            control::control_reply,
            control::control_save,
            control::control_load,
            control::control_scopes,
            control::control_write_path,
            control::control_attach_worker,
            control::control_authorize_turn,
            control::control_revoke_app_access,
            control::control_turn_finished,
            control::app_cli_path,
            default_cwd,
            home_dir,
            antigravity_cli::antigravity_helper_directory,
            command_code::command_code_helper_directory,
            command_code::command_code_model_catalog,
            notifications::notification_permission,
            notifications::request_notification_permission,
            notifications::show_notification,
            notifications::open_notification_settings,
            prompts::prompts_list,
            prompts::prompts_upsert,
            prompts::prompts_delete,
            prompts::prompts_mark_used,
            session_metadata::session_metadata_list,
            session_metadata::session_metadata_upsert,
            session_panel::session_panel_get,
            session_panel::session_panel_save,
            reminders::reminder_list,
            scheduled_prompts::scheduled_prompt_list,
            scheduled_prompts::scheduled_prompt_save,
            scheduled_prompts::scheduled_prompt_delete,
            scheduled_prompts::scheduled_prompts_ready,
            reminders::reminder_set,
            reminders::reminder_clear,
            reminders::reminder_configure,
            reminders::reminder_take_open,
            reminders::reminder_register_window,
            reminders::reminder_open,
            automations::automations_list,
            automations::automations_upsert,
            automations::automations_delete,
            automations::automation_runs_list,
            automations::automation_runs_recover,
            automations::automation_run_now,
            automations::automations_claim_due,
            automations::automations_claim_event,
            automations::automation_run_update,
            external_editor::list_external_editors,
            external_editor::open_in_external_editor,
            fs::resolve_project_location,
            fs::open_path_with_default_app,
            fs::list_dir,
            fs::list_project_files,
            fs::git_diff_stats,
            fs::git_diff_index,
            fs::git_diff_files,
            nested_repos::git_nested_repos,
            fs::git_file_diff,
            fs::git_history,
            fs::git_commit_files,
            fs::git_commit_file_diff,
            fs::git_stage_file,
            fs::git_stage_contents,
            fs::git_unstage_file,
            fs::git_discard_file,
            fs::git_discard_all,
            fs::git_stage_all,
            fs::git_unstage_all,
            fs::git_commit,
            fs::git_locate_files,
            fs::git_head_message,
            fs::git_staged_context,
            fs::git_push,
            fs::git_pull,
            fs::git_sync,
            fs::git_range_context,
            fs::git_pr_status,
            fs::git_pr_create,
            fs::git_github_status,
            fs::github_monocode_star_status,
            fs::github_star_monocode,
            fs::git_github_repo,
            fs::git_github_repositories,
            fs::git_github_work_item,
            fs::git_github_work_items,
            fs::git_github_work_item_details,
            fs::git_github_work_item_thread,
            fs::git_github_work_item_comment,
            fs::git_github_pr_action,
            fs::git_github_pr_diff,
            fs::git_github_pr_checks,
            fs::git_github_check_details,
            inbox_media::fetch_inbox_media,
            gitlab::gitlab_status,
            gitlab::gitlab_set_config,
            gitlab::gitlab_repo,
            gitlab::gitlab_list_work_items,
            gitlab::gitlab_list_todos,
            gitlab::gitlab_work_item_details,
            gitlab::gitlab_work_item_thread,
            gitlab::gitlab_work_item_comment,
            gitlab::gitlab_mr_diff,
            azure_devops::azure_devops_status,
            azure_devops::azure_devops_set_config,
            azure_devops::azure_devops_repo,
            azure_devops::azure_devops_list_work_items,
            azure_devops::azure_devops_list_todos,
            azure_devops::azure_devops_work_item_details,
            azure_devops::azure_devops_work_item_thread,
            azure_devops::azure_devops_work_item_comment,
            azure_devops::azure_devops_mr_diff,
            clickup::clickup_status,
            clickup::clickup_set_token,
            clickup::clickup_disconnect,
            clickup::clickup_me,
            clickup::clickup_list,
            clickup::clickup_list_members,
            clickup::clickup_tasks,
            clickup::clickup_task,
            clickup::clickup_task_details,
            clickup::clickup_create_task,
            clickup::clickup_update_task,
            clickup::clickup_post_comment,
            clickup::clickup_download_attachment,
            clickup::clickup_save_attachment,
            clickup::clickup_upload_attachment,
            linear::linear_status,
            linear::linear_set_token,
            linear::linear_list_teams,
            linear::linear_list_issues,
            linear::linear_issue_details,
            linear::linear_issue_thread,
            linear::linear_issue_comment,
            jira::jira_status,
            jira::jira_set_config,
            jira::jira_list_projects,
            jira::jira_list_issues,
            jira::jira_issue_details,
            jira::jira_issue_thread,
            jira::jira_issue_comment,
            link_preview::fetch_link_preview,
            link_preview::fetch_web_page,
            fs::git_branches,
            fs::git_checkout,
            fs::git_create_branch,
            fs::git_stash,
            worktrees::git_worktrees,
            worktrees::git_worktree_create,
            worktrees::git_orchestration_worktree_create,
            worktrees::git_worktree_rename_branch,
            worktrees::git_worktree_check_remove,
            worktrees::git_worktree_remove,
            worktrees::git_orchestration_worktree_remove,
            worktrees::git_orchestration_branch_remove,
            fs::create_path,
            fs::rename_path,
            fs::delete_path,
            fs::copy_path,
            fs::move_path,
            fs::reveal_path,
            pasteboard::clipboard_file_paths,
            pasteboard::clipboard_image,
            pasteboard::copy_file_to_clipboard,
            fs::clone_repo,
            fs::read_file_preview,
            fs::stat_files,
            fs::inspect_paths,
            fs::read_file_base64,
            fs::read_wallpaper_base64,
            fs::persist_wallpaper,
            fs::retain_managed_wallpaper,
            fs::clear_managed_wallpaper,
            fs::read_binary_file,
            fs::canonicalize_project_image_path,
            fs::read_project_image_file,
            fs::read_project_image,
            fs::allow_video_stream,
            fs::write_attachment,
            fs::ensure_scratch_chat,
            fs::scratch_chat_path,
            fs::scratch_chat_file_count,
            fs::ensure_whiteboard_dir,
            fs::write_base64_file,
            fs::save_generated_image,
            fs::delete_generated_images,
            fs::read_text_file,
            fs::mobile_list_dir,
            fs::mobile_read_text_file,
            fs::omp_session_interjections,
            fs::omp_active_assistant_texts,
            fs::claude_shell_commands,
            fs::write_text_file,
            skills::list_skills,
            skills::manage::skill_set_enabled,
            skills::manage::skill_set_enabled_everywhere,
            skills::manage::skills_disabled_list,
            skills::manage::list_skill_copies,
            skills::manage::skills_sync,
            skills::manage::skills_push_one,
            skills::manage::skill_places,
            skills::manage::skill_provider_set,
            skills::manage::skill_delete_plan,
            skills::manage::skill_delete,
            skills::manage::skill_copy_to_library,
            skills::manage::skills_duplicates,
            skills::manage::skill_keep,
            skills::manage::skill_types_get,
            skills::manage::skill_types_set,
            skills::install::skills_install,
            skills::install::skills_install_cancel,
            skills::install::skills_install_preview,
            search::search_project,
            search::cancel_project_search,
            cursor_store::cursor_tool_calls,
            cursor_store::cursor_subagent_runs,
            harness::harness_resolve_cursor,
            harness::harness_resolve_codex,
            harness::harness_resolve_opencode,
            harness::harness_resolve_configured,
            harness::harness_runtime_binary_paths,
            harness::harness_resolve_claude,
            harness::claude_mcp_list,
            mcp::mcp_discover,
            mcp::library::mcp_copy_to,
            mcp::library::mcp_probe,
            mcp::library::mcp_probe_cancel,
            mcp::library::mcp_probe_cached,
            mcp::library::mcp_server_config,
            mcp::global::mcp_remove,
            mcp::global::mcp_sync_accounts,
            mcp::global::mcp_add_everywhere,
            attachment_storage::attachment_storage_scan,
            attachment_storage::attachment_storage_delete,
            mcp::controls::mcp_set_enabled,
            mcp::mcp_add,
            harness::claude_mcp_add,
            harness::claude_mcp_remove,
            harness::mcp_provider_login,
            harness::harness_resolve_omp,
            harness::harness_resolve_pi,
            harness::harness_resolve_fx,
            harness::harness_resolve_grok,
            harness::harness_resolve_devin,
            harness::harness_resolve_antigravity_cli,
            harness::harness_resolve_cline,
            harness::harness_probe_provider,
            harness::harness_resolve_hermes,
            harness::harness_resolve_command_code,
            harness::harness_free_port,
            harness::harness_spawn,
            codex_mono_store::codex_mono_store_prepare,
            codex_mono_store::codex_mono_store_copy,
            codex_mono_store::codex_mono_store_restore_agent_state,
            provider_session_transfer::provider_session_transfer,
            harness::harness_write,
            harness::harness_kill,
            harness::harness_kill_all,
            harness::harness_http,
            harness::harness_sse_open,
            harness::harness_sse_close,
            harness::harness_exec,
            harness_updates::harness_latest_version,
            harness_updates::harness_update_check_claim,
            harness_updates::harness_update,
            harness::provider_account_remove,
            account_identity::provider_account_identity,
            pi_usage::fetch_pi_usage,
            antigravity_cli::antigravity_cli_agents,
            rate_limits::fetch_claude_usage,
            rate_limits::fetch_opencode_go_usage,
            command_code_usage::fetch_command_code_usage,
            devin_usage::fetch_devin_usage,
            pty::pty_spawn,
            claude_interactive::claude_interactive_start,
            harness::harness_stop_confirmed,
            claude_interactive::claude_interactive_poll,
            claude_interactive::claude_interactive_send,
            claude_interactive::claude_interactive_submit,
            claude_interactive::claude_interactive_reply,
            claude_interactive::claude_interactive_terminal,
            claude_interactive::claude_interactive_stop,
            claude_interactive::claude_interactive_park,
            claude_interactive::claude_interactive_attachments,
            process_stats::process_monitor_stats,
            process_stop::process_stop_tool,
            process_stop::claude_interactive_stop_background,
            pty::pty_replay,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_status,
            pty::pty_kill,
            pty::pty_kill_all,
            session_store::session_upsert,
            session_store::session_list_by_project,
            session_store::session_list_scratch,
            session_store::session_list_sidechats,
            session_store::session_rebase_project,
            session_store::session_list_linked,
            session_store::session_search,
            session_store::cancel_session_search,
            session_store::session_get,
            session_store::session_tool_detail,
            mono_transcript::mono_session_get,
            mono_transcript::mono_session_page,
            mono_transcript::mono_session_upsert,
            mono_transcript::mono_session_find,
            session_store::session_delete,
            session_store::session_set_archived,
            session_store::session_set_pinned,
            session_store::session_set_linked_work_item,
            session_store::session_set_in_flight,
            session_store::session_list_in_flight,
            session_store::session_take_in_flight,
            session_store::workspace_set_snapshot,
            session_store::workspace_get_snapshot,
            session_import::scan_external_sessions,
            session_import::read_external_transcript,
            provider_sessions::provider_sessions_list,
            provider_sessions::provider_sessions_find,
            provider_sessions::provider_sessions_resolve,
            provider_sessions::provider_sessions_set_archived,
            provider_sessions::provider_sessions_bind,
            provider_sessions::provider_sessions_for_session,
            provider_sessions::provider_sessions_unbind,
            provider_sessions::provider_sessions_validate_source,
            provider_sessions::provider_sessions_history,
            provider_sessions::claude_copy_session,
            debug_inspector::debug_inspector_local_evidence,
            debug_inspector::debug_inspector_session_identity,
            provider_sessions::provider_cloud_save,
            provider_sessions::provider_cloud_list,
            learn::learn_list,
            learn::learn_put,
            learn::learn_delete,
            learn::learn_folder,
            learn::learn_jobs,
            cloud_sync::cloud_sync_status,
            cloud_sync::cloud_sync_connect,
            cloud_sync::cloud_sync_set_space,
            cloud_sync::cloud_sync_code,
            cloud_sync::cloud_sync_run,
            cloud_sync::cloud_sync_disconnect,
            notes::notes_list,
            notes::notes_get,
            notes::notes_upsert,
            artifacts::artifacts_list,
            artifacts::artifacts_get,
            artifacts::artifacts_upsert,
            artifacts::artifacts_delete,
            notes::notes_delete,
            activity::activity_record,
            activity::activity_list,
            activity::activity_period_summary,
            activity::activity_period_summarize,
            activity::activity_watch_summary,
            activity::activity_phone_summary,
            activity::activity_agent_status,
            activity::activity_agent_configure,
            activity::activity_agent_retry,
            notes::notes_save_image,
            notes::notes_image_path,
            tasks::tasks_list,
            tasks::tasks_get,
            tasks::tasks_upsert,
            tasks::tasks_delete,
            session_board::session_board_list,
            session_board::session_board_upsert,
            session_board::session_board_hide,
            session_board::session_board_remove,
            mono::mono_load,
            mono::mono_read,
            mono::mono_save,
            checkpoint::session_checkpoint_ensure,
            checkpoint::session_checkpoint_begin_turn,
            checkpoint::session_checkpoint_finish_turn,
            checkpoint::session_checkpoint_prepare,
            checkpoint::session_checkpoint_capture,
            checkpoint::session_checkpoint_status,
            checkpoint::session_checkpoint_apply,
            checkpoint::session_checkpoint_cleanup_safe,
            checkpoint::session_checkpoint_forget,
            checkpoint::session_checkpoint_file_diff,
            checkpoint::session_checkpoint_undo,
            checkpoint::session_checkpoint_keep,
            set_traffic_lights_visible,
            set_window_background_blur,
            set_dock_badge,
            set_trackpad_zoom_enabled,
            #[cfg(target_os = "macos")]
            menu::keybindings_set_overrides,
            #[cfg(target_os = "macos")]
            menu::autosave_set_enabled,
            open_new_window,
            window::hide_window,
            window::destroy_window,
            window::quit_poll_reply,
            window::quit_decision,
            window::quit_ready,
            window::set_window_glass_enabled,
            zen_window::zen_window_enter,
            zen_window::zen_window_exit,
            zen_window::zen_window_pin,
            zen_window::zen_window_widen,
            zen_window::zen_window_narrow,
            webview_recovery::take_webview_recovery,
            #[cfg(target_os = "windows")]
            startup::startup_launch_get,
            #[cfg(target_os = "windows")]
            startup::startup_launch_set,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::quick_composer_set_enabled,
            #[cfg(target_os = "windows")]
            share_bar::share_bar_set_enabled,
            resource_library::resources_init,
            resource_library::resources_list,
            resource_library::resources_write,
            resource_library::resources_delete,
            resource_library::resources_import_file,
            resource_library::resources_write_file,
            resource_library::resources_remove_file,
            resource_library::resources_download_image,
            resource_video::resources_video_tools,
            resource_video::resources_video_set_up,
            resource_video::resources_video_remove_tools,
            resource_video::resources_video_save,
            resource_video::resources_video_stop,
            resource_library::clipboard_text,
            resource_library::resources_git_status,
            resource_library::resources_git_set_remote,
            resource_library::resources_git_commit,
            resource_library::resources_git_push,
            resource_library::resources_remote_is_public,
            resource_library::resources_github_repo,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            resource_library::capture::resources_capture_set_enabled,
            #[cfg(target_os = "windows")]
            share_bar::share_bar_hide,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::quick_composer_prepare,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::quick_composer_fit,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::quick_composer_submit,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::quick_composer_take,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::quick_composer_ack,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::screenshots::quick_composer_release_capture,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::quick_composer_capture,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::git_popup::quick_git_open,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::git_popup::quick_git_state,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::git_popup::quick_git_fit,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::git_popup::quick_git_complete,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            quick_composer::git_popup::quick_composer_dismiss,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_sync,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_publish,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_state,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_ready,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_action,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_take,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_accept,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_reply,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_keep_alive,
            #[cfg(target_os = "macos")]
            mono_chat::mono_chat_switch,
            #[cfg(target_os = "macos")]
            mono_chat::mono_menu_bar_set_visible,
            window_transfer::stage_window_transfer,
            window_transfer::take_window_transfer,
            chat_background::save_chat_background,
            resources::resource_usage,
            perf_probe::perf_ping_main,
            perf_probe::perf_ping_pool,
            perf_probe::perf_ping_db,
            resources::resource_processes,
            resources::resource_stop_tool,
            chat_background::remove_chat_background,
            chat_background::save_project_chat_background,
            chat_background::remove_project_chat_background,
            project_logo::save_project_logo,
            project_logo::remove_project_logo,
            project_logo::forget_logo_file,
            project_logo::detect_project_logo,
        ])
        .build(context)
        .expect("error while building MonoCode");

    app.run(|handle, event| match event {
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => {
            // A visible floating panel must not make a hidden workspace
            // unreachable from the Dock.
            if !window::workspace_windows(handle)
                .iter()
                .any(|window| window.is_visible().unwrap_or(false))
            {
                let _ = window::show_hidden_or_open_new(handle);
            }
        }
        tauri::RunEvent::Ready => {
            #[cfg(target_os = "macos")]
            {
                macos::request_badge_authorization();
                notifications::install_delegate(handle);
                #[cfg(debug_assertions)]
                macos::prefer_bundle_dock_icon();
            }
            // Fork (Hari, L-314): started at sign-in, it stays in the tray.
            #[cfg(target_os = "windows")]
            let at_sign_in = startup::at_sign_in(&std::env::args().collect::<Vec<_>>());
            #[cfg(not(target_os = "windows"))]
            let at_sign_in = false;
            if !at_sign_in {
                window::ensure_launch_window_visible(handle);
            }
            #[cfg(target_os = "windows")]
            if launch_share_args().is_none() && !at_sign_in {
                if let Some(window) = handle.get_window("main") {
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        }
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::Destroyed,
            ..
        } => {
            window::forget_quit_window(handle, &label);
            // Fork (L-213): crash recovery destroyed it to build it again, so
            // its chats keep running.
            #[cfg(target_os = "windows")]
            if webview_recovery::take_rebuild(handle, &label) {
                return;
            }
            let other_window = window::workspace_windows(handle)
                .iter()
                .any(|window| window.label() != label);
            control::window_closed(handle, &label);
            #[cfg(target_os = "macos")]
            mono_chat::window_closed(handle, &label);
            if !other_window {
                reap_harness_children(handle);
            }
        }
        tauri::RunEvent::ExitRequested { api, code, .. } => {
            if window::allow_exit() {
                return;
            }
            api.prevent_exit();
            // Last window destroyed (red button). Stay in the dock on macOS;
            // ⌘Q is a separate menu handler and arrives with an exit code.
            // Linux and Windows have no dock, so the last close is a quit.
            if !should_request_quit(code) {
                return;
            }
            // Fork (L-213): the last window was destroyed only to be rebuilt.
            if code.is_none() && webview_recovery::rebuilding_recently(handle) {
                return;
            }
            window::request_quit(handle);
        }
        tauri::RunEvent::Exit => {
            handle.state::<remote::RemoteConnections>().shutdown();
            reap_harness_children(handle);
        }
        _ => {}
    });
}

fn reap_harness_children(handle: &tauri::AppHandle) {
    resource_video::stop_all();
    if let Some(host) = handle.try_state::<harness::HarnessHost>() {
        host.kill_all();
    }
    if let Some(host) = handle.try_state::<pty::PtyHost>() {
        host.kill_all();
    }
    if let Some(agent) = handle.try_state::<activity::agent::NotesAgent>() {
        agent.shutdown();
    }
}

#[cfg(test)]
mod tests {
    use super::should_request_quit;

    #[test]
    fn explicit_exit_requests_quit() {
        assert!(should_request_quit(Some(0)));
    }

    #[cfg(any(target_os = "linux", target_os = "windows"))]
    #[test]
    fn last_window_close_requests_quit_without_dock() {
        assert!(should_request_quit(None));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn last_window_close_stays_alive_with_dock() {
        assert!(!should_request_quit(None));
    }
}

#[cfg(test)]
mod share_args_tests {
    use super::share_args;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|arg| arg.to_string()).collect()
    }

    #[test]
    fn takes_the_files_after_share() {
        assert_eq!(
            share_args(&args(&["hari.exe", "--share", "C:a.txt", "D: c.png"])),
            Some(args(&["C:a.txt", "D: c.png"]))
        );
        assert_eq!(share_args(&args(&["hari.exe", "--share"])), Some(vec![]));
        assert_eq!(share_args(&args(&["hari.exe"])), None);
    }
}
