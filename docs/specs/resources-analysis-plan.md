# Progress — Resources: AI analysis, `resources.*` actions, shortcuts, Skills Inactive tab (L-534 to L-538)

- Tier: complex · Branch: `nakul/windows-support-upstream-0.16.0` · Base commit: `53e165e8`, 2026-12-16
- Built in the same session that wrote it (decisions locked in chat: 1A, 2A, 3A, 4A).

## Idea

In plain words: every saved item can get a short AI write-up (what it is, highlights, why it was
probably saved, when it is useful, price and free tier for products, components for UI kits). It
runs in the background one item at a time, shows "1 of 29" while it works, and is saved inside the
item itself, so search finds it. Any chat can search, read, save and update Resources with
`/resources`, and Aside can too. The save chord moves into Keybindings, a new chord attaches a
resource in the composer, and each item's source link can be edited. The Prompts tab shows only
prompts saved into Resources. On the Skills page, skills that are only in the library go to an
Inactive tab at the far right.

## Research

- Pattern to copy for hidden runs: `src/app/hooks/useMonoHabits.ts` (ephemeral session,
  `submitWithSettlement`, poll and timeout, remove afterwards; one owner per window).
- Pattern for chat access: `/whiteboard` in `src/features/sessions/model/operatorCommand.ts` and the
  app context in `src/app/App.tsx` (`whiteboardToolContext`).
- App actions: `FIELDS` and `handleAgentApp` in `src/features/agent-app/model/agentApp.ts`;
  `APP_ACTIONS` in `src-tauri/src/control_cli.rs`; labels in `monocodeToolCall.ts`.
- Global chord: `tauri-plugin-global-shortcut` parses both `Ctrl+Alt+L` and `Control+Option+KeyL`
  (`parse_capture_shortcut`, `resource_library.rs`); the Share bar row (`SHARE_BAR_COMMAND`,
  settings.ts) shows how a global chord sits in the Keybindings table.
- Skills library: `~/.agents/skills` (`library_dir`, `src-tauri/src/skills/manage.rs`). Claude and
  OpenCode get copies (`SWITCHABLE`); Codex and Antigravity read the library itself.

## Plan

1. Model: `ResourceAnalysis` on `ResourceItem` (`analysis?`), parsed in `parseResourceItem`, searched
   in `haystack`, included in `resourceAttachmentText`. New source `agent` ("AI agent").
   `saveResource` keeps the stored analysis unless `{ analysis: true }` is passed, so the detail
   view's debounced save never wipes a result the runner just wrote.
2. Store: `linkedResources()` stops mirroring saved prompts; the Saved prompts source is hidden.
3. Actions `resources.search {query, type?, limit?}`, `resources.read {id}`, `resources.save {url?,
   text?, title?, type?, note?, tags?, files?, imageUrl?, sourceUrl?}`, `resources.update {id,
   title?, url?, description?, tags?, note?, analysis?}` through `host.resources`. A hidden analysis
   run (`host.resourceRunItem(id)`) may use `resources.*` only, on its own item.
   (Replaced by L-583: the run has no app access, it replies and the app saves.)
4. `/resources` composer command: grants app access like `/whiteboard` and adds a short
   resources context. The operator context mentions `resources.*`.
5. Analysis queue (`resourceAnalysis.ts`): in-memory queue and state (`idle | running`, `done of
   total`, current id, per-item queued/running), `enqueue(ids)`, `stop()`. Runner hook
   `useResourceAnalysis` in App.tsx runs one item at a time in a hidden session (harness and model
   from settings, default `claude`), prompt starts with `/resources`, timeout 6 min working time.
   After the turn: when the item has no fresh `done` analysis, it is marked `failed` with a reason.
   Stop: the item in progress goes back to its previous state; the queue empties.
6. Settings (`resourceSettings.ts` → `analysis`): harness, model, `when` (`manual | schedule |
   idle`), times (up to three), idle minutes (default 10), `scope` (`missing | types`), types,
   `autoNew` (off). Scheduler ticks every minute in the owner window: schedule → `duePushTime` on
   the times; idle → no busy chat for N minutes; both queue items without a done analysis in scope.
7. UI: card status (spinner while running, a small check when done, a dot when failed); detail
   Analysis section (status, the write-up, Analyse / Analyse again); editable Source link field;
   view: Select mode (tick cards, Analyse N), Analyse button with "Analysing 1 of 29" and Stop, a
   "Not analysed" filter. Settings → Resources: "AI analysis" group.
8. Keybindings: `App: Save to Resources` (global, from resource settings, edited like the Share
   bar) and `Composer: Attach Resource` (Ctrl+Alt+E, opens the Resources panel).
9. Skills: a right-most Inactive tab (amber label) listing library-only skills (no Claude or
   OpenCode copy, not a project skill) and skills turned off (the old Off section).

## Todos

- [x] Spec
- [x] Model, store, save option, `agent` source
- [x] Actions + CLI + labels + `/resources` + contexts
- [x] Queue, runner, settings, scheduler
- [x] Resources UI (card, detail, view, settings)
- [x] Keybindings rows
- [x] Skills Inactive tab
- [x] Tests, checks, records

## Issues and fixes

- Existing Skills tests used library skills with no provider copy, which now land in Inactive;
  the fixtures got a Claude copy (the synced state) or open the Inactive tab first.
- Two new settings rows (provider, item types) needed Settings search entries
  (`resources-analysis-provider`, `resources-analysis-types`).
- `consumeOperatorCommand` gained `resources`, so its test expectations were updated.

## Learnings

- "Library-only" is judged from `list_skill_copies`, which follows junctions, so a provider folder
  linked to the library counts as a copy. Claude's per-account folders are not in that scan;
  a skill copied only there would show as Inactive until the next sync.
- The analysis queue lives in memory in the window that runs it; results live in `item.json`,
  so a restart loses only the queue, not finished write-ups.

## Manual desktop checks (for the owner; not run from MonoCode)

1. Settings → Keybindings: "App: Save to Resources" shows Ctrl+Alt+L; change it, copy a link in
   another app, press the new chord → saved. A clash shows "Already used by …".
2. In a chat composer press Ctrl+Alt+E → the Resources panel opens; it is listed in Keybindings.
3. Resources → open an item → edit Source link → reopen: kept.
4. Resources → Prompts tab shows only prompts saved into Resources.
5. Resources → Analyse (toolbar) → "Analysing 1 of N" with a spinner; leave the page and come
   back: still running; Stop: the current item returns to not analysed.
6. A finished item: check on its card; detail shows the write-up; searching a word from the
   write-up finds it.
7. Select mode: tick 3 cards → Analyse 3.
8. Settings → Resources → AI analysis: provider, model, when (Manual / At set times / When idle),
   which items, "Analyse new saves" switch.
9. In any chat: `/resources find tailwind component libraries` → the agent lists matches;
   in Aside the same text works.
10. Skills → a skill that is only in `~/.agents/skills` (no Claude Code or OpenCode copy) and
    any turned-off skill show under the amber Inactive tab, not in All or a type tab; Turn on
    there puts a turned-off one back; switching on Claude from a library-only row moves it out.

## Done

2026-12-16: built. tsc clean; vitest on resources, settings, sessions, agent-app, skills, shared
ui and the new tests: 178 files pass; cargo check and `cargo test --lib` (1110 pass, the 2 known
macOS path tests fail as before). Desktop checks above are for the owner.
