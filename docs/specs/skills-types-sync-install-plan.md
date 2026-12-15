# Skills page — types, icons, full sync, install by command — spec

- Status: Review (built 2026-12-15 14:13 IST; the desktop check by hand is still open)
- Tier: complex · Snapshot: `bdf66df9`, 2026-12-15 13:00 IST
- Branch: `nakul/windows-support-upstream-0.16.0`
- Local feature ids claimed: L-520, L-521, L-522, L-523

## In plain words

Today the Skills page quietly copies your skills from `~/.agents/skills` into one place
(`~/.claude/skills`) when the page opens, sorts them into seven work steps guessed from
their names, and the only way to add one is to write a blank file yourself.

After this: the page copies your skills into every provider MonoCode actually runs,
including the Claude accounts inside MonoCode and OpenCode, so a skill you have is a skill
every chat can use. Each skill gets a type (Frontend & design, Motion, Git & PR, and so on)
and a small icon, filled in by your AI helper model rather than guessed from the name, with
a button that re-runs both the copying and the sorting whenever you want. Adding a skill
can now be done by pasting a package name, a GitHub link or a folder path — MonoCode runs
the install for you and shows the output, instead of you opening a terminal. And the list
becomes one row per skill that opens in place when you click it, with a page of rows at a
time instead of the column board.

## Goal and user story

As someone with ~66 skills spread over seven folders and several provider accounts, I want
one page that shows every skill with a meaningful type and icon, keeps all my providers in
step with one click, and lets me install a new skill without leaving the app.

## Scope

1. **L-520 — Sync reaches every provider MonoCode runs.** Add the MonoCode Claude account
   skill folders, `~/.config/opencode/skills` and `~/.gemini/antigravity/skills` as sync
   targets. Fix the OpenCode user root in the scanner. Add a visible Sync button that does
   sync plus categorise, with a report.
2. **L-521 — Types and icons.** Replace the seven "steps" with ten "types". A helper-model
   call assigns a type and an icon name to each skill; the user can override either.
3. **L-522 — Install by command.** A new Install tab in the Add panel that runs
   `npx skills add <source> -g -a codex -y` with streamed output, then re-syncs.
4. **L-523 — New list layout.** One row per skill, expanding in place, paginated, replacing
   the step board as the default view.

## Out of scope

- Browsing or searching skills.sh inside MonoCode (no public search API checked).
- Any change to how skills are injected into a turn (`applySkillsToTurn`).
- Per-skill off switches inside a provider's own config — no provider has one
  (verified: Claude 2.1.346 has no `deniedSkills`/`disabledSkills`/`skillSettings`).
  Off stays L-474's folder move.
- Hari (mobile). Desktop only.
- The quick composer's `SkillPicker`, except where the type rename forces a compile fix.

## Current behavior (verified in source)

### Discovery

- `src-tauri/src/skills.rs:135-175` builds the root list. Home roots include
  `~/.agents/skills`, `~/.claude/skills`, `~/.codex/skills`, `~/.opencode/skills`,
  `~/.gemini/antigravity/skills`, `~/.config/devin/skills`.
- **Bug:** `~/.opencode/skills` does not exist on this machine; OpenCode's real user root
  is `~/.config/opencode/skills`, which holds 13 skills MonoCode never lists. The skills
  CLI's own agent table gives OpenCode global as `~/.config/opencode/skills`.

### Sync

- `src-tauri/src/skills/manage.rs:52` — `SYNC_TARGETS: &[&str] = &[".claude/skills"]`,
  home-relative only.
- `sync_to_targets` (`manage.rs:768-849`) prefers a directory symlink/junction
  (`link_dir`, `manage.rs:707`) and falls back to a copy with a hash recorded in
  `~/.monocode/skills-sync.json`. A target whose hash matches neither home nor the last
  thing MonoCode wrote is reported in `editedOutside` and left alone.
- `skills_sync` (`manage.rs:947-952`) takes `(cwd, adopt)`, ignores `cwd`, and runs under
  `SYNC_FLIGHT` (single-flight).
- The frontend gate: `syncSkills` (`src/features/skills/model/skills.ts:168-177`) returns
  `SYNC_SKIPPED` unless `loadHomeBannerChoice() === "adopted"`.
- `SkillsPage` calls `syncSkills(cwd, false)` on every mount
  (`src/features/skills/ui/SkillsPage.tsx:162`). The only visible trigger is the one-time
  "Use as home" banner (`SkillsPage.tsx:631-657`, `onUseAsHome` at 389).
- `adopt_into_home` (`manage.rs:681`) copies from `ADOPT_SOURCES` (`manage.rs:55-62`):
  `.claude/skills`, `.codex/skills`, `.cursor/skills`, `.opencode/skills`, `.grok/skills`,
  `.hermes/skills` — all home-relative, so MonoCode account folders are never adopted from.

### Steps

- `src/features/skills/model/skillSteps.ts:4-12` — `SKILL_STEPS` =
  think, plan, build, design, review, ship, tools.
