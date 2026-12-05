# Review — MCP and Skills pages redesign (L-473, L-474)

- Tier: complex (persistence, file moves across provider folders, provider relaunch, Windows paths)
- Snapshot: `fb8d27b0`, 2026-12-05 14:33 IST
- Sketches: Whiteboard sheets "MCP page — new look (sketch)", "Skills page — new look (sketch)",
  "MCP + Skills workflows (sketch)" (`monocode.exe app whiteboard.read` lists them). Labels and
  numbers in the sketches are examples, not data.
- One spec, built in the phase order below. Each phase leaves the app working; run its check
  before starting the next.

## Goal and user story

Settings → MCP and Settings → Skills are hard to read and partly misleading. The user wants to
see each MCP server once, copy it to another provider in one click, switch it on or off for a
project without restarting anything, and see what it costs in context. For skills, the user
wants one compact list grouped by step of the work, an off switch that really stops providers
loading the skill, one home folder kept in sync with every provider, and a way to fix
duplicates.

## Scope

- L-473 MCP page: one row per server across providers, provider badges, copy to a provider,
  one per-project on/off rule for every provider that supports it, side panel (tools, config,
  health), context estimate, presets.
- L-474 Skills page: compact rows and side panel, real off switch, step columns (and By
  provider / Most used views), context estimate, one home folder with sync, Fix duplicates.

## Out of scope

- Switching single MCP tools on or off (the Tools tab is read-only in this spec).
- Hari (phone) screens.
- Claude plugin management beyond showing plugin skills read-only with a "Plugin" badge.
- Cursor and Claude Desktop as copy targets (they stay listed as today, without "+" badges).
- The composer's `/mcp` picker (`McpServerPicker.tsx`) and the skill picker, except that they
  must keep working with the new data (see AC-19).

## Prerequisites

None. All decisions below are locked.

## Locked decisions (do not change)

- D1 (1A): one row per server name; provider badges ✓ (has it), dashed + (copy to it),
  ⚠ (needs sign-in). Clicking a row opens a side panel.
- D2 (2A): the switch means "on for this project", for every provider, and an open chat picks
  the change up at its next message, with no app restart.
- D3 (3A): `~/.agents/skills` is the one home for the user's own skills; MonoCode copies them to
  each provider folder that does not already read `~/.agents/skills`. Fix duplicates lets the
  user compare and keep one.
- D4 (4A): skills grouped by step: Think, Plan, Build, Design, Review, Ship, Tools. Step is
  guessed from the description and can be changed. Other views: By provider, Most used.
- Secrets (env values, headers) are never shown unmasked by default and never copied as
  plain text into the UI; copying a server copies the config as written in the source file.
- Glass look and existing components (`AGENTS.md` UI rules).

## Decisions made while writing this spec (technical, not product)

- T1: a turned-off skill moves out of every scanned root, to
  `~/.monocode/disabled-skills/<source>/<scope>/<name>/`, not to a `.disabled` folder beside
  it. Reason: some providers scan skill folders recursively, so a nested `.disabled` folder could
  still be loaded.
- T2: sync copies folders (no symlinks or junctions), with a manifest of content hashes, so an
  edit made outside MonoCode is detected and never silently overwritten.
- T3: for a provider where a per-project launch override cannot be verified (Phase 3, step 3.1),
  the switch for that provider falls back to today's file edit and its badge tooltip says
  "<Provider>: on or off in every project". This is reported to the user as a deviation, not
  hidden.
- T4: the Tools tab and context estimate come from connecting to the server once (MCP
  `initialize` + `tools/list`), cached per server config hash; they are not live.

## Current behavior (facts at the snapshot)

MCP
- Discovery: `mcp_discover` → `discover()` in `src-tauri/src/mcp.rs:485-670`. Returns one
  `McpConnection` per (provider, name, scope, configPath): `provider, name, scope, configPath,
  transport, enabled` (`mcp.rs:475-482`). Providers: claude (`~/.claude.json`, MonoCode account
  files, project `.mcp.json`), antigravity-cli, cursor, claude_desktop, codex (`config.toml`),
  opencode.
- Claude user-scope servers are off unless on in `~/.monocode/mcp-on-demand.json` per project
  (`src-tauri/src/mcp/on_demand.rs`, L-362). Launch denies the rest through
  `settings.deniedMcpServers` (`claude.ts:3046-3080`); `offServers` is part of the launch key
  and a change restarts on the same conversation (`claude.ts:841-851`).
  `forgetClaudeOffServers()` (`claude.ts:379-382`) is called by the page after a switch
  (`McpSettings.tsx:514`).
