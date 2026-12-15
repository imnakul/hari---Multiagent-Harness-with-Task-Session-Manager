# Progress — MCP servers: global per provider, chat centring experiment, Hari sheet glass (L-517, L-518, L-519)

- Tier: Large (provider work, storage change) · Branch: `nakul/windows-support-upstream-0.16.0` · Base commit: `bdf66df9` · Written 2026-12-15 08:30 IST
- Built in the same session that wrote it (the user asked for spec first, then build).
- Skills: frontend-ui, desktop-app, mobile-app, testing.

## Idea

1. **MCP (L-517).** Settings → MCP switches servers per project today, through MonoCode's own list
   (`~/.monocode/mcp-on-demand.json`). The user never works per project and keeps missing which
   project had what. Rebuild it as global, per provider: each app's own global config file is the
   only truth, MonoCode just edits it, every account of an app gets the same servers, and a new
   page shows a server list on the left and one row per app on the right (Toggle, Edit, Delete,
   Connect, Sign in, status).
2. **Centre chat (L-518).** Experimentation toggle: with one chat open, centre its column on the
   whole window, not on the space beside the sidebars. Fall back to today's centring when the
   window is too narrow (user picked B).
3. **Hari sheets (L-519).** The phone's "New session" project chooser has a solid dark sheet. Use
   the Schedule sheet's glass background (`SheetGlass`). If possible, give the chat composer the
   same background.

### Locked decisions (do not reopen)

