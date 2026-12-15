use super::*;

struct Scratch(PathBuf);
impl Scratch {
    fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("monocode-mcp-global-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(path.join("home/.claude")).unwrap();
        std::fs::create_dir_all(path.join("project/.git")).unwrap();
        Self(path)
    }
    fn home(&self) -> PathBuf {
        self.0.join("home")
    }
    fn write(&self, path: &Path, raw: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, raw).unwrap();
    }
    fn json(&self, path: &Path) -> Value {
        read_json(path).unwrap()
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn claude_main_switch_copies_to_accounts_and_denies_everywhere() {
    let s = Scratch::new();
    let main = s.home().join(".claude.json");
    s.write(
        &main,
        r#"{"mcpServers":{"figma":{"command":"npx","args":["figma"]}}}"#,
    );
    let with_copy = s.0.join("accounts/a/.claude.json");
    s.write(
        &with_copy,
        r#"{"mcpServers":{"figma":{"command":"other"}}}"#,
    );
    let without = s.0.join("accounts/b/.claude.json");
    s.write(&without, r#"{"oauthAccount":{"keep":true}}"#);
    let accounts = vec![with_copy.clone(), without.clone()];
    set_claude_user(&s.home(), &accounts, &main, "figma", false).unwrap();
    for settings in [
        s.home().join(".claude/settings.json"),
        s.0.join("accounts/a/settings.json"),
        s.0.join("accounts/b/settings.json"),
    ] {
        assert_eq!(
            s.json(&settings)["deniedMcpServers"],
            serde_json::json!([{"serverName":"figma"}])
        );
    }
    // A missing copy is added; a different copy is kept until Match accounts.
    assert_eq!(
        s.json(&without)["mcpServers"]["figma"],
        serde_json::json!({"command":"npx","args":["figma"]})
    );
    assert_eq!(s.json(&without)["oauthAccount"]["keep"], true);
    assert_eq!(
        s.json(&with_copy)["mcpServers"]["figma"]["command"],
        "other"
    );
    let all = Accounts {
        claude: accounts.clone(),
        codex: Vec::new(),
    };
    assert!(accounts_differ(&s.home(), &all, "claude", &main, "figma"));
    sync_accounts(&s.home(), Path::new("unused"), &all, "claude", "figma").unwrap();
    assert_eq!(s.json(&with_copy)["mcpServers"]["figma"]["command"], "npx");
    assert!(!accounts_differ(&s.home(), &all, "claude", &main, "figma"));
    set_claude_user(&s.home(), &accounts, &main, "figma", true).unwrap();
    assert_eq!(
        s.json(&s.0.join("accounts/b/settings.json"))["deniedMcpServers"],
        serde_json::json!([])
    );
}

#[test]
fn an_account_switch_stays_in_that_account() {
    let s = Scratch::new();
    let main = s.home().join(".claude.json");
    s.write(&main, r#"{"mcpServers":{}}"#);
    let account = s.0.join("accounts/a/.claude.json");
    s.write(&account, r#"{"mcpServers":{"own":{"command":"x"}}}"#);
    set_claude_user(
        &s.home(),
        std::slice::from_ref(&account),
        &account,
        "own",
        false,
    )
    .unwrap();
    assert!(!s.home().join(".claude/settings.json").exists());
    assert_eq!(
        s.json(&s.0.join("accounts/a/settings.json"))["deniedMcpServers"],
        serde_json::json!([{"serverName":"own"}])
    );
}

#[test]
fn codex_tables_are_replaced_and_removed_in_place() {
    let raw = "model = 'x'\r\n[mcp_servers.docs]\r\ncommand = 'old'\r\n[mcp_servers.docs.env]\r\nA = '1'\r\n[mcp_servers.keep]\r\ncommand = 'k'\r\n";
    let entry: toml::Value =
        toml::from_str("command = 'new'\nenabled = false\n[env]\nB = '2'\n").unwrap();
    let result = put_codex_table(raw, "docs", &entry).unwrap();
    assert!(!result.replace("\r\n", "").contains('\n'));
    let value: toml::Value = toml::from_str(&result).unwrap();
    assert_eq!(
        value["mcp_servers"]["docs"]["command"].as_str(),
        Some("new")
    );
    assert_eq!(value["mcp_servers"]["docs"]["env"]["B"].as_str(), Some("2"));
    assert!(value["mcp_servers"]["docs"]["env"].get("A").is_none());
    assert_eq!(value["mcp_servers"]["keep"]["command"].as_str(), Some("k"));
    assert!(result.starts_with("model = 'x'\r\n"));
    let fresh = put_codex_table("", "docs", &entry).unwrap();
    assert_eq!(
        toml::from_str::<toml::Value>(&fresh).unwrap()["mcp_servers"]["docs"]["enabled"].as_bool(),
        Some(false)
    );
    let removed = remove_codex_table(raw, "docs").unwrap();
    let value: toml::Value = toml::from_str(&removed).unwrap();
    assert!(value["mcp_servers"].get("docs").is_none());
    assert_eq!(value["mcp_servers"]["keep"]["command"].as_str(), Some("k"));
    assert_eq!(remove_codex_table(raw, "missing").unwrap(), raw);
}

#[test]
fn removing_from_claude_main_reaches_accounts_and_clears_deny_entries() {
    let s = Scratch::new();
    let main = s.home().join(".claude.json");
    s.write(
        &main,
        r#"{"mcpServers":{"figma":{"command":"x"},"keep":{"command":"y"}}}"#,
    );
    let account = s.0.join("accounts/a/.claude.json");
    s.write(&account, r#"{"mcpServers":{"figma":{"command":"x"}}}"#);
    s.write(
        &s.home().join(".claude/settings.json"),
        r#"{"deniedMcpServers":[{"serverName":"figma"}]}"#,
    );
    let accounts = Accounts {
        claude: vec![account.clone()],
        codex: Vec::new(),
    };
    let row = McpConnection {
        provider: "claude".into(),
        name: "figma".into(),
        scope: "user".into(),
        config_path: main.to_string_lossy().into_owned(),
        transport: "stdio".into(),
        enabled: false,
        accounts_differ: false,
    };
    remove(
        &s.home(),
        &s.0.join("project"),
        Path::new("none"),
        &accounts,
        &row,
    )
    .unwrap();
    assert_eq!(
        s.json(&main)["mcpServers"],
        serde_json::json!({"keep":{"command":"y"}})
    );
    assert_eq!(s.json(&account)["mcpServers"], serde_json::json!({}));
    assert_eq!(
        s.json(&s.home().join(".claude/settings.json"))["deniedMcpServers"],
        serde_json::json!([])
    );
    let project_row = McpConnection {
        scope: "project".into(),
        ..row
    };
    assert_eq!(
        remove(
            &s.home(),
            &s.0.join("project"),
            Path::new("none"),
            &accounts,
            &project_row
        )
        .unwrap_err(),
        READ_ONLY
    );
}

#[test]
fn migration_denies_what_no_project_switched_on_once() {
    let s = Scratch::new();
    let main = s.home().join(".claude.json");
    s.write(
        &main,
        r#"{"mcpServers":{"aside-cu":{"command":"a"},"figma":{"command":"f"},"notion":{"command":"n"}}}"#,
    );
    s.write(
        &s.home().join(".monocode/mcp-on-demand.json"),
        r#"{"projects":{"e:/one":["aside-cu"],"e:/two":{"claude":["notion"],"codex":["x"]}}}"#,
    );
    migrate_once(&s.home(), std::slice::from_ref(&main)).unwrap();
    let settings = s.home().join(".claude/settings.json");
    assert_eq!(
        s.json(&settings)["deniedMcpServers"],
        serde_json::json!([{"serverName":"figma"}])
    );
    assert!(s.home().join(".monocode/mcp-global.json").exists());
    // A second run changes nothing, even after the user switches figma on.
    std::fs::write(&settings, "{}").unwrap();
    migrate_once(&s.home(), &[main]).unwrap();
    assert_eq!(std::fs::read_to_string(&settings).unwrap(), "{}");
}

#[test]
fn migration_without_old_lists_only_writes_the_marker() {
    let s = Scratch::new();
    let main = s.home().join(".claude.json");
    s.write(&main, r#"{"mcpServers":{"figma":{"command":"f"}}}"#);
    migrate_once(&s.home(), &[main]).unwrap();
    assert!(!s.home().join(".claude/settings.json").exists());
    assert!(s.home().join(".monocode/mcp-global.json").exists());
}