- Codex, OpenCode, Antigravity switches edit the provider's own file for every project:
  `mcp_set_enabled` → `set_enabled` (`src-tauri/src/mcp/controls.rs:11-122`; `edit_codex`
  163, `edit_antigravity_cli` 197, `edit_opencode` 217). Running chats do not notice.
- Add: `mcp_add` (`mcp.rs:137-199`): JSON in, written per provider (Claude/Codex through their
  CLI `add_mcp_via_cli`, OpenCode with version-aware normalising `normalize_opencode_server`
  `mcp.rs:234`, others raw JSON). `server_from_json` (`mcp.rs:54`) validates.
- Remove: `claude_mcp_remove` (`harness.rs:847`). Sign in: `mcp_provider_login`
  (`harness.rs:899`). Claude health text: `claude_mcp_list` (`harness.rs:596`), parsed by
  `parseClaudeMcpList` (`src/features/settings/model/mcp.ts`).
- UI: `src/features/settings/ui/McpSettings.tsx` (772 lines): provider filter tabs, one row
  per connection, cache in `model/mcpSettingsCache.ts` (`loadMcpSettings`,
  `subscribeMcpSettings`). Existing tests: `McpSettings.test.ts`, `mcpSettingsCache.test.ts`,
  `mcp.test.ts`, `src-tauri/src/mcp/controls/tests.rs`.
- Codex chats: one `codex app-server` child per session (`codex.ts:797-808`); `ensureLive`
  (`codex.ts:600-`) reuses a live process when cwd and account match and resumes the thread
  otherwise. OpenCode: `opencode serve` per session (`opencode.ts`, `ensureLive` 428-).

Skills
- `list_skills` (`src-tauri/src/skills.rs:85-187`) scans `.agents/skills` (project, then
  user), then `.claude`, `.cursor`, `.codex`, `.opencode`, `.pi`, `.omp`, `.fx`, `.grok`,
  `.hermes` (project and user), then antigravity, devin, then Claude plugin roots (namespaced
  `plugin:skill`). The first root with a name wins (`by_name.entry(...).or_insert`, line 125),
  so later copies of the same name are hidden, including copies with different text.
- `DiscoveredSkill { name, description, path, scope, source }` (`skills.rs:14-20`).
- The off switch only stores paths in `localStorage["monocode.disabledSkillPaths"]`
  (`src/features/skills/model/skills.ts:29-55`) and filters MonoCode's own picker. Providers
  still load the skill.
- UI: `src/features/skills/ui/SkillsPage.tsx` (485 lines): filter, one tall row per skill with
  description, path, preview, copy path, delete. Tests: `SkillsPage.test.ts`,
  `skillCatalog.test.ts`, `skills.test.ts`.
- On disk today: identical copies of many skills in `~/.claude/skills` and `~/.codex/skills`;
  `~/.agents/skills/frontend-design` differs from `~/.claude/skills/frontend-design`;
  `~/.claude/skills/synced/` holds claude.ai-synced skills (read-only); `~/.claude/skills/.trash`
  exists.

## Proposed behavior and invariants

- I1: no MonoCode action ever deletes a skill folder or MCP entry without a confirm dialog;
  "keep one" in Fix duplicates moves the losing copy to `~/.monocode/skill-backups/<date>/`.
- I2: a file outside MonoCode's manifest (edited elsewhere) is never overwritten by sync.
- I3: copying an MCP server never writes into a project `.mcp.json` or any team-shared
  project file; copies go to the target provider's user scope.
- I4: secrets are masked in every view; the reveal eye shows a value for 10 s and only in the
  side panel.
- I5: an open chat never restarts in the middle of a turn because of a switch; the change
  applies at the next message.
- I6: plugin skills (`plugin:skill`) and `~/.claude/skills/synced/**` are never moved, synced,
  merged or edited.
- I7: the page lists the same set of servers and skills as before the change (nothing
  disappears from view), only grouped differently.

## States and transitions