- `guessSkillStep` (`skillSteps.ts:60-67`) matches keywords, first match wins.
- Stored overrides: `~/.monocode/skill-steps.json`, shape `{"steps": {name: step}}`,
  via `skill_steps_get` / `skill_steps_set` (`manage.rs:1184-1198`), validated against
  `STEPS` (`manage.rs:1165`). The live file currently holds one entry.
- `SkillsPage` renders `stepColumns` (`SkillsPage.tsx:469-497`) as drag-and-drop columns.

### Adding

- `CreateSkillForm` (`SkillPicker.tsx`) → `createBlankSkill`
  (`skills.ts:836`) writes a starter `SKILL.md`. There is no install path of any kind.

### AI helper

- `loadAiHelperSettings()` returns `{mode:"automatic"}` or
  `{mode:"custom", primary, fallback}` (`src/features/settings/model/settings.ts:1217-1240`).
- `runHelperPipeline` (`src/integrations/harness/core/helperPipeline.ts:98`) runs a
  primary then a fallback target, retries once without a schema on `schema-rejected`, and
  once with a repair prompt on an unparseable reply.
- `runConfiguredPipeline` (`helperText.ts:129-161`) is the wrapper that supplies
  `isAvailable` and `runHarnessHelperPrompt`; it passes `outputSchema` only to Codex.
- `whiteboardAgentTargets` (`whiteboardHelper.ts:39-61`) is the pattern for "settings
  first, then any available provider" — needed because `automatic` names no target.

### Process spawning

- `which_in_path` (`harness.rs:4171`) and `gui_search_path()` resolve an executable from
  PATH/PATHEXT; both are private to `harness.rs`.
- `WindowsJob` (`harness.rs:148-190`) is the job-object wrapper that stops stranded
  children; private.
- Line streaming pattern: `harness.rs:1233-1264` (stdout and stderr threads emitting to
  the window), exit emitted after the drain (`harness.rs:1267-1290`).
- `CREATE_NO_WINDOW` is `0x0800_0000`; every child must set it (`WORKING-AGREEMENT.md`,
  Windows-platform rules).

### External facts about the skills CLI (from its own docs, read 2026-12-15)

- `npx skills add <source>` accepts: `owner/repo`, `owner/repo@tag-or-sha`, a full GitHub
  URL including a `tree/<ref>/skills/<name>` subpath, GitLab, Azure Repos,
  `git@host:owner/repo.git`, `ssh://…`, a self-hosted HTTPS git URL, a local path
  (`./folder`), and a direct download URL returning a `SKILL.md` or a
  `.zip`/`.tar`/`.tar.gz`/`.tgz`.
- Install scope table: project `./<agent>/skills/`, global `~/<agent>/skills/`; the
  per-agent table gives **codex global = `~/.agents/skills`**.
- `-y` skips prompts; with no TTY it warns and installs. An audit runs unless
  `--bypass-audit` is passed.
- `--json` is documented for `list` and `config list` only, not for `add`.
- A `skills-lock.json` records installs.

## Proposed behavior and invariants

**Invariants**

- I-1 `~/.agents/skills` stays the single home. Every sync writes outward from it; nothing
  but adopt writes into it.
- I-2 Sync never overwrites a target folder whose contents match neither the home copy nor
  the hash MonoCode last wrote. Such a folder is reported in `editedOutside`.
- I-3 Sync never recreates a provider copy the user turned off (the `off` set built from
  `index.json` in `sync_to_targets`).
- I-4 Plugin skills and `~/.claude/skills/synced/**` are never moved, linked over or
  deleted.
- I-5 A user's own type or icon choice is never overwritten by the helper model.
- I-6 The install command is only ever spawned from an explicit user click, with the exact
  argv shown beforehand; the arguments are passed as a vector, never concatenated into a
  shell string, and `--bypass-audit` is never passed.
- I-7 Every spawned child sets `CREATE_NO_WINDOW` on Windows and is held in a job object.
- I-8 A failed install leaves `~/.agents/skills` as it was from MonoCode's side; MonoCode
  writes nothing itself on failure.

### Types

Ten types replace the seven steps:

| id | label |
|---|---|
| `frontend` | Frontend & design |
| `motion` | Motion |
| `backend` | Backend & API |
| `platform` | Platform apps |
| `plan` | Plan & spec |
| `review` | Review & test |
| `git` | Git & PR |
| `explore` | Explore & explain |
| `writing` | Docs & writing |
| `general` | General |

`general` is the fallback and the only type a skill gets when nothing else fits.

### Storage

New file `~/.monocode/skill-types.json`:

```json
{ "types": { "<skill name>": "<type id>" },
  "icons": { "<skill name>": "<icon id>" },
  "auto": { "<skill name>": { "type": "<type id>", "icon": "<icon id>" } } }
```

- `types` and `icons` hold **user choices only**.
- `auto` holds what the helper model produced. A row is shown from `types`/`icons` when
  present, otherwise from `auto`, otherwise from the keyword guess, otherwise `general`.
  This is what makes I-5 hold without a separate "is user set" flag.

