use super::*;
use serde_json::json;

fn scratch() -> PathBuf {
    let dir = std::env::temp_dir().join(format!("monocode-lib-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn write(path: &Path, text: &str) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, text).unwrap();
}

#[test]
fn json_and_toml_entries_become_the_same_neutral_server() {
    let root = scratch();
    let toml_path = root.join("config.toml");
    write(
        &toml_path,
        "[mcp_servers.docs]\ncommand = \"node\"\nargs = [\"a.js\", \"--x\"]\n[mcp_servers.docs.env]\nKEY = \"v\"\n",
    );
    let json_path = root.join("claude.json");
    write(
        &json_path,
        r#"{"mcpServers":{"docs":{"type":"stdio","command":"node","args":["a.js","--x"],"env":{"KEY":"v"}}}}"#,
    );
    let from_toml = to_neutral(&source_entry("codex", &toml_path, "docs", None).unwrap()).unwrap();
    let from_json = to_neutral(&source_entry("claude", &json_path, "docs", None).unwrap()).unwrap();
    assert_eq!(from_toml, from_json);
    assert_eq!(from_json["command"], "node");
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn opencode_command_arrays_and_antigravity_urls_are_normalised() {
    let neutral =
        to_neutral(&json!({"type":"local","command":["npx","-y","pkg"],"environment":{"A":"b"}}))
            .unwrap();
    assert_eq!(
        neutral,
        json!({"command":"npx","args":["-y","pkg"],"env":{"A":"b"}})
    );
    let remote = to_neutral(&json!({"serverUrl":"https://x.dev/mcp","disabled":false})).unwrap();
    assert_eq!(remote, json!({"type":"http","url":"https://x.dev/mcp"}));
}

#[test]
fn targets_get_the_shape_their_writer_accepts() {
    let local = json!({"command":"node","args":["a"]});
    assert_eq!(to_target("claude", &local).unwrap()["type"], "stdio");
    assert!(to_target("opencode", &local).unwrap().get("type").is_none());
    let remote = json!({"type":"http","url":"https://x.dev/mcp","bearerTokenEnvVar":"TOK"});
    let codex = to_target("codex", &remote).unwrap();
    assert_eq!(
        codex,
        json!({"url":"https://x.dev/mcp","bearerTokenEnvVar":"TOK"})
    );
    assert!(to_target("claude", &remote)
        .unwrap()
        .get("bearerTokenEnvVar")
        .is_none());
    let headers = json!({"type":"http","url":"https://x.dev/mcp","headers":{"A":"b"}});
    assert!(to_target("codex", &headers).is_err());
    assert!(to_target("codex", &json!({"type":"sse","url":"https://x.dev/s"})).is_err());
}

#[test]
fn copy_refuses_a_name_the_target_already_has() {
    let home = scratch();
    let project = home.join("proj");
    std::fs::create_dir_all(&project).unwrap();
    let claude = home.join(".claude.json");
    write(
        &claude,
        r#"{"mcpServers":{"docs":{"type":"stdio","command":"node"}}}"#,
    );
    write(
        &home.join(".gemini/config/mcp_config.json"),
        r#"{"mcpServers":{"docs":{"command":"node"}}}"#,
    );
    let error = copy_server(
        &home,
        &project,
        &project.to_string_lossy(),
        &[],
        "claude",
        &claude.to_string_lossy(),
        "docs",
        "antigravity-cli",
        None,
    )
    .unwrap_err();
    assert_eq!(error, "A server named docs already exists in Antigravity");
    let _ = std::fs::remove_dir_all(&home);
}

#[test]
fn copy_to_antigravity_writes_only_the_user_file() {
    let home = scratch();
    let project = home.join("proj");
    std::fs::create_dir_all(&project).unwrap();
    let claude = home.join(".claude.json");
    write(
        &claude,
        r#"{"mcpServers":{"docs":{"type":"http","url":"https://x.dev/mcp"}}}"#,
    );
    copy_server(
        &home,
        &project,
        &project.to_string_lossy(),
        &[],
        "claude",
        &claude.to_string_lossy(),
        "docs",
        "antigravity-cli",
        None,
    )
    .unwrap();
    let written: Value = serde_json::from_str(
        &std::fs::read_to_string(home.join(".gemini/config/mcp_config.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(
        written["mcpServers"]["docs"]["serverUrl"],
        "https://x.dev/mcp"
    );
    assert!(!project.join(".agents").exists());
    let _ = std::fs::remove_dir_all(&home);
}

#[test]
fn copy_refuses_the_same_provider_and_unknown_targets() {
    let home = scratch();
    let project = home.join("proj");
    std::fs::create_dir_all(&project).unwrap();
    let args = |to: &str| {
        copy_server(&home, &project, "", &[], "claude", "x", "docs", to, None).unwrap_err()
    };
    assert!(args("claude").contains("already in this provider"));
    assert!(args("cursor").contains("Copy supports"));
    let _ = std::fs::remove_dir_all(&home);
}

#[test]
fn project_switch_is_per_project_for_claude_and_codex_only() {
    let home = scratch();
    let a = Path::new("/work/A");
    let b = Path::new("/work/B");
    set_project_enabled(&home, a, "claude", "docs", true).unwrap();
    set_project_enabled(&home, a, "codex", "notion", false).unwrap();
    assert_eq!(on_demand::on_list(&home, a), ["docs"]);
    assert_eq!(on_demand::off_list(&home, a, "codex"), ["notion"]);
    assert!(on_demand::off_list(&home, b, "codex").is_empty());
    assert!(set_project_enabled(&home, a, "opencode", "x", true).is_err());
    let _ = std::fs::remove_dir_all(&home);
}

#[test]
fn config_view_masks_secrets_and_reveal_shows_them() {
    let root = scratch();
    let path = root.join("claude.json");
    write(
        &path,
        r#"{"mcpServers":{"docs":{"command":"node","args":["a.js","--api-key=abc","--token","def"],"env":{"PLAIN":"v","API_KEY":"s3cret"},"url":"https://x.dev/m?token=zzz&q=1","headers":{"Authorization":"Bearer abc"}}}}"#,
    );
    let masked = config_text("claude", &path, "docs", false).unwrap();
    for leaked in ["s3cret", "abc", "def", "zzz", "Bearer"] {
        assert!(!masked.contains(leaked), "{leaked} leaked: {masked}");
    }
    assert!(masked.contains("••••••"));
    assert!(masked.contains("a.js"));
    let revealed = config_text("claude", &path, "docs", true).unwrap();
    assert!(revealed.contains("s3cret") && revealed.contains("Bearer abc"));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn codex_config_view_is_toml_with_masked_env() {
    let root = scratch();
    let path = root.join("config.toml");
    write(
        &path,
        "[mcp_servers.docs]\ncommand = \"node\"\n[mcp_servers.docs.env]\nAPI_KEY = \"s3cret\"\n",
    );
    let text = config_text("codex", &path, "docs", false).unwrap();
    assert!(text.contains("command = \"node\""));
    assert!(!text.contains("s3cret"));
    let _ = std::fs::remove_dir_all(&root);
}

const FAKE_SERVER: &str = r#"
const rl = require('readline').createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const m = JSON.parse(line);
  if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: '2024-11-05', capabilities: {} } });
  if (m.method === 'tools/list') {
    if (!m.params.cursor) send({ id: m.id, result: { tools: [{ name: 'one', description: 'First' }], nextCursor: 'p2' } });
    else send({ id: m.id, result: { tools: [{ name: 'two', description: 'Second' }] } });
  }
});
function send(o) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n'); }
"#;

fn node_available() -> bool {
    Command::new("node").arg("--version").output().is_ok()
}

#[test]
fn probe_lists_every_page_of_tools_and_caches_by_config_hash() {
    if !node_available() {
        return;
    }
    let home = scratch();
    let project = home.join("proj");
    std::fs::create_dir_all(&project).unwrap();
    let script = home.join("server.js");
    write(&script, FAKE_SERVER);
    let config = home.join(".claude.json");
    write(
        &config,
        &json!({"mcpServers":{"fake":{"type":"stdio","command":"node","args":[script.to_string_lossy()]}}}).to_string(),
    );
    let probe = probe_entry(&home, &project, "claude", &config.to_string_lossy(), "fake").unwrap();
    assert_eq!(
        probe
            .tools
            .iter()
            .map(|tool| tool.name.as_str())
            .collect::<Vec<_>>(),
        ["one", "two"]
    );
    assert!(probe.tools_chars > 20);
    let cached = read_probe_cache(&home);
    assert_eq!(cached.len(), 1);
    let _ = std::fs::remove_dir_all(&home);
}

#[test]
fn probe_reports_a_server_that_cannot_start() {
    let home = scratch();
    let project = home.join("proj");
    std::fs::create_dir_all(&project).unwrap();
    let config = home.join(".claude.json");
    write(
        &config,
        r#"{"mcpServers":{"gone":{"type":"stdio","command":"definitely-not-a-real-binary-xyz"}}}"#,
    );
    let error =
        probe_entry(&home, &project, "claude", &config.to_string_lossy(), "gone").unwrap_err();
    assert!(error.contains("not found"), "{error}");
    let _ = std::fs::remove_dir_all(&home);
}

#[test]
fn probe_stops_when_cancelled_and_a_silent_server_times_out() {
    if !node_available() {
        return;
    }
    let project = scratch();
    let neutral = json!({"command":"node","args":["-e","setInterval(()=>{},1000)"]});
    let cancel = AtomicBool::new(true);
    let error = stdio_probe(&neutral, &project, &cancel).unwrap_err();
    assert_eq!(error, "Cancelled");
    let (_tx, rx) = channel::<Value>();
    let error = await_response(
        &rx,
        1,
        Instant::now() + Duration::from_millis(250),
        &AtomicBool::new(false),
    )
    .unwrap_err();
    assert!(error.starts_with("Timed out"));
    let _ = std::fs::remove_dir_all(&project);
}

#[test]
fn http_bodies_may_be_json_or_an_event_stream() {
    let json_body = r#"{"jsonrpc":"2.0","id":2,"result":{"tools":[]}}"#;
    assert_eq!(parse_http_body(json_body, 2).unwrap()["id"], 2);
    let stream = "event: message\ndata: {\"jsonrpc\":\"2.0\",\"id\":3,\"result\":{}}\n\n";
    assert_eq!(parse_http_body(stream, 3).unwrap()["id"], 3);
    assert!(parse_http_body(stream, 9).is_none());
}

#[test]
fn presets_are_validated_before_they_are_saved() {
    assert!(validate_presets(&json!({"presets":[{"name":"Web","servers":["a","b"]}]})).is_ok());
    assert!(validate_presets(&json!({"presets":[{"name":"","servers":[]}]})).is_err());
    assert!(validate_presets(
        &json!({"presets":[{"name":"A","servers":[]},{"name":"A","servers":[]}]})
    )
    .is_err());
    assert!(validate_presets(&json!({"presets":[{"name":"A","servers":[1]}]})).is_err());
    assert!(validate_presets(&json!([])).is_err());
}

#[test]
fn config_and_probe_accept_only_entries_discovery_found() {
    let home = scratch();
    let project = home.join("proj");
    std::fs::create_dir_all(&project).unwrap();
    let claude = home.join(".claude.json");
    write(
        &claude,
        r#"{"mcpServers":{"docs":{"type":"stdio","command":"node"}}}"#,
    );
    let other = home.join("elsewhere.json");
    write(
        &other,
        r#"{"mcpServers":{"docs":{"type":"stdio","command":"evil"}}}"#,
    );
    let rows = discover_rows(&home, &project, &[]);
    let known = claude.to_string_lossy();
    assert!(ensure_known_entry(&rows, "claude", &known, "docs").is_ok());
    assert!(ensure_known_entry(&rows, "claude", &other.to_string_lossy(), "docs").is_err());
    assert!(ensure_known_entry(&rows, "claude", &known, "missing").is_err());
    assert!(ensure_known_entry(&rows, "codex", &known, "docs").is_err());
    let _ = std::fs::remove_dir_all(&home);
}