| State | Event | Next | User sees |
|---|---|---|---|
| MCP row, badge "+" | click badge | copying | badge spinner, row stays |
| copying | write ok, server needs no sign-in | badge ✓ | toast "Copied aside to OpenCode" |
| copying | write ok, http server with OAuth | badge ⚠ | badge "Sign in" button |
| copying | write failed | badge "+" | inline error under row, exact backend message |
| switch off | click | pending on | switch on with pending dot; list refreshes quietly |
| pending on | saved | on | open chats of that project restart at next message |
| pending on | save failed | off | inline error under row |
| Tools tab | open, no cache | probing | "Connecting…" skeleton |
| probing | `tools/list` ok | tools shown | tool names + descriptions, context estimate saved |
| probing | timeout 15 s / error | failed | "Couldn't connect: <message>" + Retry |
| skill on | switch off | moving | row dims, switch off |
| moving | move ok | off | row in "Off" strip |
| moving | move failed (file locked) | on | inline error, files untouched |
| sync | target unchanged since last sync | copied | nothing (quiet) |
| sync | target edited outside | conflict | listed in Fix duplicates "Edited outside MonoCode" |

## Acceptance criteria

MCP (L-473)
- AC-1 Given `aside` in `~/.claude.json` and `~/.codex/config.toml`, when Settings → MCP opens,
  then exactly one row "aside" shows, with Claude ✓ and Codex ✓ badges and OpenCode + and
  Antigravity + badges. (False today: two rows.)
- AC-2 Given a Claude-only stdio server, when the user clicks "OpenCode +", then the server is
  written to the OpenCode user config through the existing `write_opencode_server` path with
  the same command, args and env as the source, and the badge becomes ✓ after the quiet
  refresh. Codex targets go through `add_mcp_via_cli` (TOML); Antigravity through
  `write_json_server` on `~/.gemini/config/mcp_config.json`.
- AC-3 Given an http server with OAuth (posthog), when copied to Codex, then the Codex badge
  shows ⚠ and a "Sign in" button that calls `mcp_provider_login` for codex.
- AC-4 Given a server already on the target under the same name, when "+" would be shown, it
  is not: the badge is ✓. Copy never overwrites an existing entry; the backend returns
  "A server named X already exists in <Provider>" if raced.
- AC-5 Given project A, when the user switches `playwright` on, then a Claude, Codex and
  OpenCode chat started in project A loads it and a chat in project B does not.
- AC-6 Given an open Codex chat in project A that has had a turn, when the user switches a
  server off and sends the next message, then the Codex child is restarted on the same thread
  (resume) before the turn, and the server is not loaded. A turn in progress is not
  interrupted.
- AC-7 Given a provider whose launch override could not be verified (T3), its badge tooltip
  reads "<Provider>: on or off in every project" and the switch edits the file as today.
- AC-8 Clicking a row opens a side panel with tabs Tools | Config | Health. Config shows the
  server's config as JSON (TOML for Codex) with secret values masked, "Open config file"
  (opens `configPath` in the system editor through the existing open-path command), and
  "Remove" (existing remove flow, confirm dialog).
- AC-9 Tools tab lists the tools from `tools/list`; the row and panel show
  "~N k context" where N = round(chars of the tools JSON / 4 / 1000, 1 decimal). The page
  footer shows the sum for servers on in this project.
- AC-10 Health tab: "Test connection" runs the probe and shows "Connected in N ms" or the
  error text. Claude rows also show the `claude mcp list` status text as today.
- AC-11 Quick filters (SegmentedSwitch): All · On here · Needs sign-in · Off. Counts in labels.
- AC-12 Presets: "Save current as preset" stores the names of servers on in this project
  under a name; clicking a preset chip switches exactly those on and the rest off for this
  project (one confirm: "Switch on N and off M servers for <project>?").
- AC-13 Search filters rows by name and provider.

Skills (L-474)
- AC-14 Each skill shows as one card: name, and the providers that have it ("Claude · Codex").
  Clicking opens a side panel with the full description, path(s), rendered SKILL.md
  (existing `SkillDocumentPreview`), Step picker, on/off, Open folder, Delete.
- AC-15 Turning a skill off moves its folder to `~/.monocode/disabled-skills/<source>/<scope>/<name>/`
  and records the original path in `~/.monocode/disabled-skills/index.json`; after a refresh
  the skill is in the "Off" strip and is absent from `list_skills` scanning. Turning it on
  moves it back to the original path. If the original path exists again, on fails with
  "A skill named X is already there" and nothing moves.
- AC-16 On first load after the update, every path in `localStorage["monocode.disabledSkillPaths"]`
  that still exists is turned off by AC-15 once, then the key is removed. Plugin and synced
  skills in that list stay hidden in MonoCode only (they cannot move) and keep a
  "Hidden in MonoCode" label.
