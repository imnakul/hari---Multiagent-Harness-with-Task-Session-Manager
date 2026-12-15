use super::*;
use crate::mcp::read_json;

struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("monocode-mcp-controls-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(path.join("home")).unwrap();
        std::fs::create_dir_all(path.join("project/.git")).unwrap();
        Self(path)
    }
    fn home(&self) -> PathBuf {
        self.0.join("home")
    }
    fn project(&self) -> PathBuf {
        self.0.join("project")
    }
    fn write(&self, path: &Path, raw: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, raw).unwrap();
    }
    fn toggle(
        &self,
        provider: &str,
        scope: &str,
        path: &Path,
        name: &str,
        enabled: bool,
    ) -> Result<(), String> {
        set_enabled(
            &self.home(),
            &self.project(),
            None,
            None,
            &crate::mcp::Accounts::default(),
            provider,
            scope,
            &path.to_string_lossy(),
            name,
            enabled,
        )
    }
    fn rows(&self) -> Vec<super::super::McpConnection> {
        discover(
            &self.home(),
            &self.project(),
            None,
            &self.home().join("desktop.json"),
            None,
            &crate::mcp::Accounts::default(),
        )
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn codex_preserves_comments_and_inline_tables() {
    let raw = "# account stays\nmodel = 'gpt'\n[mcp_servers.'docs.tools']\ncommand = 'node'\nenabled = false # keep flag comment\nenv = { TOKEN = '${SECRET}', OTHER = 'yes' }\n[mcp_servers.other]\nurl = 'https://example.test'\n";
    assert_eq!(
        edit_codex(raw, "docs.tools", true).unwrap(),
        raw.replace("enabled = false", "enabled = true")
    );
    let inline = "mcp_servers = { docs = { command = 'node', enabled = false }, other = { command = 'else' } } # saved\n";
    let result = edit_codex(inline, "docs", true).unwrap();
    assert!(result.contains("enabled = true"));
    assert!(result.contains("other = { command = 'else' }"));
    assert!(result.ends_with("# saved\n"));
}

#[test]
fn codex_adds_missing_flag_before_subtables() {
    let raw = "[mcp_servers.docs]\ncommand = 'node'\n[mcp_servers.docs.env]\nTOKEN = 'keep'\n[mcp_servers.other]\nenabled = false\n";
    let result = edit_codex(raw, "docs", false).unwrap();
    let value: toml::Value = toml::from_str(&result).unwrap();
    assert_eq!(
        value["mcp_servers"]["docs"]["enabled"].as_bool(),
        Some(false)
    );
    assert_eq!(
        value["mcp_servers"]["docs"]["env"]["TOKEN"].as_str(),
        Some("keep")
    );
    assert!(result.contains("[mcp_servers.other]\nenabled = false\n"));
}

#[test]
fn codex_preserves_windows_line_endings() {
    let raw = "# keep\r\n[mcp_servers.docs]\r\ncommand = 'node'\r\nenabled = false # saved\r\n";
    assert_eq!(
        edit_codex(raw, "docs", true).unwrap(),
        raw.replace("false", "true")
    );
    let raw = "# keep\r\n[mcp_servers.docs]\r\ncommand = 'node'\r\n";
    let result = edit_codex(raw, "docs", false).unwrap();
    assert!(result.contains("enabled = false\r\n"));
    assert!(!result.replace("\r\n", "").contains('\n'));
}

#[test]
fn opencode_preserves_jsonc_bytes_crlf_and_trailing_commas() {
    let raw = "{\r\n // keep provider preference\r\n \"theme\": \"dark\", \"mcp\": {\"døcs\": {\"command\": [\"node\"], /* keep */ \"enabled\": false, \"environment\": {\"TOKEN\": \"http://token/*literal*/\"},}, \"other\": {\"enabled\": false},},\r\n}\r\n";
    assert_eq!(
        edit_opencode(raw, "døcs", true).unwrap(),
        raw.replacen("\"enabled\": false", "\"enabled\": true", 1)
    );
}

#[test]
fn opencode_two_uses_disabled_and_keeps_timeouts_and_credentials() {
    let raw = r#"{"mcp":{"timeout":{"connect":1000},"servers":{"docs":{"url":"https://example.test","headers":{"Auth":"unchanged"}},"other":{"disabled":true}}}}"#;
    let result = edit_opencode(raw, "docs", false).unwrap();
    let value = json_value(&result).unwrap();
    assert_eq!(value["mcp"]["servers"]["docs"]["disabled"], true);
    assert_eq!(value["mcp"]["timeout"]["connect"], 1000);
    assert!(result.contains(r#""other":{"disabled":true}"#));
    assert!(result.contains(r#""headers":{"Auth":"unchanged"}"#));
    assert_eq!(
        json_value(&edit_opencode(&result, "docs", true).unwrap()).unwrap()["mcp"]["servers"]
            ["docs"]["disabled"],
        false
    );
}

#[test]
fn server_named_servers_is_not_mistaken_for_v2() {
    let raw = r#"{"mcp":{"servers":{"type":"local","command":["node"],"enabled":false}}}"#;
    assert_eq!(
        edit_opencode(raw, "servers", true).unwrap(),
        raw.replace("false", "true")
    );
}

#[test]
fn opencode_removes_conflicting_disable_state() {
    for raw in [
        r#"{"mcp":{"docs":{"command":["node"],"enabled":false,"disabled":true}}}"#,
        r#"{"mcp":{"servers":{"docs":{"command":"node","enabled":false,"disabled":true}}}}"#,
    ] {
        let result = edit_opencode(raw, "docs", true).unwrap();
        assert!(!result.contains("\"enabled\":false"));
        assert!(!result.contains("\"disabled\":true"));
    }
}

#[test]
fn invalid_flags_duplicate_keys_and_missing_entries_fail_closed() {
    assert!(edit_codex("[mcp_servers.docs]\nenabled = 'false'", "docs", true).is_err());
    assert!(edit_codex("[mcp_servers.other]\ncommand = 'node'", "docs", true).is_err());
    for raw in [
        r#"{"mcp":{"docs":{"enabled":"false"}}}"#,
        r#"{"mcp":{"docs":{"enabled":true,"enabled":false}}}"#,
        r#"{"mcp":{}}"#,
        "{ invalid }",
    ] {
        assert!(edit_opencode(raw, "docs", true).is_err());
    }
}

#[test]
fn claude_keeps_mcp_definitions_project_approvals_and_other_projects() {
    let raw = r#"{"mcpServers":{"docs":{"command":"node","args":["keep"]}},"projects":{"/selected":{"enabledMcpServers":["docs","other"],"disabledMcpjsonServers":["unapproved"]},"/other":{"disabledMcpServers":["docs"]}}}"#;
    let result = edit_claude(raw, Path::new("/selected"), "docs", false).unwrap();
    let value = json_value(&result).unwrap();
    assert_eq!(
        value["projects"]["/selected"]["disabledMcpServers"],
        serde_json::json!(["docs"])
    );
    assert_eq!(
        value["projects"]["/selected"]["enabledMcpServers"],
        serde_json::json!(["docs", "other"])
    );
    assert_eq!(
        value["projects"]["/selected"]["disabledMcpjsonServers"],
        serde_json::json!(["unapproved"])
    );
    assert!(result.contains(r#""/other":{"disabledMcpServers":["docs"]}"#));
    assert!(result.contains(r#""enabledMcpServers":["docs","other"]"#));
    assert!(result.contains(r#""mcpServers":{"docs":{"command":"node","args":["keep"]}}"#));
}

#[test]
fn claude_list_edits_preserve_comments_and_remove_duplicates() {
    let raw = "{\"projects\":{\"/p\":{\"disabledMcpServers\":[ /* a */ \"docs\", // b\n \"keep\", /* c */ \"docs\", /* d */ ]}}}";
    let result = edit_claude(raw, Path::new("/p"), "docs", true).unwrap();
    assert_eq!(
        json_value(&result).unwrap()["projects"]["/p"]["disabledMcpServers"],
        serde_json::json!(["keep"])
    );
    for comment in ["/* a */", "// b", "/* c */", "/* d */"] {
        assert!(result.contains(comment));
    }
    for list in ["[1]", "{}"] {
        let raw = format!("{{\"projects\":{{\"/p\":{{\"disabledMcpServers\":{list}}}}}}}");
        assert!(edit_claude(&raw, Path::new("/p"), "docs", true).is_err());
    }
    let only = "{\"projects\":{\"/p\":{\"disabledMcpServers\":[\"docs\", /* saved */ ]}}}";
    let result = edit_claude(only, Path::new("/p"), "docs", true).unwrap();
    assert!(result.contains("/* saved */"));
    assert_eq!(
        json_value(&result).unwrap()["projects"]["/p"]["disabledMcpServers"],
        serde_json::json!([])
    );
}

#[test]
fn creates_missing_project_preferences_without_reformatting_config() {
    let raw = "{\n // keep\n \"theme\":\"dark\",\n}\n";
    let result = edit_claude(raw, Path::new("/p"), "docs", false).unwrap();
    assert!(result.contains("// keep"));
    assert_eq!(
        json_value(&result).unwrap()["projects"]["/p"]["disabledMcpServers"],
        serde_json::json!(["docs"])
    );
    assert_eq!(
        edit_claude("{}", Path::new("/p"), "docs", true).unwrap(),
        "{}"
    );
    let raw = r#"{"mcp":{"do\u0063s":{"enabled":false,"command":["node"]}}}"#;
    assert_eq!(
        edit_opencode(raw, "docs", true).unwrap(),
        raw.replace("false", "true")
    );
}

#[test]
fn project_files_are_read_only_and_the_user_file_switches() {
    let fixture = Fixture::new();
    let user = fixture.home().join(".config/opencode/opencode.json");
    let project = fixture.project().join("opencode.json");
    let raw = r#"{"mcp":{"docs":{"type":"local","command":["node"]}}}"#;
    fixture.write(&user, raw);
    fixture.write(&project, raw);
    let error = fixture
        .toggle("opencode", "project", &project, "docs", false)
        .unwrap_err();
    assert!(error.contains("read-only"));
    assert_eq!(std::fs::read_to_string(&project).unwrap(), raw);
    let user_path = fixture
        .rows()
        .into_iter()
        .find(|row| row.provider == "opencode" && row.scope == "user")
        .unwrap()
        .config_path;
    fixture
        .toggle("opencode", "user", Path::new(&user_path), "docs", false)
        .unwrap();
    assert_eq!(std::fs::read_to_string(&project).unwrap(), raw);
    let rows = fixture.rows();
    assert!(
        !rows
            .iter()
            .find(|row| row.provider == "opencode" && row.scope == "user")
            .unwrap()
            .enabled
    );
}
#[test]
fn codex_switch_edits_the_main_file_and_reaches_every_account() {
    let fixture = Fixture::new();
    let path = fixture.home().join(".codex").join("config.toml");
    fixture.write(&path, "model = 'x'\n[mcp_servers.docs]\ncommand='node'\n");
    let with_file = fixture.0.join("accounts/a/config.toml");
    fixture.write(
        &with_file,
        "model = 'y'\n[mcp_servers.other]\ncommand='else'\n",
    );
    let without_file = fixture.0.join("accounts/b/config.toml");
    std::fs::create_dir_all(without_file.parent().unwrap()).unwrap();
    let accounts = crate::mcp::Accounts {
        claude: Vec::new(),
        codex: vec![with_file.clone(), without_file.clone()],
    };
    let rows = |accounts: &crate::mcp::Accounts| {
        discover(
            &fixture.home(),
            &fixture.project(),
            None,
            &fixture.home().join("desktop.json"),
            None,
            accounts,
        )
    };
    let docs = rows(&accounts)
        .into_iter()
        .find(|row| row.provider == "codex" && row.name == "docs")
        .unwrap();
    assert!(docs.accounts_differ);
    set_enabled(
        &fixture.home(),
        &fixture.project(),
        None,
        None,
        &accounts,
        "codex",
        "user",
        &path.to_string_lossy(),
        "docs",
        false,
    )
    .unwrap();
    for file in [&path, &with_file, &without_file] {
        let value: toml::Value = toml::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
        assert_eq!(
            value["mcp_servers"]["docs"]["enabled"].as_bool(),
            Some(false)
        );
        assert_eq!(
            value["mcp_servers"]["docs"]["command"].as_str(),
            Some("node")
        );
    }
    let account = std::fs::read_to_string(&with_file).unwrap();
    assert!(account.starts_with("model = 'y'\n[mcp_servers.other]\ncommand='else'\n"));
    let found = rows(&accounts);
    let docs: Vec<_> = found.iter().filter(|row| row.name == "docs").collect();
    // The account copies fold into the main row, and now match it.
    assert_eq!(docs.len(), 1);
    assert!(!docs[0].enabled);
    assert!(!docs[0].accounts_differ);
    // A server only an account has stays its own row.
    assert!(found
        .iter()
        .any(|row| row.name == "other" && Path::new(&row.config_path) == with_file));
}
#[test]
fn codex_switching_on_also_undoes_a_file_that_turned_it_off() {
    let fixture = Fixture::new();
    let path = fixture.home().join(".codex").join("config.toml");
    fixture.write(
        &path,
        "[mcp_servers.docs]\ncommand='node'\nenabled = false\n",
    );
    fixture
        .toggle("codex", "user", &path, "docs", true)
        .unwrap();
    assert!(std::fs::read_to_string(&path)
        .unwrap()
        .contains("enabled = true"));
}

#[test]
fn forged_paths_scopes_and_stale_rows_cannot_write_config() {
    let fixture = Fixture::new();
    let path = fixture.home().join(".codex/config.toml");
    let raw = "[mcp_servers.docs]\ncommand='node'\n";
    fixture.write(&path, raw);
    let arbitrary = fixture.0.join("arbitrary.toml");
    fixture.write(&arbitrary, raw);
    assert!(fixture
        .toggle("codex", "user", &arbitrary, "docs", false)
        .is_err());
    assert!(fixture
        .toggle("codex", "project", &path, "docs", false)
        .is_err());
    assert!(fixture
        .toggle("codex", "user", &path, "missing", false)
        .is_err());
    assert!(fixture
        .toggle("claude_desktop", "user", &path, "docs", false)
        .is_err());
    assert_eq!(std::fs::read_to_string(path).unwrap(), raw);
    assert_eq!(std::fs::read_to_string(arbitrary).unwrap(), raw);
}

#[test]
fn claude_user_switch_is_global_and_project_rows_are_read_only() {
    let fixture = Fixture::new();
    let user = fixture.home().join(".claude.json");
    let project = fixture.project().join(".mcp.json");
    let key = fixture.project().to_string_lossy().into_owned();
    let root = serde_json::json!({"mcpServers":{"docs":{"command":"node"}},"projects":{key.as_str():{"mcpServers":{"docs":{"command":"local"}},"disabledMcpServers":["other","docs"]},"/elsewhere":{"disabledMcpServers":["docs"]}}});
    fixture.write(&user, &root.to_string());
    fixture.write(&project, r#"{"mcpServers":{"docs":{"command":"project"}}}"#);
    assert!(fixture
        .toggle("claude", "project", &project, "docs", false)
        .unwrap_err()
        .contains("read-only"));
    fixture
        .toggle("claude", "user", &user, "docs", false)
        .unwrap();
    let settings = fixture.home().join(".claude/settings.json");
    assert_eq!(
        read_json(&settings).unwrap()["deniedMcpServers"],
        serde_json::json!([{"serverName":"docs"}])
    );
    let user_row = |rows: &[super::super::McpConnection]| {
        rows.iter()
            .find(|row| row.provider == "claude" && row.scope == "user")
            .unwrap()
            .enabled
    };
    assert!(!user_row(&fixture.rows()));
    fixture
        .toggle("claude", "user", &user, "docs", true)
        .unwrap();
    assert!(user_row(&fixture.rows()));
    assert_eq!(
        read_json(&settings).unwrap()["deniedMcpServers"],
        serde_json::json!([])
    );
    // Switching on clears old per-project off choices for that name only.
    let config = read_json(&user).unwrap();
    assert_eq!(
        config["projects"][key.as_str()]["disabledMcpServers"],
        serde_json::json!(["other"])
    );
    assert_eq!(
        config["projects"]["/elsewhere"]["disabledMcpServers"],
        serde_json::json!([])
    );
}
#[test]
fn deny_list_edits_keep_other_entries_and_comments() {
    let raw = "{\n  // keep\n  \"deniedMcpServers\": [{\"serverCommand\": [\"x\"]}, {\"serverName\": \"docs\"}, {\"serverName\": \"docs\"}],\n  \"theme\": 1\n}\n";
    let result = set_claude_denied(raw, "docs", false).unwrap();
    assert!(result.contains("// keep"));
    assert_eq!(
        json_value(&result).unwrap()["deniedMcpServers"],
        serde_json::json!([{"serverCommand":["x"]}])
    );
    let added = set_claude_denied(&result, "web", true).unwrap();
    assert_eq!(
        json_value(&added).unwrap()["deniedMcpServers"],
        serde_json::json!([{"serverCommand":["x"]},{"serverName":"web"}])
    );
    assert_eq!(set_claude_denied(&added, "web", true).unwrap(), added);
    let fresh = set_claude_denied("{}", "web", true).unwrap();
    assert_eq!(
        json_value(&fresh).unwrap(),
        serde_json::json!({"deniedMcpServers":[{"serverName":"web"}]})
    );
    assert_eq!(set_claude_denied("{}", "web", false).unwrap(), "{}");
}

#[test]
fn removing_a_property_keeps_the_rest_of_the_text() {
    let raw = "{\n  \"mcpServers\": {\n    \"a\": {\"command\": \"x\"},\n    // about b\n    \"b\": {\"command\": \"y\"},\n    \"c\": {}\n  },\n  \"keep\": true\n}\n";
    let first = remove_json_property(raw, &["mcpServers"], "a").unwrap();
    assert_eq!(
        first,
        "{\n  \"mcpServers\": {\n    // about b\n    \"b\": {\"command\": \"y\"},\n    \"c\": {}\n  },\n  \"keep\": true\n}\n"
    );
    let last = remove_json_property(raw, &["mcpServers"], "c").unwrap();
    assert_eq!(
        json_value(&last).unwrap()["mcpServers"],
        serde_json::json!({"a":{"command":"x"},"b":{"command":"y"}})
    );
    let only = remove_json_property(r#"{"mcp":{"a":{},}}"#, &["mcp"], "a").unwrap();
    assert_eq!(only, r#"{"mcp":{}}"#);
    assert_eq!(remove_json_property(raw, &["missing"], "a").unwrap(), raw);
    assert_eq!(
        remove_json_property(raw, &["mcpServers"], "z").unwrap(),
        raw
    );
}
#[test]
fn concurrent_external_writer_is_not_overwritten() {
    let fixture = Fixture::new();
    let path = fixture.0.join("config.json");
    fixture.write(&path, "{}");
    let result = update_file(&path, |_| {
        std::fs::write(&path, "{\"external\":true}").unwrap();
        Ok("{\"ours\":true}".to_owned())
    });
    assert!(result.unwrap_err().contains("changed while saving"));
    assert_eq!(
        std::fs::read_to_string(path).unwrap(),
        "{\"external\":true}"
    );
    assert!(!std::fs::read_dir(&fixture.0).unwrap().any(|entry| entry
        .unwrap()
        .path()
        .extension()
        .is_some_and(|extension| extension == "tmp")));
}

#[cfg(unix)]
#[test]
fn preserves_symlinks_and_restrictive_config_permissions() {
    use std::os::unix::fs::{symlink, PermissionsExt};
    let fixture = Fixture::new();
    let real = fixture.0.join("real.toml");
    fixture.write(
        &real,
        "[mcp_servers.docs]\ncommand='node'\nenabled = false\n",
    );
    std::fs::set_permissions(&real, std::fs::Permissions::from_mode(0o600)).unwrap();
    let link = fixture.home().join(".codex/config.toml");
    std::fs::create_dir_all(link.parent().unwrap()).unwrap();
    symlink(&real, &link).unwrap();
    fixture
        .toggle("codex", "user", &link, "docs", true)
        .unwrap();
    assert!(link.is_symlink());
    assert!(std::fs::read_to_string(&real)
        .unwrap()
        .contains("enabled = true"));
    assert_eq!(
        std::fs::metadata(real).unwrap().permissions().mode() & 0o777,
        0o600
    );
}

#[test]
fn readonly_configuration_is_reported_without_replacing_it() {
    let fixture = Fixture::new();
    let path = fixture.home().join(".codex").join("config.toml");
    let raw = "[mcp_servers.docs]\ncommand='node'\nenabled = false\n";
    fixture.write(&path, raw);
    let original = std::fs::metadata(&path).unwrap().permissions();
    let mut readonly = original.clone();
    readonly.set_readonly(true);
    std::fs::set_permissions(&path, readonly).unwrap();
    let result = fixture.toggle("codex", "user", &path, "docs", true);
    let error = result.unwrap_err();
    assert!(error.contains("read-only"), "Unexpected error: {error}");
    assert_eq!(std::fs::read_to_string(&path).unwrap(), raw);
    // Restore this test fixture's permissions before its RAII cleanup.
    std::fs::set_permissions(path, original).unwrap();
}

#[test]
fn antigravity_cli_discovery_and_toggle_preserve_scope_transport_and_config() {
    let f = Fixture::new();
    let user = f.home().join(".gemini/config/mcp_config.json");
    let project = f.project().join(".agents/mcp_config.json");
    let raw = "{\r\n // keep\r\n \"mcpServers\": {\"docs\": {\"serverUrl\": \"https://example.test/mcp\", \"headers\": {\"Auth\": \"keep\"}, \"disabled\": false,}, \"other\": {\"command\": \"node\"}},\r\n}\r\n";
    f.write(&user, raw);
    let project_raw = r#"{"mcpServers":{"docs":{"command":"node","disabled":true}}}"#;
    f.write(&project, project_raw);
    let rows = f.rows();
    let cli: Vec<_> = rows
        .iter()
        .filter(|row| row.provider == "antigravity-cli")
        .collect();
    assert_eq!(cli.len(), 3);
    let local = cli
        .iter()
        .find(|row| row.name == "docs" && row.scope == "user")
        .unwrap();
    assert_eq!(local.transport, "http");
    assert!(local.enabled);
    assert!(
        !cli.iter()
            .find(|row| row.scope == "project")
            .unwrap()
            .enabled
    );
    f.toggle("antigravity-cli", "user", &user, "docs", false)
        .unwrap();
    assert_eq!(
        std::fs::read_to_string(&user).unwrap(),
        raw.replace("false", "true")
    );
    assert!(f
        .toggle("antigravity-cli", "project", &project, "docs", true)
        .unwrap_err()
        .contains("read-only"));
    assert_eq!(std::fs::read_to_string(&project).unwrap(), project_raw);
    f.toggle("antigravity-cli", "user", &user, "docs", true)
        .unwrap();
    assert_eq!(std::fs::read_to_string(&user).unwrap(), raw);
}

#[test]
fn antigravity_cli_rejects_invalid_flags_and_undiscovered_paths() {
    let f = Fixture::new();
    let path = f.home().join(".gemini/config/mcp_config.json");
    let raw = r#"{"mcpServers":{"docs":{"command":"node","disabled":"false"}}}"#;
    f.write(&path, raw);
    assert!(f
        .toggle("antigravity-cli", "user", &path, "docs", false)
        .unwrap_err()
        .contains("boolean"));
    assert_eq!(std::fs::read_to_string(&path).unwrap(), raw);
    let unrelated = f.0.join("outside.json");
    f.write(&unrelated, r#"{"mcpServers":{"docs":{"command":"node"}}}"#);
    assert!(f
        .toggle("antigravity-cli", "user", &unrelated, "docs", false)
        .is_err());
}

#[test]
fn claude_account_configs_are_listed_and_toggled_in_their_own_file() {
    // Fork (L-272): MonoCode Claude accounts keep MCP servers in their own config.
    let fixture = Fixture::new();
    let accounts = fixture.0.join("app/provider-accounts/claude");
    let account = accounts.join("account-a/.claude.json");
    fixture.write(
        &fixture.home().join(".claude.json"),
        r#"{"mcpServers":{"aside":{"command":"home"}}}"#,
    );
    fixture.write(
        &account,
        r#"{"mcpServers":{"aside":{"command":"a"},"aside-cu":{"command":"a"}}}"#,
    );
    std::fs::create_dir_all(accounts.join("empty-account")).unwrap();
    let configs = super::super::claude_account_configs_in(&accounts);
    assert_eq!(configs, vec![account.clone()]);
    let rows = |configs: &[PathBuf]| {
        discover(
            &fixture.home(),
            &fixture.project(),
            None,
            &fixture.home().join("desktop.json"),
            None,
            &crate::mcp::Accounts {
                claude: configs.to_vec(),
                codex: Vec::new(),
            },
        )
    };
    let found = rows(&configs);
    // The account's copy of "aside" folds into the main row, which warns that
    // the copies differ.
    assert!(
        found
            .iter()
            .find(|row| row.name == "aside")
            .unwrap()
            .accounts_differ
    );
    let account_rows: Vec<_> = found
        .iter()
        .filter(|row| Path::new(&row.config_path) == account)
        .collect();
    assert_eq!(account_rows.len(), 1);
    assert!(account_rows
        .iter()
        .all(|row| row.provider == "claude" && row.scope == "user"));
    // Fork (L-517): an account's own server switches in that account's settings.
    let accounts = crate::mcp::Accounts {
        claude: configs.clone(),
        codex: Vec::new(),
    };
    for (name, on) in [("aside-cu", true), ("aside-cu", false)] {
        set_enabled(
            &fixture.home(),
            &fixture.project(),
            None,
            None,
            &accounts,
            "claude",
            "user",
            &configs[0].to_string_lossy(),
            name,
            on,
        )
        .unwrap();
    }
    assert_eq!(
        read_json(&account.with_file_name("settings.json")).unwrap()["deniedMcpServers"],
        serde_json::json!([{"serverName":"aside-cu"}])
    );
    assert!(!fixture.home().join(".claude/settings.json").exists());
    assert!(read_json(&account).unwrap().get("projects").is_none());
    let found = rows(&configs);
    let enabled = |path: &Path, name: &str| {
        found
            .iter()
            .find(|row| row.name == name && Path::new(&row.config_path) == path)
            .unwrap()
            .enabled
    };
    assert!(!enabled(&account, "aside-cu"));
    assert!(enabled(&fixture.home().join(".claude.json"), "aside"));
}