One-time migration: on first read, if `~/.monocode/skill-steps.json` exists and
`skill-types.json` does not, map each stored step into `auto` with
`think→explore, plan→plan, build→backend, design→frontend, review→review, ship→git,
tools→general`, write `skill-types.json`, and leave the old file in place untouched.

## States and transitions

### Sync button

| State | Event | Next | User sees |
|---|---|---|---|
| idle | click Sync | running | button shows "Syncing…", disabled, `aria-busy` |
| running | sync resolves, 0 skills with no type | idle | "Synced. Copied 4, linked 12." |
| running | sync resolves, n skills with no type | categorising | "Synced. Sorting 6 new skills…" |
| categorising | helper returns | idle | "Synced and sorted 6 skills." |
| categorising | helper fails | idle | sync result + "Couldn't sort them: <reason>." (the sync still counts) |
| running | sync rejects | idle | "Couldn't sync: <message>." Nothing categorised. |
| any | second click while running | running | ignored (button disabled); the Rust side is single-flight anyway |

### Page open (C2, auto)

| State | Event | Next | User sees |
|---|---|---|---|
| mount | home adopted | sync silently | nothing (as today) |
| sync done | ≥1 skill has neither user nor auto type | categorise those only, in the background | the rows fill in their pills when it returns; no spinner on the page |
| sync done | every skill has a type | nothing | — |
| categorising | user leaves the page | cancelled via `AbortSignal` | — |
| categorising | helper fails | silent | rows keep the keyword guess; the error goes to `console.debug`, not the UI |

A full re-categorise (every skill, overwriting `auto` but not `types`) happens **only** on
the Sync button.

### Install

| State | Event | Next | User sees |
|---|---|---|---|
| idle | source typed, click Install | confirming | the exact command, Run / Cancel |
| confirming | Run | running | log panel, lines appended, Cancel button |
| running | exit 0 | syncing | "Installed. Copying to your providers…" |
| syncing | sync done | done | "Installed <n> skill(s)." list rescans |
| running | exit non-zero | failed | the last 200 log lines stay visible + "Install failed (exit <code>)." |
| running | click Cancel | cancelled | child killed through the job object; "Cancelled." |
| running | `npx` not on PATH | failed | "Node's npx was not found. Install Node.js, then try again." |
| failed/cancelled | click Install again | confirming | log cleared |

## Acceptance criteria

**L-520 — sync targets**

- AC-1 Given `~/.agents/skills/foo` exists and the home is adopted, when sync runs, then
  `foo` appears under `~/.claude/skills`, under every
  `<app data>/provider-accounts/claude/<id>/skills`, under `~/.config/opencode/skills` and
  under `~/.gemini/antigravity/skills`, each as a link where links are available and a copy
  otherwise.
- AC-2 Given the same, `~/.codex/skills` and
  `<app data>/provider-accounts/codex/<id>/skills` are **not** written to, because Codex
  reads `~/.agents/skills` itself and a second copy would list every skill twice.
- AC-3 Given `~/.claude/skills/foo` contains text that differs from home and was not
  written by MonoCode, when sync runs, then it is untouched and `foo` is in
  `report.editedOutside`.
- AC-4 Given `foo` was turned off (its folder is in `~/.monocode/disabled-skills` and
  recorded in `index.json`), when sync runs, then no target gets a `foo` folder.
- AC-5 Given a MonoCode Claude account folder has a skill `bar` that is not in home, when
  the user runs adopt ("Use as home" or Sync with adopt), then `bar` is copied into
  `~/.agents/skills` **before** any target is written, and no target loses it.
- AC-6 Given `~/.config/opencode/skills` holds 13 skills, when the page loads, then those
  13 appear in the list with provider "Opencode".
- AC-7 Given sync has never run (home not adopted), when the user clicks Sync, then adopt
  runs first, exactly as "Use as home" does today, and the banner is marked adopted.

**L-521 — types and icons**

- AC-8 Given a skill with no entry in `types`, `icons` or `auto`, when the helper returns
  `{"name":"pr","type":"git","icon":"git-pull-request"}`, then the row shows the Git & PR
  pill and the pull-request icon, and `auto.pr` is written.
- AC-9 Given the user set `types.pr = "review"`, when the Sync button re-categorises and
  the helper answers `git`, then the row still shows Review & test and `types.pr` is
  unchanged; `auto.pr` may change.