- AC-17 By step view shows columns Think, Plan, Build, Design, Review, Ship, Tools.
  `guessSkillStep(name, description)` assigns a step; the user's choice (drag a card to
  another column, or the Step picker) is stored in `~/.monocode/skill-steps.json` and wins.
  Unknown → Tools.
- AC-18 By provider view groups by source (Claude, Codex, Agents, Grok, plugins…); Most used
  sorts by use count (counted in `applySkillsToTurn` per skill name, stored in
  `localStorage["monocode.skillUseCounts"]`), zero-use at the bottom.
- AC-19 The composer's skill picker and `/skill` insertion keep working; off skills do not
  appear there.
- AC-20 Footer: "Skills on: N · ~K k context loaded into every chat", K from
  (name + description chars)/4 for on skills.
- AC-21 Home and sync: "Use ~/.agents/skills as home" (one-time button in a banner until done)
  copies each user-scope skill from provider folders that is missing in `~/.agents/skills`
  into it; identical copies collapse; differing copies go to Fix duplicates. After that, sync
  copies each home skill to every target folder in the sync table (Phase 6) where it is missing
  or where the target still matches the manifest hash of the last sync.
- AC-22 A target copy whose hash differs from the manifest (edited outside) is not overwritten
  and appears in Fix duplicates under "Edited outside MonoCode".
- AC-23 Fix duplicates dialog (`Modal`) has three groups: "Same name, different text"
  (Compare side by side, Keep this one per copy), "Same job, different names" (pairs whose
  `guessSkillStep` match and whose names share a token such as `review`, `creat`; actions:
  Keep one and turn the rest off, Keep all — the pair is remembered as dismissed), "Identical
  copies" (read-only, informational). Keep moves losers to `~/.monocode/skill-backups/<date>/`
  (I1) and, for home skills, re-syncs.
- AC-24 Plugin skills show a "Plugin" badge and synced skills a "Synced" badge; neither has
  on/off move, Delete, Keep, or sync actions.

## Security checks

- [ ] Config tab and copy never put an env value or header value into the DOM unmasked except
      during the 10 s reveal (test asserts masked text).
- [ ] Probe (`tools/list`) spawns the server exactly as its config says, with the project as
      cwd, and is killed after 15 s or when the panel closes; no shell interpolation of args
      (spawn with an argv array).
- [ ] Copy writes only user-scope files of the target provider (I3).
- [ ] Skill moves stay inside home folders: reject any path that canonicalises outside
      `~/.<root>/skills`, `~/.agents/skills`, project skill roots, or `~/.monocode`.

## Ordering contracts

- Switch (all providers): UI optimistic state → `mcp_set_project_enabled` writes
  `mcp-on-demand.json` (atomic temp + rename) → invalidate per-provider off-list caches
  (`forgetClaudeOffServers` and the new Codex/OpenCode equivalents) → quiet refresh. A second
  click before the first write returns is queued per row (last click wins, applied after the
  first resolves).
- Provider relaunch: compute the off list at `ensureLive`; if it differs from the live
  process's launch off list and no turn is running, stop the child, then spawn with the new
  list and resume the thread, then send. If a turn is running, the check happens at the next
  send.
- Copy: read source row (fresh, by provider+name+configPath) → check target has no same name
  → write target → quiet refresh. On failure nothing is written to the target.
- Skill off: create destination parent → `rename` folder (same volume) or copy + verify hash +
  remove source (cross-volume) → write index.json → refresh. If index write fails after the
  move, move the folder back.
- Sync: read manifest → for each target compute hash → copy only allowed cases → write
  manifest once at the end (temp + rename). A run already in progress makes a second request
  wait for it and then return its result (single-flight).
- Probe: one probe per server config hash at a time; a newer config hash ignores the older
  probe's result.

## Signatures

