# Changelog 06 — MonoCode Windows fork

## 2026-12-02 10:58 IST — Release 0.16.0-local82
- Type: chore
- Why: user asked to fix the failed local-81 release and release all new changes.
- What: version 0.16.0-local82, carrying the Hari Share build fix (local-81's phone build failed on it), L-437–L-442 (Tasks mode, overview Tasks and Notes tabs, Send as task, Go on, Interactive Claude task list, bookmarks and pinned strip), L-443 look experiments and L-444 Hari Computer loader.
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 60d6e33b (48caaa30, cec1d88c, 60d6e33b)
- Verified: desktop tsc ✅ full vitest 8561 ✅ cargo check ✅ | Hari tsc ✅ eslint ✅ vitest 452 ✅ android JS bundle ✅ | manual: checklists in the entries below

## 2026-12-02 10:52 IST — Hari Computer loader; Share build fix; reuse review (L-444, L-433, L-440, L-442, L-443)
- Type: fix
- What: (1) Hari's Computer tab shows the swaying-feather loader until the first check of the computer answers, so the tiles no longer flash before Wake computer replaces them. (2) Hari's Share copy-words code had a line break typed inside a string, which stopped the release-81 phone build; fixed. (3) Reuse pass: the pinned strip now uses the shared glass backdrop instead of its own solid card; Go on and Send as task chips use the Tasks mode colours (readable in light theme too) and the composer's chip border; the slideshow's Choose folder uses the shared SecondaryButton.
- Why: user asked for the loader, the failed local-81 release to be fixed, and new UI to reuse existing components and style.
- Files: [ComputerControl.tsx](../../mobile/src/features/pc/ComputerControl.tsx), [SharePanel.tsx](../../mobile/src/features/share/SharePanel.tsx) (`shareWords`), [PinnedStrip.tsx](../../src/features/sessions/ui/PinnedStrip.tsx), [Composer.tsx](../../src/features/sessions/ui/Composer.tsx) (Go on, Send as task), [SettingsView.tsx](../../src/features/settings/ui/SettingsView.tsx) (`SlideshowSettingsRow`)
- Commit: 48caaa30, cec1d88c, 60d6e33b
- Verified: desktop tsc ✅ vitest (sessions + settings 2599) ✅ | Hari tsc ✅ eslint ✅ vitest 452 ✅ (`tests/mobile/watchFrames.test.ts` is listed but missing, pre-existing) `expo export --platform android` ✅ | manual: Computer tab with the computer on and off; pinned strip and Go on chips in light and dark

## 2026-12-02 10:24 IST — Look experiments (L-443)
- Type: feature
- What: Settings → Experimentation gains 13 look switches, all off by default: wallpaper drift, wallpaper slideshow from a folder, chat mood glow (working, done, error), project colour, a light round the composer while the agent works, red/green prompt ticks, grain texture, cursor light, streamed words easing in from a blur, finish moments (composer ripple, task-completed glow, Go on summary card), accent colour from the wallpaper, sidebars dimming while a long prompt is written, and classic Windows blur (the older blur-behind, which still works where the Windows 11 backdrop stopped drawing).
- Why: try look ideas before choosing which to keep; fix the missing background blur on this PC with a small switch.
- Files: [lookExperimentFlags.ts](src/features/settings/model/lookExperimentFlags.ts), [lookExperiments.ts](src/features/settings/model/lookExperiments.ts), [wallpaperColour.ts](src/features/settings/model/wallpaperColour.ts), [turnMood.ts](src/features/sessions/model/turnMood.ts), [SessionPane.tsx](src/features/sessions/ui/SessionPane.tsx), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [index.css](src/styles/index.css), [window.rs](src-tauri/src/window.rs)
- Commit: uncommitted
- Spec: [look-experiments-plan.md](../specs/look-experiments-plan.md)
- Verified: tsc ✅ vitest ✅ (812 files) cargo check ✅ | manual: see the spec checklist

## 2026-12-02 03:20 IST — Bookmarked blocks and a pinned strip (L-442)
- Type: feature
- What: tables, lists, code blocks and images in a reply have a Bookmark button; the Bookmarks tab shows each kind with a pin toggle; pinned bookmarks sit in a strip at the top of the chat with wheel, dots, hover or click to open, and Copy.
- Why: reference content a long chat produced stays at hand without scrolling.
- Files: [PinnedStrip.tsx](src/features/sessions/ui/PinnedStrip.tsx), [BlockActions.tsx](src/features/sessions/ui/BlockActions.tsx), [sessionPanel.ts](src/features/sessions/model/sessionPanel.ts)
- Commit: uncommitted
- Verified: tsc ✅ vitest ✅ | manual: see the spec checklist

## 2026-12-02 03:20 IST — Go on (L-440)
- Type: feature
- What: in Tasks mode a Go on toggle with a cap (default 5) sends the chat's To do tasks one after another, ends on no tasks, the cap, Stop, an error, a usage limit or switching off, and writes a summary line.
- Why: the user wants a list of tasks worked through without sending each by hand.
- Files: [goOn.ts](src/features/tasks/goOn.ts), [App.tsx](src/app/App.tsx), [Composer.tsx](src/features/sessions/ui/Composer.tsx)
- Commit: uncommitted
- Verified: tsc ✅ vitest ✅ | manual: see the spec checklist

## 2026-12-02 03:20 IST — Send as task (L-439)
- Type: feature
- What: a Send as task button saves the draft (and its images) as a To do task of this chat, or as a subtask.
- Why: capture work from the composer without sending it to the agent.
- Files: [sendAsTask.ts](src/features/tasks/sendAsTask.ts), [Composer.tsx](src/features/sessions/ui/Composer.tsx)
- Commit: uncommitted
- Verified: tsc ✅ vitest ✅ | manual: see the spec checklist

## 2026-12-02 03:20 IST — Session overview Tasks and Notes tabs (L-438)
- Type: feature
- What: two new tabs list this chat's and the project's tasks and notes with hover actions, a status menu, a resizable editor and a remembered place.
- Why: see and edit tasks and notes beside the chat.
- Files: [SessionTasksTab.tsx](src/features/sessions/ui/SessionTasksTab.tsx), [SessionNotesTab.tsx](src/features/sessions/ui/SessionNotesTab.tsx)
- Commit: uncommitted
- Verified: tsc ✅ vitest ✅ | manual: see the spec checklist

## 2026-12-02 03:20 IST — Tasks mode per chat (L-437)
- Type: feature
- What: a composer switch and /tasks give a chat a task list the agent edits, limited to the tasks.* actions.
- Why: track a long chat's work without giving the agent the whole app.
- Files: [sessionTasks.ts](src/features/tasks/sessionTasks.ts), [App.tsx](src/app/App.tsx)
- Commit: uncommitted
- Verified: tsc ✅ vitest ✅ | manual: see the spec checklist

## 2026-12-02 03:20 IST — Interactive Claude task list (L-441)
- Type: feature
- What: Interactive Claude emits tasks.updated from its task tool results.
- Why: the live checklist now works for Interactive Claude.
- Files: [claudeInteractiveProtocol.ts](src/integrations/harness/providers/claude/claudeInteractiveProtocol.ts)
- Commit: uncommitted
- Verified: tsc ✅ vitest ✅ | manual: see the spec checklist

## 2026-12-02 02:22 IST — Spec: Session Tasks, Go on, live progress, bookmarked blocks and pins (L-437 to L-442)
- Type: docs
- What: a Large spec for one build: Tasks mode per chat, Tasks and Notes tabs in the Session overview, Send as task, Go on, the live checklist for Interactive Claude, and bookmarks and pins for tables, lists, code and images.
- Why: the user wants a long chat's work trackable at a glance without scrolling, and reference content kept at hand.
- Files: [session-tasks-go-on-pins-plan.md](docs/specs/session-tasks-go-on-pins-plan.md), [SPECS.md](docs/specs/SPECS.md)
- Commit: uncommitted
- Verified: docs only

## 2026-12-02 01:16 IST — Session overview glides in and out (L-436)
- Type: fix
- What: the Session overview panel now glides in from the right and back out smoothly. The chat takes its new width once, as the panel starts to come in or after it has gone, instead of shrinking on every frame.
- Why: the user saw the panel's slide as not smooth. It animated its slot's width, so the whole chat was laid out again on every frame and a long chat dropped frames (the same cause L-430 fixed for Share).
- Files: [SessionPanel.tsx](src/features/sessions/ui/SessionPanel.tsx) (`SessionPanelDock`: `motion="slide"`)
- Commit: uncommitted
- Verified: tsc ✅; SlidePanel vitest ✅ | manual: open and close the Session overview (button and Ctrl+Shift+O) in a long chat; also when the window is narrow and it floats over the chat

## 2026-12-02 00:55 IST — Interactive Claude: a message with attachments no longer fails after a long pause (L-435)
- Type: fix
- What: after a chat sat idle for a while, sending a message with images or files to Interactive Claude could fail with "Claude changed state while saving attachments. No prompt was sent.", and sending it again worked. MonoCode now waits up to 4 seconds for Claude's screen to finish redrawing after it saves the files, and still stops at once if something real changed (Claude started work, a dialog opened, or you are typing in its terminal). When it does stop, the reason is recorded in Copy diagnostics.
- Why: the check after saving attachments looked once and gave up on any terminal output from the last 180 ms. After a long idle the readiness wait repaints Claude's stale screen, and the end of that redraw could still be arriving when the files were saved. User saw it twice in a row, both after long gaps; a send in quick succession worked.
- Files: [claudeInteractive.ts](src/integrations/harness/providers/claude/claudeInteractive.ts) (`waitForIdlePrompt`, `ATTACHMENT_SETTLE_MS`, attachment check), [claudeInteractive.test.ts](src/integrations/harness/providers/claude/claudeInteractive.test.ts) ("a send with attachments to a running Claude")
- Commit: uncommitted
- Verified: tsc ✅; Claude provider vitest 352 ✅ (both new tests fail without the fix) | manual: after 30+ min idle, send a message with an image in an Interactive Claude chat; it goes through in one go
- Note: the three entries below had UTC times labelled IST (Git Bash ignores `TZ=Asia/Kolkata`); corrected to IST.

## 2026-12-02 00:31 IST — Release 0.16.0-local81
- Type: chore
- Why: user asked to push and release.
- What: version 0.16.0-local81, carrying L-432 (Zen Phone tab), L-433 (Share text selects on computer and phone), L-434 (rounded window corners on Windows 11) and the L-431 fix that makes XHigh a Reasoning level for Antigravity.
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: 7d5c52ca
- Verified: desktop tsc ✅; full vitest 8489 ✅; cargo check ✅ | Hari tsc/lint not run (mobile node_modules missing here) | manual: the L-432–L-434 checklist in the entry below

## 2026-12-01 22:30 IST — Zen: Phone is a tab; Share text selects; rounded window corners (L-432, L-433, L-434)
- Type: feature
- What: In Zen, Share with the phone is now a Phone tab next to Chat, Tasks, Notes and Automations. It fills the panel like those tools instead of opening a pop-up over it, and its title-bar button is gone in Zen. Anything that opened Share (shortcut, arrival toast, phone banner) now picks the tab. The tab shows a dot when the phone has sent something unseen. Share messages on the computer can now be selected and copied in part. On the phone, a message's hold menu has "Select text", which opens the same select page as a chat reply. The window has rounded corners on Windows 11 while it is not maximized or snapped.
- Why: user asked for Phone to sit with the Zen tools and open natively, for rounded corners on a floating window, and to copy part of a Share message on both devices.
- Files: [zenPanes.ts](../../src/features/zen/model/zenPanes.ts) (`ZenTool` "phone"), [ZenView.tsx](../../src/features/zen/ui/ZenView.tsx) (`TOOLS`, tab dot, `WindowControls share={false}`), [ZenView.test.ts](../../src/features/zen/ui/ZenView.test.ts), [WindowControls.tsx](../../src/app/shell/WindowControls.tsx) (`share` prop), [ShareButton.tsx](../../src/features/mobile/ui/ShareButton.tsx) (`useShareUnseen`), [SharePanel.tsx](../../src/features/mobile/ui/SharePanel.tsx) (`ShareTab`), [App.tsx](../../src/app/App.tsx) (Zen routes Share to the tab; no overlay in Zen), [ShareBubble.tsx](../../src/features/mobile/ui/ShareBubble.tsx) (`select-text`), Hari [SharePanel.tsx](../../mobile/src/features/share/SharePanel.tsx) (Select text item), [SelectTextSheet.tsx](../../mobile/src/features/sessions/SelectTextSheet.tsx) (`blockId` optional), [window.rs](../../src-tauri/src/window.rs) (`round_windows_corners`)
- Commit: e13e9ce6
- Verified: tsc ✅; full vitest 8489 ✅ (a first run had 1 flaky failure; its unhandled Tauri `listen` errors from ShareButton in app-view tests exist before this change too); cargo check ✅; rustfmt --check window.rs ✅; Hari tsc not run (no mobile node_modules) | manual: Zen Phone tab, toast/banner opens the tab, partial copy on desktop and phone, corners floating vs maximized

## 2026-12-01 18:37 IST — Antigravity: XHigh is a Reasoning level, not a second model (L-431)
- Type: fix
- What: The Antigravity model list showed "Gemini 4 Hydrogen" and "Gemini 4 Hydrogen (XHigh)" as two models. agy now offers only Gemini 4 Hydrogen, in four thinking levels (Low, Medium, High, XHigh); Gemini 3.8 Flash is no longer in agy's own list (`agy models` and `agy acp` both return only Hydrogen). The four levels are now one model with a Reasoning choice of Low, Medium, High or Extra High. A chat saved on the old XHigh entry keeps running XHigh.
- Why: user saw two models where the CLI listed four and asked where the rest went.
- Files: [antigravityCliProtocol.ts](../../src/integrations/harness/providers/antigravity-cli/antigravityCliProtocol.ts) (`EFFORTS`, `VARIANT`, `EFFORT_LABEL`), [antigravityCliProtocol.test.ts](../../src/integrations/harness/providers/antigravity-cli/antigravityCliProtocol.test.ts) (agy 1.5.21 list)
- Commit: bedb09d1
- Verified: tsc ✅; antigravity-cli + sessions + app/shell tests 2384 ✅ | manual: the picker shows one Gemini 4 Hydrogen with Extra High under Reasoning

## 2026-12-01 10:06 IST — Release 0.16.0-local80
- Type: chore
- Why: user asked to release.
- What: version 0.16.0-local80, carrying L-431 (Antigravity chats run on `agy acp`: approvals, questions, Plan, every permission mode, cancel, images, real tool rows, context meter; the provider is now shown as "Antigravity"), L-430 (Share panel pops in and out) and L-429 (justfile with every repo command and backups). New `docs/DECISIONS.md`.
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 02d0813d
- Verified: desktop tsc ✅; vitest src 7952 passed, 1 failed under load (iconCatalog, passes alone) ✅; src/shared 257 ✅; cargo check ✅; cargo test harness 33 ✅ | Hari: one label string, tsc/lint not run (mobile node_modules missing here) | manual: the L-431 desktop checklist in CHANGELOG-05

## 2026-12-01 10:04 IST — The Antigravity provider is shown as "Antigravity" (L-431)
- Type: change
- What: The provider that runs Google's agy is now called "Antigravity" instead of "Antigravity CLI" everywhere you see it: the model picker tab, Settings → Providers, MCP settings, the usage footer, Aside's model list, error messages and Hari's session filter. Nothing stored changes: its id stays `antigravity-cli`, so chats, settings, automations and usage keep working. The activity tracker still says "Antigravity CLI (agy)", because it means the agy program itself.
- Why: user asked; since L-431 the provider runs agy's ACP mode, and "CLI" read like the old limited mode.
- Files: [session.ts](../../src/features/sessions/model/session.ts) (`HARNESS_TITLE`), [mcp.ts](../../src/features/settings/model/mcp.ts), [UsageFooter.tsx](../../src/app/shell/UsageFooter.tsx), [availability.ts](../../src/integrations/harness/core/availability.ts), [helperIsolation.ts](../../src/integrations/harness/core/helperIsolation.ts), [McpSettings.tsx](../../src/features/settings/ui/McpSettings.tsx), [AsideLinkSettings.tsx](../../src/features/aside-link/ui/AsideLinkSettings.tsx), [SettingsView.tsx](../../src/features/settings/ui/SettingsView.tsx), provider messages in `antigravity-cli/*.ts`, `antigravityCliAgents.ts`, `antigravityCliUsage.ts`, [harness.rs](../../src-tauri/src/harness.rs), [antigravity_cli.rs](../../src-tauri/src/antigravity_cli.rs), Hari [SessionFilterMenu.tsx](../../mobile/src/features/sessions/SessionFilterMenu.tsx); label checks in 4 test files
- Decision: [DECISIONS.md — Antigravity keeps the id](../DECISIONS.md#2026-12-01--antigravity-keeps-the-id-antigravity-cli-shown-as-antigravity); also records why L-431 runs on `agy acp`. New `docs/DECISIONS.md`, with a Records rule in `WORKING-AGREEMENT.md`.
- Commit: 02d0813d
- Verified: desktop tsc ✅; vitest src 7952 passed, 1 failed under load (iconCatalog timeout, passes alone 5/5) ✅; Hari tsc/lint not run here (mobile `node_modules` missing on this machine; one string changed); manual: the label in the picker, Settings and Hari