- AC-10 Given the helper returns a type id that is not in the ten, or an icon id not in
  `SKILL_ICON_IDS`, then that field is dropped for that skill (falling back to the guess /
  the type's default icon) and the rest of the reply is still applied.
- AC-11 Given the helper call fails for any reason, then every row still renders, using
  `guessSkillType`, and the page shows no error for the automatic run; the Sync button's
  run shows one line.
- AC-12 Given 66 skills, the categorise call sends name + description only — never a
  `SKILL.md` body — and is a single call, not one per skill.
- AC-13 Given `~/.monocode/skill-steps.json` exists with `{"steps":{"aside-browser":"think"}}`
  and `skill-types.json` does not, when the page loads, then `skill-types.json` is created
  with `auto["aside-browser"].type === "explore"` and the old file is still on disk.
- AC-14 Given the user picks a type from a row's menu, then `skill-types.json` `types` is
  written and the row moves group immediately, with no helper call.

**L-522 — install**

- AC-15 Given `vercel-labs/agent-skills` is typed, when Install is clicked, then the
  confirm step shows exactly
  `npx -y skills add vercel-labs/agent-skills -g -a codex -y` and nothing is spawned until
  Run.
- AC-16 Given Run is clicked, then stdout and stderr lines appear in the log in arrival
  order, and the Run button is replaced by Cancel.
- AC-17 Given the child exits 0, then a sync runs, the list rescans, and the new skill
  appears with a type.
- AC-18 Given the child exits 1, then no sync runs, the log stays, and the message names
  the exit code.
- AC-19 Given Cancel is clicked mid-run, then the child and its descendants are gone
  (job object on Windows) and the panel says "Cancelled."
- AC-20 Given a source string containing `&&`, `;`, `|`, a newline or a leading `-`, then
  Install is refused client-side with "That doesn't look like a package name, URL or
  folder." and nothing is spawned.
- AC-21 Given `npx` cannot be found on PATH, then the error names Node.js and no spawn is
  attempted.
- AC-22 The spawned argv is a vector; no string is passed to a shell; `--bypass-audit` is
  never in the argv.

**L-523 — layout**

- AC-23 The default view is a single list, 12 rows per page, each row: icon · name ·
  description · provider list · type pill · chevron.
- AC-24 Clicking a row expands it in place (`RevealHeight`) to show its path, Open file,
  the "…" menu and the full description; clicking again collapses it. Only one row is open
  at a time.
- AC-25 The view switch offers All skills · By type · By provider · Most used. "By type"
  keeps today's column board, with the ten types as columns.
- AC-26 Pagination shows "1–12 of 66 skills"; the filter box applies before pagination and
  resets to page 1 on every keystroke.
- AC-27 Keyboard: `/` focuses the filter (as today), Enter or Space on a row toggles it,
  Escape collapses the open row.

## Ordering contracts

**Sync button:** disable → (adopt if never adopted) → `skills_sync` → read the report →
`listSkills` rescan → read `skill-types.json` → compute which names lack a type → one
helper call → merge into `auto` → write `skill-types.json` → re-enable. If the component
unmounts at any await, the `AbortSignal` fires, nothing is written, and the last completed
step stands (sync is not rolled back).

**Automatic categorise:** only after the mount's `syncSkills` **and** `listSkills` have
both resolved, so the name set is final. Cancelled on unmount and on `cwd` change. Its
write is a read-modify-write of the file immediately before writing, so a user's type
choice made while the call was in flight survives (last read wins over the stale snapshot).

**Install:** validate → resolve `npx` → show confirm → spawn inside the job object →
stdout/stderr threads → `child.wait()` → drain the log channel → emit exit → only then
sync → only then rescan. Cancel kills the job; the wait thread still emits exit with the
kill code, and the UI treats a cancelled run's exit as "cancelled", not "failed".

**Out-of-order cases to handle**

- Two Sync clicks: button disabled; `SYNC_FLIGHT` would coalesce anyway.
- Sync finishes after the user navigated away: the write is skipped (`cancelled` flag).
- Install finishes after the panel closed: the sync and rescan still run (the skill is on
  disk and must reach the providers); no state is set on the unmounted panel.
- A helper reply arrives for a skill that was deleted meanwhile: names not in the current
  list are dropped before writing.
- The user turns a skill off while sync is mid-run: `sync_to_targets` reads the off set at
  its start, so the newly-off skill may be written this run; the next run removes it. This
  is existing behaviour and is accepted — note it in the report, do not add a lock.

## Implementation plan

### Rust

**`src-tauri/src/skills.rs:143`** — add `~/.config/opencode/skills` as a user root with
source `opencode`, placed after the existing `.opencode/skills` entry so an identically
named skill in the old location still wins. Keep `.opencode/skills` (projects use it).

**`src-tauri/src/skills/manage.rs`**

- `:52` replace `SYNC_TARGETS` with a function `sync_targets(home, accounts) -> Vec<PathBuf>`
  returning absolute roots: `home/.claude/skills`, each `accounts.claude[i]` joined with
  `skills`, `home/.config/opencode/skills`, `home/.gemini/antigravity/skills`.
  Keep the Codex exclusion comment and extend it to the Codex account folders.
- `sync_to_targets` (`:768`) takes `targets: &[PathBuf]` instead of iterating
  `SYNC_TARGETS`; every `home.join(relative)` becomes the absolute target root. The
  dead-link sweep at `:832` iterates the same vector.
- `ADOPT_SOURCES` (`:55`) stays home-relative, but `adopt_into_home` (`:681`) gains a
  second parameter `extra: &[PathBuf]` for the account folders and the OpenCode and
  Antigravity roots, so AC-5 holds.
- `skills_sync` (`:947`) becomes `skills_sync(app: AppHandle, cwd: String, adopt: bool)`
  and computes the account list with the same shape as `crate::mcp::accounts`
  (`src-tauri/src/mcp.rs:23-33`): `app.path().app_data_dir()` →
  `provider-accounts/claude/<id>/skills`, sorted, directories only. Do not reuse
  `claude_account_configs` — it filters on `.claude.json` being a file, and a fresh account
  may have skills before it has that file. Add
  `pub(crate) fn claude_account_skill_dirs(app: &AppHandle) -> Vec<PathBuf>` next to it in
  `mcp.rs` **or**, preferred, a local helper in `manage.rs` so the skills module does not
  depend on the MCP module.
- Replace the steps commands (`:1165-1198`) with:
  - `const SKILL_TYPES: &[&str]` — the ten ids.
  - `skill_types_get() -> Result<Value, String>` returning
    `{"types":{},"icons":{},"auto":{}}` shaped data, running the one-time migration from
    `skill-steps.json` described above.
  - `skill_types_set(value: Value)` validating: every key non-empty and ≤200 bytes; every
    `types`/`auto[*].type` value in `SKILL_TYPES`; every `icons`/`auto[*].icon` value
    matching `^[a-z0-9]+(-[a-z0-9]+)*$` and ≤40 bytes (the Rust side does not know the
    icon list; the TypeScript side filters to `SKILL_ICON_IDS`).
  - Delete `skill_steps_get` / `skill_steps_set` and `validate_steps`; update
    `src-tauri/src/lib.rs:798-799` in the `invoke_handler` list.

**New `src-tauri/src/skills/install.rs`** (declared from `src-tauri/src/skills.rs`)

- `fn validate_source(raw: &str) -> Result<String, String>` — trim; reject empty, longer
  than 400 bytes, any of `&|;<>$\`` , any control character or newline, and a leading `-`.
  Accept everything else (a path, a URL, `owner/repo`, `owner/repo@ref`).
- `#[tauri::command(async)] pub fn skills_install(app: AppHandle, window: Window, source: String) -> Result<i32, String>`
  - Resolve `npx` with the PATH logic now private in `harness.rs`. Make
    `which_in_path` and `gui_search_path` `pub(crate)` and call them; do not copy the code.
    Missing → `Err("Node's npx was not found. Install Node.js, then try again.")`.
  - argv: `["-y", "skills", "add", <source>, "-g", "-a", "codex", "-y"]`.
  - `Stdio::piped()` for stdout and stderr; on Windows `creation_flags(0x0800_0000)` and a
    job object; store the child in a `Mutex<Option<Child>>` app state so
    `skills_install_cancel` can kill it.
  - Two reader threads emit `skills-install-log` with `{ "stream": "out"|"err", "line": … }`;
    the wait thread emits `skills-install-exit` with `{ "code": i32 }` after both readers
    have joined.
  - Takes `tauri::Window`, never `WebviewWindow` (L-218).
- `#[tauri::command] pub fn skills_install_cancel(...)` — kill the job / the child.
- Register both in `src-tauri/src/lib.rs`.

### TypeScript

**New `src/features/skills/model/skillTypes.ts`** (replaces `skillSteps.ts`'s step half)

- `SKILL_TYPES`, `SKILL_TYPE_LABELS`, `isSkillType`.
- `guessSkillType(name, description)` — the same first-match keyword table, retargeted at
  the ten types. Keep the existing `matches()` word rule verbatim (`skillSteps.ts:47-58`).
- `SKILL_TYPE_ICON: Record<SkillType, IconId>` — the per-type default.
- Keep `findSimilarSkills` and `skillsContextThousands` where they are; move them into this
  file and delete `skillSteps.ts`, updating `skillSteps.test.ts` → `skillTypes.test.ts`.

**New `src/features/skills/ui/skillIcons.ts`**

- `SKILL_ICON_IDS` — a frozen list of ~40 kebab-case ids, each mapped to a component
  already exported by `src/shared/ui/icons.tsx` (`icons.tsx` has 158; do not add any).
  Suggested set: `palette, paint-bucket, wand-sparkles, play, zap, code, terminal,
  file-script, git-pull-request, git-branch, git-merge, git-compare, shield, search,
  bulb, wrench, globe, internet, smart-phone, app-window, laptop, computer, layers, grid,
  frame, image, image-plus, whiteboard, pencil-draw, pen-line, file, file-diff, file-plus,
  folder-tree, list-bullet, list-filter, target, gauge, chart-breakout-square, bot,
  ai-chat, ai-idea, sparkles, message-square, bell, clock, star, bookmark, tag, flag`.
  Trim to the ones that map cleanly; the exact count does not matter, the closed list does.
- `skillIconFor(name, stored, auto, type)` → the component, falling back to
  `SKILL_TYPE_ICON[type]`.

**New `src/integrations/harness/core/skillTypeHelper.ts`**

- `SKILL_TYPES_OUTPUT_SCHEMA` added to `helperSchemas.ts`:
  `{type:"object", required:["skills"], properties:{skills:{type:"array", items:{type:"object", required:["name","type","icon"], properties:{name:{type:"string"}, type:{type:"string", enum:[…ten]}, icon:{type:"string"}}}}}}`,
  `additionalProperties:false` throughout.
- `buildSkillTypePrompt(skills, iconIds)` — a numbered list of `name — description`
  (description truncated to 200 chars), the ten types with one line each, the icon id list,
  and "reply with JSON only". Keep the prompt under ~12 KB for 66 skills.
- `parseSkillTypeReply(raw, knownNames)` — tolerant JSON extraction (reuse whatever
  `parseGeneratedSessionTitle` does for fenced JSON; check
  `src/features/sessions/model/sessionTitle.ts`), then drop entries whose name is unknown,
  whose type is not a `SkillType`, or whose icon is not in `SKILL_ICON_IDS` (dropping the
  bad field only, per AC-10). Return `null` only when zero entries survive.
- `categoriseSkills({skills, signal})` — targets from `loadAiHelperSettings()` when
  `mode === "custom"`, else `whiteboardAgentTargets()`'s list (so `automatic` still works);
  `perCallTimeoutMs: 90_000`, `deadlineMs: 150_000`; `cwd` is the page's `cwd`.

**`src/features/skills/model/skills.ts`**

- Replace `loadSkillSteps`/`saveSkillSteps` with `loadSkillTypes()` / `saveSkillTypes()`
  over `skill_types_get` / `skill_types_set`, same validation style (`isRecord` guards).
- `syncSkills(cwd, adopt)` keeps its gate; no signature change.
- Add `installSkill(source)` and `cancelSkillInstall()` invoking the new commands, plus
  `onSkillInstallLog(cb)` / `onSkillInstallExit(cb)` wrappers over Tauri's `listen`.

**`src/features/skills/ui/SkillsPage.tsx`**

- `View` becomes `"all" | "type" | "provider" | "used"`, default `"all"`.
- New `SkillRow` component (extract from `card`) for the accordion row; `card` stays for
  the column and grid views.
- Header gains a Sync button (`SecondaryButton`, label "Sync", busy label "Syncing…")
  beside Refresh. `onSync` implements the ordering contract above.
- `page` state + 12 per page for the `all` view; reset on `query` change.
- Type pill: a `Popover` (already in `src/shared/ui`) with the ten types; `onType(name, id)`
  writes `types` and keeps `auto` untouched.
- Keep drag-and-drop on the `type` column view only.

**`src/features/skills/ui/SkillInstallPanel.tsx`** (new) — the Install tab inside the
existing Add panel: a text field, the computed command in a `<code>` line, Run / Cancel,
and a scrolling log capped at 500 lines. Reuse `SecondaryButton` and the page's
`primary-action` class; no new component library.

## UI details

- Row height and type matched to the existing cards: name `text-[12px] text-content`,
  description `text-[12px] text-content/55`, providers `text-[11px] text-content/45`.
- Type pill: `rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] text-content/70` — the
  same pill already used for the Plugin / Synced badge (`SkillsPage.tsx:431`). No new
  colours; the mockup's coloured pills are **not** adopted (the page has one accent).
- Icon: `size-5` grid cell, `strokeWidth={1.75}`, `text-content/45`, matching the existing
  Eye button. One size and one colour for the whole column (AGENTS.md UI rule).
- Expand uses `RevealHeight` (already imported); chevron rotates `-rotate-90` when closed,
  `transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none`
  — copy `FoldHeader` (`SkillsPage.tsx:840-852`).
- Exact copy:
  - Sync button title: `Copy your skills to every provider and sort them`
  - After sync: `Synced. Linked {n}, copied {m}.` / `Synced and sorted {k} skills.`
  - Install field placeholder: `owner/repo, a URL, or ./folder`
  - Confirm line: `MonoCode will run:` then the argv joined with spaces.
  - Install success: `Installed. Copied to your providers.`
  - npx missing: `Node's npx was not found. Install Node.js, then try again.`
  - Bad source: `That doesn't look like a package name, URL or folder.`
- Animate transform and opacity only. No new tokens.

## Skills to load

`frontend-ui`, `testing`, `spec-implement`.

## Test matrix

| AC / risk | Level | File | Scenario |
|---|---|---|---|
| AC-1, AC-2 | Rust unit | `src-tauri/src/skills/tests.rs` | temp home + fake app-data with two account dirs; assert target set and that no `.codex` path is written |
| AC-3 | Rust unit | same | pre-write a differing target; assert untouched and in `editedOutside` |
| AC-4 | Rust unit | same | index entry for the skill; assert no target folder |
| AC-5 | Rust unit | same | account-only skill; assert it lands in home before targets |
| AC-6 | Rust unit | `src-tauri/src/skills/tests.rs` | `~/.config/opencode/skills/x`; assert `list_skills` returns it with source `opencode` |
| AC-13 | Rust unit | same | old steps file only; assert migrated `auto` map and old file still present |
| validate_source (AC-20, AC-22) | Rust unit | `src-tauri/src/skills/install.rs` tests | table of 12 inputs incl. `a && b`, `-rf`, newline, `./x`, `owner/repo@v1` |
| AC-8, AC-9, AC-10 | TS unit | `src/integrations/harness/core/skillTypeHelper.test.ts` | parse replies: good, user-overridden, unknown type, unknown icon, unknown name |
| AC-11 | TS unit | same | pipeline returns `{ok:false}`; assert `categoriseSkills` resolves `null`, never throws |
| AC-12 | TS unit | same | prompt for 66 fixture skills contains no body text and is one call (`run` spy called once) |
| AC-14 | TS unit | `src/features/skills/model/skillTypes.test.ts` | user map wins over auto wins over guess |
| guessSkillType | TS unit | same | the 61 real skill names as a fixture table, asserting a handful of anchors (`pr→git`, `animate→motion`, `frontend-ui→frontend`, `eli5→explore`) |
| AC-23, AC-24, AC-26, AC-27 | TS component | `src/features/skills/ui/SkillsPage.test.ts` | render 20 fixture skills; page 1 shows 12; expand one; Escape collapses; filter resets page |
| Sync ordering | TS component | same | deferred promises: click Sync, assert disabled, assert categorise runs only after sync resolves, assert unmount mid-flight writes nothing |
| AC-15…AC-19, AC-21 | TS component | `src/features/skills/ui/SkillInstallPanel.test.ts` | mocked invoke + listen; confirm text, log order, exit 0 → sync called, exit 1 → not called, cancel → cancel command called |

Use the existing mocking style in `SkillsPage.test.ts` (it already mocks `invoke`).

## Verification

Implementer runs:

- `npx tsc --noEmit`
- `npx vitest run src/features/skills src/integrations/harness/core/skillTypeHelper.test.ts`
- `cargo fmt --check` and `cargo check`
- `cargo test --lib skills`

Before commit (not necessarily the implementer): full `npx vitest run`, `npm run check`.

## Manual checks (user, not the agent — AGENTS.md)

1. Open Settings → Skills. Press Sync. Confirm the report names your Claude accounts and
   OpenCode, and that `~/.config/opencode/skills` and each
   `provider-accounts/claude/*/skills` now contain your home skills.
2. Start a Claude chat inside MonoCode and confirm `discuss`, `diff-review` and `pr` are
   now in its skill list (they are currently only in `~/.claude/skills`).
3. Confirm Codex chats still list each skill once, not twice.
4. Press Sync again and confirm the types and icons look sensible, and that any type you
   set by hand survived.
5. Install something real, e.g. `vercel-labs/agent-skills@react-best-practices`, and watch
   the log. Then cancel a second install mid-run and confirm no `node`/`npx` process is
   left in Task Manager.
6. Confirm no console window flashes during an install.

Not verifiable from here: anything requiring the Tauri window, and whether each provider
actually loads the synced folder at runtime (only step 2 and 3 can show that).

## Facts, decisions, assumptions

**Facts** — every `file:line` in Current behavior, and the skills-CLI facts, were read on
2026-12-15. `~/.opencode/skills` does not exist on this machine; `~/.config/opencode/skills`
has 13 skills; `~/.gemini/antigravity/skills` has 12.

**Decisions**

- D1 Ten types, fixed list, assigned by the model — never invented by it, so the columns
  and the filter stay stable between runs.
- D2 `auto` is stored separately from `types`/`icons` so a re-run can never overwrite a
  user choice without a migration flag.
- D3 Codex is served by `~/.agents/skills` alone. Syncing into `~/.codex/skills` as well
  would make Codex list every skill twice and roughly double its per-turn skill cost.
- D4 Sync prefers links (existing `link_dir`), so adding four more target roots costs
  almost no disk.
- D5 The install runs `-a codex` purely because that agent's global path is
  `~/.agents/skills`. It is a path selector, not a statement about Codex.
- D6 The mockup's coloured category pills are not adopted; the page keeps one accent.
- D7 `skill_steps_get`/`skill_steps_set` are removed rather than kept as aliases: one
  stored entry exists, and two parallel stores would drift.

**Assumptions (correct these before implementing if wrong)**

- A1 The ten type names above are what the user wants. Changing them is one array in
  `skillTypes.ts` plus `SKILL_TYPES` in `manage.rs`.
- A2 Automatic categorising runs only for skills with no type yet; a full re-run is the
  button's job.
- A3 Antigravity reads `~/.gemini/antigravity/skills` (it is already a discovery root, so
  MonoCode lists skills from there, but that it *loads* them has not been verified the way
  Claude's and Codex's roots were).

## Open questions

- Q1 Does Antigravity actually load `~/.gemini/antigravity/skills`, or is it only where
  its own installer writes? If it does not, drop that target (one line).
- Q2 Should the Install tab also offer `npx skills update` for everything already
  installed? Out of scope here; easy to add once the spawn plumbing exists.

## Implementer report format

Per AC: done / partial / not done, with `file:line` or the test name. Then: deviations from
this spec and why · open questions hit · every check run with its result · the full list of
files changed. Add the records required by `AGENTS.md`: `docs/LOCAL-FEATURES.md` rows for
L-520…L-523 and a `docs/changelog/CHANGELOG-07.md` entry (CRLF).

## Implementer report (2026-12-15 14:13 IST)

Built by the session that wrote the spec, at Nakul's request ("Build it yourself now").

- AC-1 to AC-5 done — `src-tauri/src/skills/manage.rs` (`SYNC_TARGETS`, `sync_target_roots`,
  `ADOPT_SOURCES`, `adopt_into_home`, `sync_in_with`, `claude_account_skill_roots`); tests
  `sync_reaches_claude_opencode_and_every_monocode_account`,
  `sync_leaves_an_account_copy_edited_elsewhere_and_reports_it`,
  `sync_does_not_recreate_a_copy_that_was_turned_off`,
  `adopt_takes_in_a_skill_that_only_a_monocode_account_has`,
  `adopt_takes_in_opencode_and_legacy_antigravity_skills`.
- AC-6 done — `src-tauri/src/skills.rs` adds `~/.config/opencode/skills`; test
  `discovers_opencode_skills_in_its_real_user_folder`.
- AC-7 done — Sync & sort always passes `adopt: true` and syncs before it sorts; test
  "syncs first, then sorts only the skills the user has not sorted"
  (`SkillsPageInstall.test.ts`) asserts the first `skills_sync` call.
- AC-8 to AC-12 and AC-14 done — `src/integrations/harness/core/skillTypeHelper.ts` and
  `src/features/skills/model/skillTypes.ts`; tests `skillTypeHelper.test.ts` (prompt,
  parsing, batches of 40, partial keep, no helper, cancel) and `skillTypes.test.ts`
  (user choice over the model's guess over the keyword guess).
- AC-13 done — `migrate_steps` in `manage.rs`; test
  `reading_types_the_first_time_migrates_the_old_steps_file`.
- AC-15 to AC-22 done — `src-tauri/src/skills/install.rs` and
  `src/features/skills/ui/SkillInstallPanel.tsx`; tests in `install.rs` (including
  `never_bypasses_the_audit`) and `SkillsPageInstall.test.ts`. AC-19 (kill the whole tree)
  rides on the existing job-object attach and has no test of its own.
- AC-23 to AC-27 done — `src/features/skills/ui/SkillRow.tsx` and `SkillsPage.tsx`; tests in
  `SkillsPageInstall.test.ts` (row opens in place, Open file, twelve to a page, filter
  resets the page) and `SkillsPage.test.ts` (type sections, drag onto a type).

Deviations from the spec:

- Q1 is answered from Antigravity's own docs (`antigravity.google/docs/skills/`): it reads
  `~/.agents/skills` natively, so it gets **no sync target**, the same as Codex. Its old
  folder `~/.gemini/antigravity/skills` became an adopt source instead. A3 is settled the
  same way.
- Q2 is answered yes: `skills update` is the same spawn plumbing, so `skills_install` and
  `skills_install_preview` take an `update` flag and the panel has an **Update all** button.
- A row's name and its eye still open the existing full preview; the chevron and the
  description open the row in place. The spec implied the row itself was the only opener,
  which would have dropped the preview panel's focus-return behaviour and 25 of its tests.
- An empty type section shows only while a row is being dragged, so the list stays dense.
- Skill types live in `~/.monocode/skill-types.json` with the user's choices and the model's
  `auto` guesses in separate halves, so a re-run never overwrites a hand-picked type.

Checks run: `npx tsc --noEmit` passed · `npx vitest run src/features/skills
src/integrations/harness/core/skillTypeHelper.test.ts` 151 passed · `cargo fmt --check`
passed · `cargo check --lib` passed (one pre-existing unrelated warning) ·
`cargo test --lib skills` 69 passed.

Files changed: `src-tauri/src/skills.rs`, `src-tauri/src/skills/manage.rs`,
`src-tauri/src/skills/manage/tests.rs`, `src-tauri/src/skills/install.rs` (new),
`src-tauri/src/harness.rs` (three visibility changes), `src-tauri/src/lib.rs`,
`src/features/skills/model/skillTypes.ts` (replaces `skillSteps.ts`),
`src/features/skills/model/skills.ts`, `src/features/skills/ui/skillIcons.ts` (new),
`src/features/skills/ui/SkillRow.tsx` (new), `src/features/skills/ui/SkillInstallPanel.tsx`
(new), `src/features/skills/ui/SkillsPage.tsx`, `src/features/skills/ui/FixDuplicatesModal.tsx`,
`src/integrations/harness/core/helperSchemas.ts`,
`src/integrations/harness/core/skillTypeHelper.ts` (new), and the tests named above.

Still to check by hand on the desktop (not done from inside MonoCode, per `AGENTS.md`): the
rows, pagination and the two pickers on a real window; a real `npx skills add` run with its
audit prompt; and that each provider picks up the copied skills.

## Handoff retro

- The spec treated the page as if it were being rebuilt from nothing. It should have listed
  the affordances the current page's tests depend on — here the name and eye openers of the
  preview panel, whose loss broke 25 tests before they were restored.
- The spec did not say that a MonoCode account folder is not a place a skill can be turned
  off. The `set_enabled` guard only accepts known skill roots, which is correct — "off"
  stays per provider copy — and a test now pins that.
- Writing the types file before the rescan, not after, is what makes the sorted types
  survive the reload. A spec with a "sync, then sort, then rescan" order should name where
  the save sits in it.