Rust (new file `src-tauri/src/mcp/library.rs`, registered in `lib.rs` next to `mcp_discover`):
```rust
#[tauri::command] pub async fn mcp_copy_to(app: AppHandle, host: State<'_, HarnessHost>, cwd: String,
    from_provider: String, from_config_path: String, name: String, to_provider: String) -> Result<(), String>;
#[tauri::command] pub async fn mcp_set_project_enabled(cwd: String, provider: String, name: String,
    enabled: bool) -> Result<(), String>;
#[tauri::command] pub async fn mcp_project_off_list(cwd: String, provider: String) -> Result<Vec<String>, String>;
#[tauri::command] pub async fn mcp_probe(cwd: String, provider: String, config_path: String, name: String)
    -> Result<McpProbe, String>; // { tools: Vec<{name, description}>, tools_chars: usize, millis: u64 }
#[tauri::command] pub async fn mcp_server_config(provider: String, config_path: String, name: String)
    -> Result<String, String>; // pretty JSON/TOML, secret values replaced by "••••••"
#[tauri::command] pub async fn mcp_presets_get() -> Result<Value, String>;
#[tauri::command] pub async fn mcp_presets_set(presets: Value) -> Result<(), String>;
```
`on_demand.rs`: generalise the file to `{ "projects": { key: { "<provider>": [names] } } }`,
reading the old `{ key: [names] }` shape as Claude's list (migration on first write).

Rust skills (`src-tauri/src/skills/manage.rs`, new):
```rust
#[tauri::command] pub async fn skill_set_enabled(path: String, enabled: bool) -> Result<String, String>; // new path
#[tauri::command] pub async fn skills_disabled_list() -> Result<Vec<DisabledSkill>, String>;
#[tauri::command] pub async fn skills_sync(cwd: String, adopt: bool) -> Result<SyncReport, String>;
#[tauri::command] pub async fn skills_duplicates(cwd: String) -> Result<DuplicateReport, String>;
#[tauri::command] pub async fn skill_keep(keep_path: String, drop_paths: Vec<String>) -> Result<(), String>;
#[tauri::command] pub async fn skill_steps_get() -> Result<Value, String>;
#[tauri::command] pub async fn skill_steps_set(steps: Value) -> Result<(), String>;
```
`list_skills` gains `list_skill_copies(cwd) -> Vec<DiscoveredSkill>` returning every copy (no
name dedupe), with a `hash: String` (sha256 of SKILL.md bytes) field, for badges and
duplicates. `list_skills` itself keeps its dedupe for the picker.

TypeScript:
```ts
// src/features/settings/model/mcpLibrary.ts
export type McpBadge = "has" | "add" | "signIn" | "none";
export type McpServerGroup = { name: string; rows: McpConnection[]; badges: Record<CopyTarget, McpBadge>;
  enabledHere: boolean; contextChars?: number; transport: string };
export type CopyTarget = "claude" | "codex" | "opencode" | "antigravity-cli";
export function groupMcpConnections(rows: McpConnection[], signIn: Set<string>): McpServerGroup[];
// src/features/skills/model/skillSteps.ts
export type SkillStep = "think" | "plan" | "build" | "design" | "review" | "ship" | "tools";
export function guessSkillStep(name: string, description: string): SkillStep;
export function findSimilarSkills(skills: DiscoveredSkill[], dismissed: Set<string>): string[][];
```

## Files

- May create or change: `src-tauri/src/mcp.rs`, `src-tauri/src/mcp/{on_demand,controls,library}.rs`
  and tests, `src-tauri/src/skills.rs`, `src-tauri/src/skills/manage.rs` and tests,
  `src-tauri/src/lib.rs` (command registration only),
  `src/features/settings/ui/McpSettings.tsx` (may split into `McpSettings/*.tsx`),
  `src/features/settings/model/{mcp,mcpLibrary,mcpSettingsCache}.ts`,
  `src/features/skills/ui/SkillsPage.tsx` (may split), `src/features/skills/model/{skills,skillSteps}.ts`,
  `src/integrations/harness/providers/codex/codex.ts`, `.../opencode/opencode.ts`,
  `.../antigravity-cli/*` (launch override only), `.../claude/claude.ts` (read the new on-demand
  shape), their tests, `docs/LOCAL-FEATURES.md`, `docs/changelog/CHANGELOG-06.md`,
  `docs/specs/SPECS.md`.
- Must not touch: `docs/remote-access.md`, mobile/, the composer's `McpServerPicker.tsx`
  behaviour, other providers' chat code.

## Implementation plan

Phase 1 — MCP rows by server (L-473 part 1)
1.1 `mcpLibrary.ts`: `groupMcpConnections` groups by `name` (case-sensitive), keeps all rows,
    sets badge per CopyTarget: has (a row exists for that provider), signIn (row exists and its
    status from Claude list or probe says needs auth), add (no row and the source has a
    supported transport), none (target cannot take this transport). Check: unit tests pass.