| # | Decision |
|---|---|
| D1 | Each app's own global config is the source of truth; MonoCode only edits it. Claude `~/.claude.json` user scope plus every MonoCode Claude account's `.claude.json`; Codex `~/.codex/config.toml` (or `$CODEX_HOME`) plus every MonoCode Codex account's `config.toml`; OpenCode's config; Antigravity's `~/.gemini/config/mcp_config.json`. Apps keep their own lazy loading. |
| D2 | Always global. Remove per-project switches, `mcp-on-demand.json` use, the "On here" filter and presets. |
| D3 | Every account of a provider gets the same servers. The main account's version wins; a row warns when accounts differ. |
| D4 | Claude's starting state matches mono-clone today: `aside-cu` on, the other Claude user servers off. |
| D5 | A newly added server goes into every provider, switched off. |
| D6 | Off mechanism: Claude `deniedMcpServers` in `settings.json` (main `~/.claude/settings.json` and each account's own); Codex `enabled = false`; OpenCode `enabled: false`; Antigravity `disabled: true`. |
| D7 | No app restart or new session: MonoCode refreshes and shows status per row ("Ready · N tools", "Needs sign-in", or the error). Codex `config/mcpServer/reload`; Claude chats resume on the same conversation at the next message; OpenCode connect/disconnect; Antigravity applies to new chats and says so. |
| D8 | New layout: left server list with coloured app icons where on; right panel with one row per app: Toggle, Edit (open file), Delete (confirm names app and file, removes only that section), Connect (copy from an app that has it), Sign in. No command lines. Filters All / On / Off. Test and Tools under the rows. Project-file servers read-only, tagged "From <project>", with Open file. |
| D9 | Same server in two files of one app: each gets its own row. Deleting the last copy warns it's the only one; the server leaves the list. |
| D10 | Centring: fall back to today's centring when the window is too narrow (B). |

## Research

Facts confirmed at `bdf66df9`:

- **Discovery** `src-tauri/src/mcp.rs:523-689` `discover`: Claude main + account `.claude.json`
  (user and local scope), Antigravity CLI user/project, Cursor, Claude Desktop, Codex user
  `config.toml`, OpenCode user files, then project files up the tree to the repo root. Lines
  658-688 apply per-project state: Claude `projects.<key>.disabledMcpServers`, then
  `on_demand::on_list` (Claude user rows off unless listed) and `on_demand::off_list` (Codex).
- **Toggle** `src-tauri/src/mcp/controls.rs:44-132` `set_enabled`: Claude user → `on_demand::set_on`;
  Codex → `on_demand::set_listed` (+ `edit_codex_if_off`); others edit the file. Edit helpers
  `edit_codex` (:173), `edit_opencode` (:246), `edit_antigravity_cli` (:226), `set_json_path` (:489),
  `set_name_in_array` (:529), locked atomic `update_file` (:283).
- **Copy** `src-tauri/src/mcp/library.rs:283-339` `copy_server` → `super::add_server` (user scope);
  Claude and Codex add through their CLIs (`harness::add_mcp_via_cli`).
- **Launch-time lists:** Claude `claudeOffServers` (`claude.ts:366`) feeds `liveKey.offServers`
  (`:845`) and `settings.deniedMcpServers` (`:3072`); `planClaudeLiveSwitch` restarts with resume
  when `offServers` changes (`claudeProtocol.ts:320`). Codex `codexOffList` (`codex.ts:613`) adds
  `-c mcp_servers.<name>.enabled=false` (`:840`) and restarts the app-server when it changes (`:702`).
  Interactive Claude `launchKey` (`claudeInteractive.ts:852`) has no MCP part.
- **Codex accounts:** `<app data>/provider-accounts/codex/<id>/` is the account's `CODEX_HOME`;
  its `config.toml` may not exist (then that account has no MCP servers). Mono Codex stores hard-link
  `config.toml` on Windows (`codex_mono_store.rs:271`); `update_file` replaces by rename, so a
  store keeps old content until its next `prepare` (it re-links on each prepare, `:241-245`).
- **Claude accounts:** `<app data>/provider-accounts/claude/<id>/` is `CLAUDE_CONFIG_DIR`; its
  `.claude.json` holds servers, its `settings.json` user settings.
- **Claude `deniedMcpServers` in user settings works.** Checked 2026-12-15 with Claude CLI and a
  throwaway `CLAUDE_CONFIG_DIR`: `{"deniedMcpServers":[{"serverName":"beta"}]}` in
  `settings.json` hid `beta` from `claude mcp list`; `{}` showed it. Docs:
  https://code.claude.com/docs/en/managed-mcp
- **Codex reload:** app-server 0.177.3 schema has `config/mcpServer/reload` (applies at loaded
  threads' next turn), `mcpServerStatus/list`. https://developers.openai.com/codex/app-server
- **OpenCode:** each live chat holds an `OpenCodeClient` (`opencode.ts:527`); the client calls
  `GET /mcp` (`opencodeClient.ts:85`). Connect/disconnect endpoints are `POST /mcp/{name}/connect`
  and `/disconnect` (uncertain for older servers: failures are ignored and the next OpenCode start
  reads the file).
- **Page** `src/features/settings/ui/McpSettings.tsx` (867 lines), `McpServerPanel.tsx` (418),
  `McpAddServerModal.tsx`, models `mcpLibrary.ts`, `mcpSettingsCache.ts`.
- **Centring:** column `mx-auto max-w-4xl` in `AgentTranscript.tsx:2016,2027`, composer dock
  `SessionPane.tsx:1770`, empty state `EmptySession.tsx:65`, side sheet `BtwSheet.tsx:699`.
  `SessionPane` knows `inSplit`. Experiments: `LOOK_EXPERIMENTS` in
  `src/features/settings/model/lookExperimentFlags.ts` (placement `experiment` shows on the
  Experimentation page automatically), read with `useLookExperiment(key)`.
- **Hari:** `mobile/src/features/tabs/TabSheet.tsx` (used by `NewSessionSheet`, `IconPickerSheet`)
  paints `colors.sheet`; `mobile/src/ui/SheetGlass.tsx` is the Schedule sheet's glass. Composer
  glass is `LiquidView` (`mobile/src/features/sessions/Composer.tsx:535`).

## Plan

### Slice A — backend: global switches, account sync, remove, add everywhere (L-517)

New module `src-tauri/src/mcp/global.rs` (with `global/tests.rs`). It owns where each provider's
global files are and how a write reaches every account.

```rust
pub(crate) struct Homes { pub home: PathBuf, pub codex_home: PathBuf, pub claude_accounts: Vec<PathBuf> /* account dirs */, pub codex_accounts: Vec<PathBuf> /* account dirs */ }
pub(crate) fn claude_denied(settings: &Path) -> Vec<String>;            // serverName of each deniedMcpServers entry
pub(crate) fn set_claude_denied(settings: &Path, name: &str, denied: bool) -> Result<(), String>;
pub(crate) fn set_enabled_global(homes: &Homes, provider: &str, config_path: &Path, name: &str, enabled: bool) -> Result<(), String>;
pub(crate) fn remove_global(homes: &Homes, provider: &str, config_path: &Path, name: &str) -> Result<(), String>;
pub(crate) fn sync_accounts(homes: &Homes, provider: &str, name: &str) -> Result<(), String>;
pub(crate) fn accounts_differ(homes: &Homes, provider: &str, name: &str) -> bool;
```

Rules:
1. `set_enabled_global`:
   - Claude, file is main `~/.claude.json` or an account `.claude.json` (user scope): edit the
     `settings.json` beside it (main: `~/.claude/settings.json`) with `set_claude_denied`. On
     enable, also remove the name from every `projects.*.disabledMcpServers` in that
     `.claude.json` (old per-project choices must not hide a server that is on). When the file is
     main, repeat for every account: ensure the account's `.claude.json` has main's entry (copy
     the JSON value), then set its `settings.json`.
   - Codex user file: `edit_codex`. When it's the main file, `sync_accounts` (copy main's whole
     `[mcp_servers.<name>]` table, enabled flag included, into each account's `config.toml`,
     creating the file if missing), then refresh Mono Codex store links (re-run the hard-link step
     for each store's `config.toml`; a store that fails is skipped, not fatal).
   - OpenCode / Antigravity user file: existing edit helpers.
   - Any project-scope row: `Err("Servers from a project's own file are read-only here; open the file to change them")`.
2. `remove_global`: remove only that section. Claude main: `mcpServers.<name>` from
   `~/.claude.json` and each account `.claude.json`, plus its `deniedMcpServers` entries. Codex
   main: the table from main and each account. Account file chosen directly: only that file.
   OpenCode: `mcp.<name>` or `mcp.servers.<name>`. Antigravity: `mcpServers.<name>`. JSON removal
   keeps the rest of the text byte-for-byte (span edit, comma handled); TOML via `toml_edit`.
3. `accounts_differ`: Claude/Codex only; true when any account lacks the server, has a different
   entry (compare parsed values), or a different on/off state from main.
4. Writes use `controls::update_file` (lock + atomic replace). Missing `settings.json` is created
   as `{}` first.

Discovery (`mcp.rs` `discover`): delete the on-demand block (:678-688) and the per-project
`disabledMcpServers` block (:658-677); Claude user rows' `enabled` = not in `claude_denied` of the
settings beside their file. `McpConnection` gains `accounts_differ: bool` (serde
`skip_serializing_if = "is_false"`), computed for the main Claude and Codex user rows. Account rows
whose server also exists in the main file are dropped from the result (they are synced copies);
account rows with no main counterpart stay (their own row).

Commands (register in `lib.rs`, remove `mcp_set_project_enabled`, `mcp_project_off_list`,
`mcp_presets_get`, `mcp_presets_set`):

```rust
mcp_set_enabled(app, cwd, provider, scope, config_path, name, enabled) -> Result<(), String>  // now global
mcp_remove(app, cwd, provider, scope, config_path, name) -> Result<(), String>
mcp_sync_accounts(app, provider, name) -> Result<(), String>
mcp_add_everywhere(app, host, cwd, name, config) -> Result<Vec<AddResult>, String>  // AddResult { provider, error: Option<String> }
```

`mcp_add_everywhere`: parse `config` as Claude-style server JSON (`command/args/env` or
`type/url/headers`); for each of claude, codex, opencode, antigravity-cli: skip with a reason when
the transport can't go there (Codex: no `sse`; nobody: `ws`); otherwise `to_target` → `add_server`
(user scope) → `set_enabled_global(.., false)`. One failure does not stop the rest.

Delete `src-tauri/src/mcp/on_demand.rs` and its uses. Leave `~/.monocode/mcp-on-demand.json` on
disk (unused). Migration for D4: one-time, in `mcp_discover`: when `~/.monocode/mcp-global.json`
is absent, for each Claude user server in main and accounts that is in no project's Claude on-list
of `mcp-on-demand.json`, add it to `deniedMcpServers`; then write the marker
`{"version":1}`. No on-demand file → only write the marker. (This machine: run once by hand
before the first launch so the result is exactly D4: `aside-cu` on, the rest off.)

### Slice B — live apply (L-517)

- `src/integrations/harness/providers/claude/claude.ts`: replace the per-folder off list with a
  module counter `mcpGeneration`; `noteMcpChanged()` bumps it (replaces `forgetClaudeOffServers`).
  `liveKey.offServers` becomes `String(mcpGeneration)`, so a chat restarts on the same
  conversation at its next message after a switch. Stop passing `deniedMcpServers` in
  `launchOptions` (Claude reads its own settings). Remove `setClaudeMcpServerResolver` only if no
  other use remains (it also qualifies grants: keep it).
- `claudeInteractive.ts` `launchKey`: append the generation. When the only difference is the
  generation and Claude is busy, send on the running Claude and keep its old key (no error); the
  next idle send restarts with resume.
- `codex.ts`: delete `codexOffList`, `forgetMcpOffLists`, `mcpOff` and its restart rule; add
  `export async function reloadCodexMcpServers(): Promise<void>` that sends
  `config/mcpServer/reload` with `{}` to every live app-server whose rpc is open, ignoring errors.
- `opencode.ts`: `export async function setOpenCodeMcpConnected(name, connected)`: for each live
  client, `POST /mcp/<name>/connect|disconnect` (new `OpenCodeClient.setMcpConnected`), errors
  ignored.
- One entry point `src/features/settings/model/mcpApply.ts`:
  `applyMcpChange(provider, name, enabled): Promise<void>` calls the above per provider.

### Slice C — the page (L-517)

Rewrite `McpSettings.tsx` around two parts; delete `McpServerPanel.tsx` (move `parseProbe` and
`McpProbeResult` to `src/features/settings/model/mcpProbe.ts`); new
`src/features/settings/ui/McpServerDetail.tsx`.

- Header: "MCP servers", line "Switches are global: on or off in every project and every account
  of that app.", buttons Refresh and Add.
- Left (`w-64`, glass card `rounded-xl border border-content/10 bg-content/3`): search input,
  `SegmentedSwitch` All / On / Off with counts, list of servers. Each item: name, and a
  `ProviderIcon` for every app where it's on (full colour); none on → "Off" in muted text. A warning
  dot when a row has `accountsDiffer` or needs sign-in. Selected item `bg-content/8`. First item
  selected by default.
- Right (`McpServerDetail`, same glass card, flex-1): name, `transport · N tools · ~N k context`,
  Test button. One row per provider in the order Claude Code, Codex, OpenCode, Antigravity, then
  other read-only apps:
  - present, user file: `ProviderIcon` + label, status line, `SettingsToggle`, Edit (opens the
    file with `openPathWithDefaultApp`), Delete (danger).
  - present, project file: label + "From <folder name>", "Read-only", Open file.
  - missing: "Not added" + Connect (copy from `copySource`), disabled with a reason when the
    transport can't go there.
  - `accountsDiffer`: amber line "Accounts differ — Match accounts" (button calls
    `mcp_sync_accounts`).
  - Status line when on: probing "Checking…"; probe ok "Ready · N tools"; needs sign-in
    "Needs sign-in" + Sign in; failed: the error. When off: "Off". Under it a muted apply note:
    Claude/Codex/OpenCode "Open chats use it from their next message"; Antigravity "Applies to new
    Antigravity chats".
  - Under the rows: Tools list (probe result), reusing the old Tools tab markup.
- Toggling on runs the probe if no saved result. Order: write → `applyMcpChange` → refresh list.
  Per server name the last click wins and calls run in order (keep the existing generation/chain
  logic).
- Delete confirm text: "Remove <name> from <App>? This deletes its section in <file>." plus, when
  it's the only copy, " It's the only copy, so the server leaves this list."
- Add modal: name + JSON only (no provider or scope pickers). Submits `mcp_add_everywhere`; shows
  per-app results ("Added to Claude Code, Codex, OpenCode · Antigravity: <reason>"); every copy
  starts off.
- Removed: project picker, presets, "On here", "Needs sign-in" filter, footer, scope select.

### Slice D — centre chat experiment (L-518)

- `LOOK_EXPERIMENTS` gains `{ key: "centreChat", placement: "experiment", label: "Centre chat in
  the window", description: "With one chat open, its column centres on the whole window instead of
  the space beside the sidebars. When the window is too narrow it centres in its pane as before." }`.
- Pure `centreShift({ paneLeft, paneWidth, windowWidth, columnWidth }): number` in
  `src/features/sessions/model/centreShift.ts`: `want = windowWidth/2 - (paneLeft + paneWidth/2)`;
  `room = (paneWidth - min(columnWidth, paneWidth)) / 2`; return `Math.round(want)` when
  `|want| <= room`, else `0`.
- Hook `useCentreShift(ref, enabled)` (`src/features/sessions/ui/useCentreShift.ts`):
  ResizeObserver on the pane + window `resize`; `columnWidth` = 896 (max-w-4xl); returns 0 when
  disabled. `SessionPane` enables it when the flag is on and `!inSplit`, and sets
  `--chat-centre-shift: <n>px` on its root style.
- CSS class `chat-centre` in the app stylesheet: `translate: var(--chat-centre-shift, 0px) 0;
  transition: translate 160ms ease-out;` (the `translate` property, so it never fights an
  element's own `transform` animation). Added to the two `TranscriptContent` columns, the composer
  dock, the EmptySession box and the BtwSheet.

### Slice E — Hari sheet glass (L-519)

- `TabSheet.tsx`: drop `backgroundColor: colors.sheet`; render `<SheetGlass />` as the sheet's
  first child (sheet keeps `overflow: "hidden"`). Both the New session chooser and the icon picker
  get the Schedule sheet's glass.
- Composer: render `SheetGlass` behind the composer content instead of `LiquidView` on Android
  when a wallpaper and glass are on, with `right`/`bottom` measured by `measureInWindow` on layout
  and after the keyboard shows or hides; until measured, keep `LiquidView`. iOS keeps `LiquidView`
  (already a real blur).

## Acceptance criteria

- **AC-1** Given Claude user server `figma` on, when its Claude toggle is switched off, then
  `~/.claude/settings.json` and every Claude account's `settings.json` contain
  `{"serverName":"figma"}` in `deniedMcpServers`, `~/.monocode/mcp-on-demand.json` is unchanged,
  and the row reads Off in every project. (False at snapshot: the switch writes the on-demand
  list.)
- **AC-2** Given Codex server `notion` exists in main `config.toml` and an account has no
  `config.toml`, when it is switched on, then main has `enabled = true` and the account file exists
  with the same `[mcp_servers.notion]` table.
- **AC-3** Given a server in Claude main and an account with a different command, then the Claude
  row shows "Accounts differ"; Match accounts makes the account copy equal to main and the warning
  goes.
- **AC-4** Given an OpenCode row, when Delete is confirmed, then only that server's section is gone
  from that file and all other text is unchanged; Claude and Codex copies stay.
- **AC-5** Given a server only in a project's `.mcp.json`, then its Claude row shows
  "From <folder>", no toggle and no Delete, and `mcp_set_enabled` on it returns the read-only error.
- **AC-6** When Add is submitted with an http server, then Claude, Codex, OpenCode and Antigravity
  each have it switched off (Claude via `deniedMcpServers`), and the result lists every app.
- **AC-7** Given an idle Claude chat, when a Claude switch changes and the next message is sent,
  then Claude restarts on the same conversation (resume) once; a busy Interactive Claude gets the
  message without an error.
- **AC-8** Given a live Codex chat, when a Codex switch changes, then `config/mcpServer/reload` is
  sent to its app-server and no `-c mcp_servers.*` argument is used at launch.
- **AC-9** Filters: All counts every server; On counts servers on in at least one app; Off the rest.
- **AC-10** With `centreChat` on, a pane at left 300, width 1300, in a 1600 window: the column
  shifts by −150 px (room is 202). A pane at left 300, width 1000: want −50, room 52 → −50; at
  width 950: room 27 → 0 (fallback). In split view the shift is 0.
- **AC-11** Hari: the New session sheet draws `SheetGlass` (no `colors.sheet` fill).

## Test matrix

| AC / risk | Level | File | Scenario |
|---|---|---|---|
| AC-1, AC-2, AC-4, AC-5 | Rust unit | `src-tauri/src/mcp/global/tests.rs` | temp homes: deny/allow, account copy, create account file, JSON/TOML removal keeps other text, project read-only |
| AC-3 | Rust unit | same | differ detection and sync |
| Discovery | Rust unit | `src-tauri/src/mcp/tests` or `controls/tests.rs` | Claude enabled from `deniedMcpServers`; account copies folded |
| Migration | Rust unit | `global/tests.rs` | on-list union kept on, rest denied, marker written, second run no-op |
| AC-7 | vitest | `claudeProtocol` tests / `claude.test.ts` | generation change → restart plan |
| AC-8 | vitest | codex tests | reload sent to live rpc; no `-c` args |
| AC-9, page | vitest | `mcpLibrary.test.ts`, `McpSettings.test.ts` | counts, group on/off |
| AC-10 | vitest | `src/features/sessions/model/centreShift.test.ts` | fits, too narrow, negative shift |
| AC-11 | jest (mobile) | `mobile/tests/TabSheet.test.tsx` | renders SheetGlass |

## Manual checks (user, desktop and phone)

1. Settings → MCP: list left, app rows right; toggle Codex off for `aside`, then `codex mcp list`
   in a terminal shows it disabled.
2. Toggle a Claude server on with a chat open; send a message; the chat continues and the tool is
   available.
3. Delete from OpenCode only; Claude/Codex rows stay.
4. Add a server: every app shows it, all off.
5. Experimentation → Centre chat in the window: one chat centres on the window; narrow window falls
   back; split view unchanged.
6. Phone: New session sheet and icon picker show the glass; composer background matches.

## Todos

- [x] A backend global module, commands, discovery, migration, tests
- [x] B live apply (Claude generation, Interactive key, Codex reload, OpenCode connect)
- [x] C page rewrite
- [x] D centre chat experiment
- [x] E Hari sheet glass (+ composer, Android with a wallpaper)
- [x] Gates, changelog, LOCAL-FEATURES rows, SPECS status (Review)
- [ ] Desktop and phone manual checks (user)

## Issues and fixes

Deviations from the plan, all built this way on purpose:

- Interactive Claude tracks a `Live.mcpGeneration` field instead of folding it into `launchKey`; an idle session restarts with resume when it changes.
- `reloadCodexMcpServers` returns `{reloaded, failed}` and `setOpenCodeMcpConnected` returns `{applied, failed}`, so the page can tell what happened.
- `applyMcpChange(provider, name, enabled: boolean | null)`: `null` (after Delete) disconnects in OpenCode.
- The detail panel does not test a server when it opens, only on Test or when switched on, so viewing never starts servers.
- The Config tab with secret reveal is gone; Edit opens the config file instead. The "Paste JSON" button is gone (Add only).
- Add's result shows as a notice on the page after the dialog closes.
- `mcp_server_config` is no longer called by the page; left in place.
- Composer glass: `ComposerGlass.tsx` wraps the measuring and the `LiquidView` fallback, so `Composer.tsx` changes by one line.
- Found during the gates: `ShareButton.tsx` left an unhandled rejection when `listen` failed (387 unhandled errors in vitest); now caught.

## Learnings

## Done

2026-12-15 09:14 IST — all slices built; status Review until the manual checks pass. Records: CHANGELOG-07 09:14 entry, LOCAL-FEATURES L-517/L-518/L-519 (L-362 and L-473 marked replaced).