1.2 Rebuild `McpSettings.tsx` per the sketch: header, project picker (existing), search,
    "+ Add" (existing `AddServerModal`), "Paste JSON" (same modal, JSON tab), SegmentedSwitch
    filters (AC-11), one row per group: name, one-line subtitle "<transport> · N tools · ~K k
    context" (tools part only when probed), badges, switch. Rows use the glass list style of
    the current page; no solid fills. Keep cache and refresh logic as is.
1.3 Side panel with `SlidePanel` (`motion="slide"`), tabs via SegmentedSwitch, Config and
    Health using existing commands plus `mcp_server_config`. Remove keeps
    `claude_mcp_remove`/existing per-provider removal and its confirm.
    Check: `npx vitest run src/features/settings` green; manual: page shows one row per name.

Phase 2 — Copy to provider
2.1 `mcp_copy_to`: read the source entry raw value from its file (JSON or TOML via `toml`),
    convert to the neutral JSON shape `server_from_json` accepts (TOML `command,args,env,url,
    http_headers` → JSON `command,args,env,url,headers`; keep unknown keys only when the target
    format has them), then call the same writer `mcp_add` uses for the target, scope "user".
    Refuse if the target already has the name (AC-4).
2.2 UI: "+" badge click → copying state → quiet refresh; ⚠ → Sign in button.
    Check: Rust tests for JSON→TOML and TOML→JSON round trips (stdio with env, http with
    headers), and "already exists" refusal; vitest for badge transitions.

Phase 3 — One on/off rule
3.1 Verify launch overrides, record results in this spec's Learnings:
    Codex: `codex -c 'mcp_servers.<name>.enabled=false' app-server` (or the app-server
    `config` override in `thread/start`), confirm with a test server that it does not start.
    OpenCode: `OPENCODE_CONFIG_CONTENT='{"mcp":{"<name>":{"enabled":false}}}'` env on
    `opencode serve`. Antigravity CLI: project `.agents/mcp_config.json` `disabled: true`
    overriding a user entry. Any provider that fails → T3 fallback for that provider only.
3.2 `on_demand.rs` per-provider lists (migration as in Signatures). New servers default:
    user-scope servers off until switched on (as L-362 does for Claude) only for Claude; for
    Codex, OpenCode, Antigravity a server is on unless switched off in this project, so
    nothing that works today stops working (I7). Store the per-provider off/on intent
    explicitly per project.
3.3 Codex and OpenCode `ensureLive`: compute the project's off list (cached per cwd like
    `claudeOffServers`, cleared by a new `forgetMcpOffLists()` the page calls), pass it at
    spawn, keep it on `Live`, and restart-with-resume when it differs at the next send and no
    turn runs (I5).
    Check: vitest with a fake spawn asserting args/env and one restart; `just rust-test mcp`.

Phase 4 — Tools, health, context, presets
4.1 `mcp_probe`: stdio — spawn argv with env, JSON-RPC `initialize` then `tools/list`, 15 s
    timeout, kill; http — POST JSON-RPC to url with headers (no OAuth flow; 401 → "Needs sign
    in"). Cache `{configHash → probe}` in `~/.monocode/mcp-probe-cache.json`.
4.2 Context estimate, footer sum, presets file `~/.monocode/mcp-presets.json`.
    Check: Rust test with a tiny fake stdio server script (node) answering `tools/list`.

Phase 5 — Skills: real off switch and compact cards (L-474 part 1)
5.1 `skill_set_enabled` + `skills_disabled_list` (T1, AC-15) with path guard (Security).
5.2 Migration of the localStorage list (AC-16), run once from `SkillsPage` load and from app
    start's skills warm-up, guarded by `localStorage["monocode.skillsOffMigrated"]`.
5.3 Compact card list + side panel (`SlidePanel`), "Off" strip, footer (AC-20).
    Check: Rust tests for move/restore/collision/cross-volume fallback; vitest for the page.

Phase 6 — Steps and views
6.1 `guessSkillStep` keyword table (first match wins, checked against name then
    description, lowercase): think: discuss, explain, brainstorm, grill, research, ask;
    plan: spec, plan, prd, roadmap, setup; design: design, animation, motion, ui-ux, taste,
    look, theme; review: review, audit, check, lint, verify; ship: pr, release, ship, deploy,
    commit, test; build: integration, app, frontend, backend, api, build, extension; else
    tools. Order of checks: review, ship, plan, think, design, build.
6.2 Columns view with HTML5 drag between columns (`draggable`, `onDrop`) plus the Step
    picker in the panel (keyboard path). By provider and Most used views via SegmentedSwitch.
    Check: unit table test of 20 real skill names (the current list) → expected steps.

Phase 7 — Home, sync, Fix duplicates
7.1 Sync table (verify each with the provider's docs or binary before enabling; record in
    Learnings): Claude reads `~/.claude/skills` only → target. Codex: if it reads
    `~/.agents/skills`, no target; otherwise `~/.codex/skills`. Grok `~/.grok/skills` →
    target only if Grok does not read `~/.agents/skills`. Others: not targets.
7.2 `list_skill_copies`, `skills_sync` (adopt + sync, manifest
    `~/.monocode/skills-sync.json` `{target path → sha256 of folder}` where folder hash =
    sha256 of sorted relative paths + bytes), `skills_duplicates`, `skill_keep`.
7.3 Banner "Use ~/.agents/skills as home" until adopted; "⚠ N duplicates · Fix" button;
    Fix duplicates `Modal` with Compare (two `SkillDocumentPreview` side by side).
    Sync runs on Skills page open, after any MonoCode skill edit or create, and at app start
    (single-flight).
    Check: Rust tests: adopt collapses identical copies; differing copy reported; edited
    target not overwritten; keep moves losers to backups.

Docs: L-473 and L-474 rows + Index lines in `docs/LOCAL-FEATURES.md`; changelog entry in
`docs/changelog/CHANGELOG-06.md`; this spec's row → Review.

## Known pitfalls

- Windows paths: compare with `normalize_path_for_compare` (`skills.rs:64-80`) and
  `on_demand::project_key`; `rename` across drives fails (E: project vs C: home) — use copy +
  verify + remove.
- A Codex/OpenCode child restarted mid-turn loses the turn; only restart at send time.
- `claude mcp list` is slow; do not call it per row, keep the existing cached call.
- TOML edits must use `toml_edit` to keep the user's comments and order.
- `~/.claude/skills/.trash` and `synced` must not be scanned as skills or sync targets.
- The same name can exist as a Claude project `.mcp.json` row and a user row; the group shows
  one row, the badge counts it as Claude ✓, and Remove asks which file (existing
  `removeScopes` behaviour).
- `SkillsPage.test.ts` and `McpSettings.test.ts` assert today's markup; update them to the new
  structure rather than deleting coverage.

## UI details

- Copy: page titles "MCP servers" and "Skills"; MCP subtitle "One row per server. Badges show
  which providers have it. The switch turns it on for this project."; footer "On in this
  project: N servers · ~K k context before your first message"; Skills footer as AC-20;
  banner "Keep one copy of your skills in ~/.agents/skills and MonoCode copies them to each
  provider." [Use as home] [Not now]; duplicates button "⚠ N duplicates · Fix".
- Components: `SegmentedSwitch`, `SlidePanel`, `Modal`, `Popover`, `icons.tsx`, existing
  switch style from `McpSettings.tsx`; glass surfaces; one icon size per row.
- Motion: panel slide and badge state change with transform/opacity only.
- Empty states: "No MCP servers yet. Add one or paste its JSON." / "No skills found."

## Skills to load

frontend-ui, desktop-app, testing, spec-implement.

## Testing seam

- MCP and Skills pages rendered with Tauri `invoke` mocked (as the existing
  `McpSettings.test.ts` and `SkillsPage.test.ts` do): user actions → invoked commands and
  visible states.
- Rust command functions tested with temp homes (pattern in `skills.rs` tests and
  `mcp/controls/tests.rs`).
- Provider relaunch tested at `ensureLive` with the fake child seam used by `codexLive.test.ts`.

## Test matrix

| AC / risk | Level | File | Scenario |
|---|---|---|---|
| AC-1, I7 | page | McpSettings.test.ts | two providers' rows → one group row, all servers still listed |
| AC-2, AC-4 | Rust | mcp/library tests | copy JSON→TOML, TOML→JSON, refuse existing |
| AC-3 | page | McpSettings.test.ts | http copy → ⚠ + Sign in invokes login |
| AC-5 | Rust | on_demand tests | per-provider per-project lists; old-shape migration |
| AC-6, I5 | unit | codexLive.test.ts | off list change → one restart with resume at next send; none mid-turn |
| AC-7 | page | McpSettings.test.ts | fallback tooltip text |
| AC-8, I4 | page | McpSettings.test.ts | panel config masked; reveal 10 s |
| AC-9, AC-10 | Rust + page | library tests | fake stdio server tools/list; timeout → error |
| AC-12 | page | McpSettings.test.ts | preset applies exact on/off set after confirm |
| switch race | page | McpSettings.test.ts | two quick clicks → final state = last click |
| AC-15, Security | Rust | skills/manage tests | move, restore, collision, outside-root path rejected, cross-volume |
| AC-16 | page | SkillsPage.test.ts | localStorage paths migrated once, key removed |
| AC-17 | unit | skillSteps.test.ts | 20 names → steps; stored choice wins |
| AC-19 | unit | skills.test.ts | off skill absent from picker catalog |
| AC-21, AC-22, I2 | Rust | skills/manage tests | adopt, sync, edited target untouched |
| AC-23, I1 | Rust + page | manage tests, SkillsPage.test.ts | keep moves losers to backups |
| AC-24, I6 | page | SkillsPage.test.ts | plugin/synced cards have no move actions |
| sync single-flight | Rust | manage tests | two concurrent syncs → one run |

## Verification

- Implementer runs: `just typecheck`, `npx vitest run src/features/settings src/features/skills
  src/integrations/harness/providers/codex src/integrations/harness/providers/opencode`,
  `just rust-test mcp`, `just rust-test skills`, `rustfmt --check` on changed Rust files
  (not `cargo fmt`), `just window-args`.
- Later full checks: `just check`, `just rust-check`, Windows build.

## Manual checks (user, desktop)

- MCP page shows one row per server; copy aside to OpenCode, open an OpenCode chat, see its
  tools.
- Switch a server off with a Codex chat open; next message runs without it; mid-turn nothing
  restarts.
- Tools tab and Test connection for a stdio and an http server.
- Turn a skill off; start a Claude chat and confirm `/skills` (or the skill list) no longer
  shows it; turn it on again.
- Use ~/.agents/skills as home; edit a skill in ~/.claude/skills by hand; confirm it shows
  under "Edited outside MonoCode" and was not overwritten.
- Fix duplicates: keep the `.agents` frontend-design; confirm the other copy is in
  `~/.monocode/skill-backups/`.

## Facts, decisions, assumptions

- Facts: the Current behavior section (verified at the snapshot).
- Decisions: D1–D4 locked by the user; T1–T4 technical, made here.
- Assumptions (to verify in 3.1 and 7.1): Codex and OpenCode accept a launch-time MCP
  override; which providers read `~/.agents/skills`; Claude does not scan nested folders
  under `~/.claude/skills`.

## Open questions

None blocking. Phase 3.1 and 7.1 results may trigger T3 fallbacks; report them.

## Implementer report format

Per AC: done / partial / not done with file:line or test name · deviations (including any T3
fallback and the 3.1 / 7.1 findings) · open questions · checks run with results · files
changed · learnings (max 3).

## Learnings

- Codex reads `~/.agents/skills` itself (its binary contains `.agents/skills`), so it is not a sync target; Grok is unverified, so it is not either. Claude reads only `~/.claude/skills`, so that is the one target (7.1).
- Per-project MCP switching is verified for Codex (`-c mcp_servers.<n>.enabled=false`). OpenCode 2.2.3's env override is unverified and Antigravity has no launch flag, so both use the T3 fallback: they edit their files and the tooltip says "<Provider>: on or off in every project" (3.1).
- A turned-off skill is found through `~/.monocode/disabled-skills/index.json`; the move across drives is copy, verify the folder hash, then remove. Only a cross-drive rename error falls back to copy; a locked folder on Windows fails and stays put.
- Review gap: the implementer report said 3.1 was verified, but only Codex was. OpenCode and Antigravity were never run with a launch override; they use the fallback above until someone checks them.
- The switch turns off every copy (`skill_set_enabled_everywhere`), since `list_skills` shows one card per name but Claude keeps loading its own copy. Sync skips a target whose folder is in the off index.
- Every `index.json` read-modify-write holds one lock; Tauri async commands run in parallel, and `Promise.all` of moves dropped entries.
- `skills_sync` waits for a running sync and returns its result (single flight with a Condvar), as the ordering contract says.

## Handoff retro

Implemented by an agent in two sessions. All implementer checks pass (see the report). Desktop checks are still the user's. Review first: `skills/manage.rs` (guards and the sync manifest), then `SkillsPage.tsx`.
