# Changelog 06 — MonoCode Windows fork

## 2026-12-11 09:20 IST — Desktop watchdog for unanswered phone requests (L-507)
- Type: fix
- Why: the phone showed "Updating…" and then "Desktop window did not answer" on every send until MonoCode was force-quit.
- Root cause: not confirmed. `webview-crashes.log` has nothing for the incident, so the page neither crashed nor was reported unresponsive. Ruled out: routing to a closed window (pruned) and a serial request queue (each request runs on its own). Left: a workspace call in the page that never settles, or a page that stopped running script; nothing recorded which.
- What: after 25 s with no answer, the desktop pings the window (answered at once by the page). It answers → the phone hears MonoCode is still busy. It doesn't → the page is reloaded (at most 3 times in 2 minutes, as crash recovery) and the phone is told to try again, or to restart MonoCode past the limit. Every case goes to `mobile-bridge.log` in `%APPDATA%\com.monocode.desktop` with the method and window, so the next one shows which it was.
- Files: [mobile_access.rs](src-tauri/src/mobile_access.rs), [webview_recovery.rs](src-tauri/src/webview_recovery.rs), [useMobileWorkspace.ts](src/features/mobile/hooks/useMobileWorkspace.ts), [useMobileWorkspace.test.ts](src/features/mobile/hooks/useMobileWorkspace.test.ts), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: uncommitted
- Verified: desktop tsc ✅ vitest mobile + windowArgs 129 ✅; cargo check ✅ cargo test 1,077 ✅ (2 known macOS-only `fs.rs` failures) rustfmt ✅ — desktop check pending (next stall: read `mobile-bridge.log`)

## 2026-12-11 09:20 IST — Hari: in-app notices and an offline send queue (L-506, L-505)
- Type: feature
- Why: "Saved on this phone", "Message not sent" and "Could not change the session" were Android's black alerts; and a message typed while the computer was away couldn't be sent at all.
- What: a glass notice at the top replaces those alerts and the Schedules errors (it hides itself; tap to dismiss); questions that need an answer stay system dialogs. In a chat, Send while the computer can't be reached keeps the message and its attachments on the phone ("Sends when your computer reconnects…"), listed above the composer with Remove. When the computer is back they go one by one, oldest first, only to the computer they were written for; a failed one stays with its reason and Retry and holds the rest back, so nothing is sent twice or out of order. New sessions still need the computer.
- Files: [notices.ts](mobile/src/ui/notices.ts), [Notice.tsx](mobile/src/ui/Notice.tsx), [_layout.tsx](mobile/src/app/_layout.tsx), [sessionChoice.ts](mobile/src/features/models/sessionChoice.ts), [outbox.ts](mobile/src/features/sessions/outbox.ts), [OutboxSync.tsx](mobile/src/features/sessions/OutboxSync.tsx), [OutboxStrip.tsx](mobile/src/features/sessions/OutboxStrip.tsx), [Composer.tsx](mobile/src/features/sessions/Composer.tsx), [ProjectScreen.tsx](mobile/src/features/workspace/ProjectScreen.tsx), [outbox.test.ts](mobile/tests/outbox.test.ts), test mocks in Composer / ProjectScreen tests
- Commit: uncommitted
- Verified: Hari tsc ✅ lint ✅ vitest 477 ✅ — phone check pending

## 2026-12-11 09:20 IST — Composer heights: Hari with attachments, desktop Share panel (L-503, L-504)
- Type: fix
- Why: a long Hari draft beside attachments showed about two lines; the desktop Share panel's box stayed one line.
- Root causes: Hari's field is uncontrolled and is rebuilt with restored or dictated text, for which Android reports no content size, so its height stayed at the minimum. The Share box was a `rows={1}` textarea with nothing resizing it.
- What: Hari measures the draft unseen at the field's width and sizes the field from that, up to 30% of the screen (at least 160 dp). The Share box uses the chat composer's `resizeComposer`, up to 40% of the window, then scrolls.
- Files: [Composer.tsx](mobile/src/features/sessions/Composer.tsx), [ShareComposer.tsx](src/features/mobile/ui/ShareComposer.tsx), [Composer.test.tsx](mobile/tests/Composer.test.tsx) (mock)
- Commit: uncommitted
- Verified: Hari tsc ✅ vitest ✅; desktop tsc ✅ — phone and desktop checks pending

## 2026-12-11 09:20 IST — Hari model chooser: current first, then Switch (L-502)
- Type: feature
- Why: the chooser opened on a list of every model; effort and accounts needed another tap.
- What: it opens on the selected model with its effort and other options and the provider's accounts. Switch lists providers under "Switching from Provider · Model", then that provider's models; picking one applies it and shows its options. Search stays.
- Files: [ModelPicker.tsx](mobile/src/features/models/ModelPicker.tsx), [models/index.tsx](mobile/src/app/models/index.tsx), [model.tsx](mobile/src/app/mono-profile/[monoId]/model.tsx), [ModelPicker.test.tsx](mobile/tests/ModelPicker.test.tsx)
- Commit: uncommitted
- Verified: Hari tsc ✅ lint ✅ vitest ✅ — phone check pending

## 2026-12-11 09:20 IST — Schedules: glass sheets, details sheet, offline models, background runs, "+" in a project (L-498 – L-501)
- Type: feature + fix
- Why: from trying schedules on the phone: drawers were solid black; the form had two save buttons; the Model chooser failed with the computer off; rows had no details view; a schedule ran only once Hari was opened; "+" inside a project asked for a project again.
- Root cause (background runs): on Xiaomi / HyperOS a closed app isn't started by its alarm without Autostart and unrestricted battery; opening Hari re-armed the overdue alarm, which fired at once.
- What: every ChoiceMenu drawer uses the More menu's glass (`SheetGlass`). The form keeps only Schedule. A row opens a glass details sheet with Edit / Delete at the top right. The model list is kept per computer and project, and shown offline with a note. Alarms are set as alarm clocks (Android shows the alarm icon). A Schedules card offers "Allow in the background" and, on Xiaomi, "Turn on Autostart". If Android refuses the send, a notification opens Hari to send it. A late send says so. "+" in one project starts a session there.
- Files: [SheetGlass.tsx](mobile/src/ui/SheetGlass.tsx), [ChoiceMenu.tsx](mobile/src/ui/ChoiceMenu.tsx), [ScheduleSheet.tsx](mobile/src/features/schedules/ScheduleSheet.tsx), [BackgroundAccess.tsx](mobile/src/features/schedules/BackgroundAccess.tsx), [scheduleRun.ts](mobile/src/features/schedules/scheduleRun.ts), [schedules/index.tsx](mobile/src/app/schedules/index.tsx), [schedules/edit.tsx](mobile/src/app/schedules/edit.tsx), [useModelCatalog.ts](mobile/src/features/models/useModelCatalog.ts), [nativeLive.ts](mobile/src/features/liveUpdates/nativeLive.ts), [sessions.tsx](mobile/src/app/(tabs)/sessions.tsx), [HariSchedule.kt](mobile/modules/hari-live/android/src/main/java/expo/modules/harilive/HariSchedule.kt), [HariScheduleTask.kt](mobile/modules/hari-live/android/src/main/java/expo/modules/harilive/HariScheduleTask.kt), [HariLiveModule.kt](mobile/modules/hari-live/android/src/main/java/expo/modules/harilive/HariLiveModule.kt), module AndroidManifest.xml, test mocks (SessionToolbar, AndroidWorkspaceLine), [spec](docs/specs/hari-schedules-models-composer-plan.md), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: uncommitted
- Verified: Hari tsc ✅ lint ✅ vitest 477 ✅ (watchFrames load failure is pre-existing) — needs a native build; phone check pending (closed-app schedule on the Xiaomi)

## 2026-12-11 01:46 IST — Release 0.16.0-local98
- Type: chore
- Why: user asked to push and release these changes.
- What: version 0.16.0-local98, carrying L-494 (scheduled prompts on the desktop and in Hari), L-495 (Working panel: one Done column, wider, smooth close), L-496 (Aside link fixes for Claude accounts) and L-497 (OpenCode's free models in Aside).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 35a32550; hari-landing changelog f485–f488
- Verified: desktop tsc ✅ vitest 8,752 ✅; Hari tsc ✅; cargo test 1,077 ✅, 2 fail (fs.rs Homebrew PATH tests, macOS-only assumptions, file untouched) — desktop and phone checks for L-494 to L-497 pending

## 2026-12-11 01:27 IST — OpenCode in Aside (L-497)
- Type: feature
- What: "Add models to Aside" also lists OpenCode's free models, under "Hari · OpenCode Free", so Ask Aside chats can run on them. Paid OpenCode models are left out, at the user's request. The Aside chats folder gets an opencode.json that switches Aside's MCP servers on for OpenCode there (the user's global OpenCode config has `aside` off).
- Why: user request, to use OpenCode's free models from Aside's side panel.
- Files: [asideModels.ts](src/features/aside-link/model/asideModels.ts), [models.ts](src/features/sessions/model/models.ts) (free check moved here from ModelPicker.tsx), [ModelPicker.tsx](src/features/sessions/ui/ModelPicker.tsx), [asideModels.test.ts](src/features/aside-link/model/asideModels.test.ts), [aside_link.rs](src-tauri/src/aside_link.rs), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 35a32550
- Verified: tsc ✅ vitest aside-link + sessions 2138 ✅ cargo test aside_link 12 ✅ rustfmt ✅ — Aside check pending

## 2026-12-11 01:24 IST — Aside link: Aside tools for Claude accounts, memory pass, queued turns, short names (L-496)
- Type: fix
- Why: a Claude (Interactive) chat from Aside's side panel couldn't use the page: it searched for Aside's tools, found none and fell back to web search. Asking again showed "MonoCode did not start this turn" twice, and thinking stopped showing. The picker cut "Hari · Claude (Interactive) · …" so the account was hidden.
- Root causes: (1) MonoCode Claude accounts run with their own config dir; on 2026-12-05 the `aside`/`aside-cu` servers were moved out of the account's `.claude.json` into `~/.claude.json`, which account sessions don't read. (2) Aside's memory pass now sends a second "Action items" step after our first answer; only the last message was checked, so it ran as a real turn in the user's chat (the stray "NONE" reply) and held the session. (3) The user's message queued behind it, and the 90-second start limit counted queue time, so Aside got the failure notice; when the queue later sent it, the message lost its request ID, so its reply never streamed back.
- What: the Aside chats folder gets Aside's MCP servers as approved project servers (user entries kept). Any memory task in a request is answered `NONE` locally. Queued Aside messages show a waiting step, don't time out while queued, and keep their ID when sent. Claude providers are named "Hari · Claude · <account>".
- Files: [aside_link.rs](src-tauri/src/aside_link.rs), [asideRequest.ts](src/features/aside-link/model/asideRequest.ts), [useAsideLink.ts](src/features/aside-link/hooks/useAsideLink.ts), [App.tsx](src/app/App.tsx), [asideModels.ts](src/features/aside-link/model/asideModels.ts), tests, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 35a32550
- Verified: tsc ✅ vitest 8750 ✅ (iconCatalog load timeout, passes alone) cargo test aside_link 12 ✅ rustfmt ✅ — Aside check pending (new chat uses aside repl; second message while busy; picker names)

## 2026-12-11 00:48 IST — Working panel: one Done column, wider, smooth close (L-495)
- Type: fix + style
- Why: the Completed column split finished runs in two; cards were too narrow to read; closing the panel jumped (the glass frame disappeared at once while only the content faded). Also checked a console window that opened on its own: it was CapKit's debug build (`capkit\apps\desktop\src-tauri\target\debug\capkit-desktop.exe --background`, registered in HKCU Run as CapKit's launch at login), not MonoCode; L-493 is unaffected.
- What: Done now holds every finished run, new ones (green) above opened ones (muted, "Opened"). Three columns, panel at least 1140px wide. Opening and closing scale the whole frame out of and back into the Working row (transform only, so the blur holds); the content fades a little faster.
- Files: [LiveAgentsPreview.tsx](src/features/sessions/ui/LiveAgentsPreview.tsx), [LiveAgentsPreview.test.ts](src/features/sessions/ui/LiveAgentsPreview.test.ts), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 35a32550
- Verified: tsc ✅ vitest LiveAgentsPreview + SidebarRename 115 ✅ — desktop check pending (width, Done order, close animation)

## 2026-12-10 02:25 IST — Scheduled prompts from the desktop and Hari (L-494)
- Type: feature
- Why: queue a prompt for later (e.g. when a usage limit resets at 3 a.m.) from the phone or PC, and have it sent even if the computer is asleep.
- What: a Scheduled clock in the title bar and a Scheduled place in Hari (More → Scheduled) list prompts set to send later, with add, edit and delete. Each runs once at its time in a new chat (chosen provider, model and account) or an existing chat. The computer keeps and sends them; the phone keeps a copy, queues changes while the computer is off, and at the set time sends the run or wakes the computer first (Wake-on-LAN) with the monitor kept off. Results and failures show in the list and the bell on both. The Mono panel leaves room for the new title-bar button.
- Files: [scheduled_prompts.rs](src-tauri/src/scheduled_prompts.rs), [mobile_access.rs](src-tauri/src/mobile_access.rs), [mobile_pc.rs](src-tauri/src/mobile_pc.rs), [session_store.rs](src-tauri/src/session_store.rs), [lib.rs](src-tauri/src/lib.rs), [App.tsx](src/app/App.tsx), [WindowControls.tsx](src/app/shell/WindowControls.tsx), [scheduled-prompts/](src/features/scheduled-prompts/), [notificationCenter.ts](src/features/notifications/model/notificationCenter.ts), [NotificationBell.tsx](src/features/notifications/ui/NotificationBell.tsx), [useMobileWorkspace.ts](src/features/mobile/hooks/useMobileWorkspace.ts), [MonoSidebar.tsx](src/features/monos/ui/MonoSidebar.tsx), Hari: [schedules/](mobile/src/features/schedules/), [app/schedules/](mobile/src/app/schedules/), [HariSchedule.kt](mobile/modules/hari-live/android/src/main/java/expo/modules/harilive/HariSchedule.kt), [HariScheduleTask.kt](mobile/modules/hari-live/android/src/main/java/expo/modules/harilive/HariScheduleTask.kt), AndroidManifest.xml, HariLiveModule.kt, nativeLive.ts, index.ts, _layout.tsx, MoreMenu.tsx, SceneFade.tsx, notificationFeed.ts, notifications/index.tsx, ConnectionProvider.tsx; [spec](docs/specs/scheduled-prompts-plan.md), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 35a32550
- Verified: desktop tsc ✅ vitest 8,750 ✅ (iconCatalog timed out once under full-suite load, passes alone); cargo test scheduled_prompts 8 ✅ clippy (no new warnings) ✅ rustfmt check ✅; Hari tsc ✅ expo lint (changed files) ✅; Kotlin not compiled (needs a Gradle build) — desktop and phone checks pending

## 2026-12-09 15:31 IST — Release 0.16.0-local97
- Type: chore
- Why: user asked to push and release these changes.
- What: version 0.16.0-local97, carrying L-492 (clearer process list, Stop all idle for Interactive chats), L-493 (no console window flashing up from Antigravity checks) and the wider Working panel (L-485).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 258390dc; hari-landing changelog f483–f484 (6e466b9 on redesign/workday)
- Verified: desktop tsc ✅ vitest 8,744 ✅ (iconCatalog timed out once under full-suite load, passes alone); cargo test 1,068 ✅, 2 fail (fs.rs Homebrew PATH tests, macOS-only assumptions, file untouched) — desktop checks for L-492, L-493 pending

## 2026-12-09 15:07 IST — No console window flashing up from Antigravity checks (L-493)
- Type: fix
- Why: coming back to the app and typing in the composer, a terminal window flashed up and took focus. A process trace showed Windows Terminal (OpenConsole) opening right after the app ran `agy --print /usage`: agy started its background updater, which ran `agy --version` in a new visible console. Only once per updater interval, which matched "only the first time after a few minutes".
- What: the app's one-off `agy` checks (version, models, /usage, /credits) set `AGY_CLI_DISABLE_AUTO_UPDATE=1`, so they no longer start the updater. Chats and the user's own terminal still keep agy up to date.
- Files: [harness.rs](src-tauri/src/harness.rs) (`skip_agy_updater`), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 258390dc
- Verified: cargo test one_off_agy_checks_skip_the_updater ✅ clippy (no new warnings) ✅ — desktop check pending (no flash after 5+ minutes away)

## 2026-12-09 12:25 IST — Stop all idle works for Interactive chats; process list says what each process is (L-492)
- Type: fix + feature
- Why: Stop all idle stayed greyed out: it required a chat to have exactly one process, but Interactive Claude always runs its MCP servers (aside, tabularis) as children. The list showed seven "Web view helper" rows and several conhost.exe rows with no way to tell them apart.
- What: Interactive chats qualify for Stop all idle again (parked only when the chat's own ready check passes). Web view helpers are named by role (GPU, page, network, storage, sound, crash reporter), console hosts by the chat or terminal they serve, and each process shows its arguments, with the full command on hover. Command lines are read once per process and cached.
- Files: [processMonitorModel.ts](src/app/shell/processMonitorModel.ts), [ProcessMonitor.tsx](src/app/shell/ProcessMonitor.tsx), [ProcessMonitor.test.ts](src/app/shell/ProcessMonitor.test.ts), [process_stats.rs](src-tauri/src/process_stats.rs), [process_stop.rs](src-tauri/src/process_stop.rs), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 258390dc
- Verified: desktop tsc ✅ vitest src/app/shell 288 ✅ cargo process_stats/process_stop 9 ✅ — desktop check pending

## 2026-12-08 19:32 IST — Working panel wider so cards fit (L-485)
- Type: fix
- Why: with four columns at 720 px each column was about 175 px, so card names were cut short and the finish time ran past the card ("1m 5").
- What: the panel's minimum width is 960 px (about 240 px per column); a narrower window still caps it at the room left.
- Files: `src/features/sessions/ui/LiveAgentsPreview.tsx` (`PANEL_MIN_WIDTH`), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 258390dc
- Verified: desktop tsc ✅ vitest LiveAgentsPreview ✅ — desktop check pending

## 2026-12-08 18:41 IST — Release 0.16.0-local96
- Type: chore
- Why: user asked to push and release these changes.
- What: version 0.16.0-local96, carrying L-489 (pasted control characters send; stale background label), L-490 (stop a background task directly, PC and Hari) and L-491 (picked accent is the app-wide accent).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 4072fe3c; hari-landing changelog f480–f482 on redesign/workday
- Verified: as in the L-489, L-490 and L-491 entries — desktop and phone checks pending

## 2026-12-08 15:28 IST — Rule: shipped features also go to the landing changelog
- What: a push that ships a user-visible feature now also adds it to hari-landing's public changelog, in that file's format.
- Files: `AGENTS.md` (line 14) one-line rule; `docs/WORKING-AGREEMENT.md` (Records) format and what to skip
- Verified: docs only | manual: none
- Commit: uncommitted

## 2026-12-08 17:51 IST — The picked accent colour is the app-wide accent (L-491)
- Type: fix
- Why: Accent hover, selected switch pills, selected rows, badges and links stayed blue after picking another accent: the pick only reached the send button, bubbles and switches.
- What: picking an accent also sets the app's accent colour, so everything that uses the accent follows it (workspace themes included). A grey or white pick keeps the theme's accent. The setting's description says so.
- Files: `src/features/settings/model/appearance.ts`, `src/features/settings/ui/SettingsView.tsx`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 4072fe3c
- Verified: desktop tsc ✅ vitest settings 569 ✅ (140 "transformCallback" errors already there before) — desktop check pending

## 2026-12-08 12:52 IST — Stop a background task directly, from the PC or the phone (L-490)
- Type: feat
- Why: the × beside a background task sent Claude a "stop this task" message, which failed while Claude couldn't take messages (Metro kept running) and used tokens; the phone had no control at all.
- What: in Interactive Claude chats the × ends the task's process tree on the computer, found by its command under that chat's own Claude only; it asks Claude only when no single process matches. Hari shows the "running in background" row under the last reply with the same ×.
- Files: `src-tauri/src/process_stop.rs` (+ test), `lib.rs`, `mobile_access.rs`, `src/integrations/harness/providers/claude/claudeInteractive.ts`, `src/features/sessions/ui/SessionPane.tsx`, `AgentTranscript.tsx`, `src/app/App.tsx`, `src/features/mobile/model/mobileTranscript.ts` (+ test), `mobile/src/features/sessions/TranscriptTurn.tsx`, `mobile/src/features/workspace/WorkspaceProvider.tsx`, `types.ts`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 4072fe3c
- Verified: desktop tsc ✅ vitest mobile model, Claude provider and apply 567 ✅ cargo test process_stop and mobile_access ✅; Hari tsc ✅ lint ✅ vitest 467/471 (same 4 known failures) — desktop and phone checks pending

## 2026-12-08 12:32 IST — Pasted errors send; finished background tasks stop showing as running (L-489)
- Type: fix
- Why: a pasted Hari error carried an invisible control byte ("Error code ⊠"), so Interactive Claude refused every message containing it, from the desktop and from the phone. Each refused send also made the chat ignore Claude's later "background tasks ended" update, so "1 task running in background · Start Metro for Hari Dev" stayed after Metro had stopped.
- What: stray control characters are removed and the rest is sent (tabs, line breaks and the slash-command block unchanged); background-task updates reach the chat whichever send is newest, and a new send hands over the current list.
- Files: `src/integrations/harness/providers/claude/claudeInteractive.ts`, `claudeInteractivePrompt.ts` (+ test), `src/app/App.tsx`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 4072fe3c
- Verified: desktop tsc ✅ vitest Claude provider, apply and background tests 440 ✅ — desktop check pending

## 2026-12-08 08:37 IST — Release 0.16.0-local95
- Type: chore
- Why: user asked to commit and release these changes.
- What: version 0.16.0-local95, carrying L-485 (Working panel Completed column and glass), L-486 (Hari Recent grouped by state), L-487 (session header pill) and L-488 (reply and Share footers).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 0f13ac20
- Verified: desktop tsc ✅ vitest 8,742 ✅ (iconCatalog timed out once under full-suite load, passes alone); Hari tsc ✅ lint ✅ vitest 467/471 (same 4 known failures) — desktop and phone checks pending

## 2026-12-08 07:36 IST — Hari reply and Share footers: time left, Copy at the right edge (L-488)
- Type: feat
- Why: Copy was first in a row of look-alike icons at the left, hard to hit; the time trailed after them.
- What: under an agent reply, time at the left and the buttons at the right with Copy in their middle (after Notes and Tasks); under the computer's Share messages, time left, Save then Copy right. Own messages unchanged.
- Files: `mobile/src/features/sessions/TranscriptTurn.tsx`, `mobile/src/features/share/SharePanel.tsx`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 0f13ac20
- Verified: Hari tsc ✅ lint ✅ vitest 467/471 (same 4 failures as without the change) — phone check pending

## 2026-12-08 07:28 IST — Hari session header pill lines up (L-487)
- Type: fix
- Why: on Android the Changes/⋯ pill sat lower than the title, and its red count badge didn't match the app.
- What: dropped the 6 px padding kept for the badge's overhang so the pill centres on the title; the count is now accent text inside the pill beside the ± icon; icons 20 px.
- Files: `mobile/src/features/sessions/SessionToolbar.tsx`, `mobile/tests/SessionToolbar.test.tsx`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 0f13ac20
- Verified: Hari tsc ✅ lint ✅ SessionToolbar tests ✅ — phone check pending

## 2026-12-08 06:19 IST — Hari Recent: grouped by state (L-486)
- Type: feat
- Why: Recent didn't show whether a chat was working, done or waiting at a glance ("Working" text, no finished state).
- What: Recent is grouped into Needs attention, Running, Done and Others, each with a mark, uppercase name, count and chevron; tapping a header folds the group; rows slide between groups, and the glass card grows or shrinks with them (a layout transition on the card, as QueueStrip does, so folding the last group glides too). Done = finished on the phone's watch and not opened yet. Row detail is project · model · account (branch dropped). Also confirmed for L-485: a Completed chat sent a new message shows only in Running until it finishes again.
- Files: `mobile/src/app/(tabs)/running.tsx`, `mobile/src/features/tabs/runningRows.ts`, `mobile/src/features/tabs/finishedRuns.ts`, `mobile/src/app/_layout.tsx`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 0f13ac20
- Verified: Hari tsc ✅ lint ✅ vitest 467/471 (the 4 failures — ProjectScreen, watchFrames — fail the same without this change) — phone check pending

## 2026-12-08 02:00 IST — Working: a Completed column, and the panel's glass (L-485)
- Type: feat
- Why: a finished run left Done as soon as its chat was opened, so it seemed to vanish; and the Working panel's glass looked wrong.
- What: Done means finished and not opened yet. Opening it now moves it to a new Completed column (for chats seen working since the app opened) instead of removing it; Clear finished clears both. The panel widens to fit four columns. Its glass now matches the menus: the blurred frame stays still and only the content grows in, since a moving parent breaks the blur.
- Files: `src/features/sessions/model/liveAgents.ts`, `liveAgents.test.ts`, `src/features/sessions/ui/LiveAgentsPreview.tsx`, `LiveAgentsPreview.test.ts`, `src/app/App.tsx`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: 0f13ac20
- Verified: tsc ✅ vitest 8,742 ✅ — desktop check pending

## 2026-12-08 01:53 IST — Release 0.16.0-local94
- Type: chore
- Why: user asked to push and release these changes.
- What: version 0.16.0-local94, carrying L-482 (Working row and in-place panel), L-474 and L-251 (skills linked instead of copied; /animate sends the short pointer) and L-484 (Continue in a new chat after deleted history).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 6cd0c412
- Verified: desktop tsc ✅ vitest 8,740 ✅ cargo test skills 54 ✅ clippy ✅ — desktop checks for L-482, L-474, L-251, L-484 pending

## 2026-12-08 01:52 IST — Continue a chat whose history was deleted (L-484)
- Type: feat
- Why: an old Claude chat failed with "Session … was not found in this local provider account" because Claude Code had deleted its history file (it removes chats not opened in 30 days by default). User chose to keep that default and get a way to carry on instead.
- What: under that error the chat explains the provider lost the history and shows a labelled "Continue in a new chat" button (the existing Continue picker). The new chat gets a context card from MonoCode's saved messages; the same-provider native fork is skipped for these turns because it would fail again.
- Files: `src/features/sessions/model/missingHistory.ts`, `missingHistory.test.ts`, `src/features/sessions/ui/AgentTranscript.tsx`, `src/features/sessions/ui/ContinueButton.tsx`, `src/app/App.tsx`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Decision: `cleanupPeriodDays` left at Claude Code's default (user's call).
- Commit: feature commit before the 0.16.0-local94 release
- Verified: tsc ✅ vitest 8,740 ✅ (unhandled Tauri-mock rejections in TasksView, Settings and Notes tests are pre-existing) — desktop check pending

## 2026-12-08 01:34 IST — Skills: one copy with links, and /animate no longer pasted in full (L-474, L-251)
- Type: fix
- Why: /animate pasted its whole SKILL.md into Interactive Claude chats, and each skill had two copies (`~/.agents/skills` and `~/.claude/skills`) that could drift apart.
- What: sync now links `~/.claude/skills/<skill>` to the `~/.agents/skills` copy (a junction on Windows, no admin rights needed) instead of copying. Copies that match home or that MonoCode wrote become links on the next sync; copies edited elsewhere stay and are listed on the Skills page; links to a home skill that is gone are removed; copying is the fallback when a link fails. Skills only in `~/.claude/skills` are left alone. Skill listing marks a home skill Claude Code can also see (`claudeVisible`), and Interactive Claude gets the one-line "load it with your Skill tool" pointer for it; other providers still get the full text. Linked copies no longer count as duplicates.
- Files: `src-tauri/src/skills/manage.rs`, `manage/tests.rs`, `src-tauri/src/skills.rs`, `src/features/skills/model/skills.ts`, `skillCatalog.test.ts`, `src/features/skills/ui/SkillsPage.tsx`, `src/platform/tauri/fs.ts`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Decision: one real copy in `~/.agents/skills` with links (user's pick 1A); Claude-only skills untouched (2A).
- Commit: feature commit before the 0.16.0-local94 release
- Verified: cargo test skills 54 ✅ clippy ✅ tsc ✅ vitest skills + prompt preparation 129 ✅ — the 24 existing identical copies convert on the app's first sync after install

## 2026-12-08 01:25 IST — Working row like Session Manager, panel opens in place (L-482)
- Type: feat
- Why: user wanted the Working card to look like the Session Manager row and its panel to open from the card, not as a centred modal.
- What: the card is now one row (icon, "Working", coloured numbers from `BoardCountPills`); the whole row opens and closes the panel; the dismiss-all icon and the "Needs you" line left the card (the amber number shows it). The panel sits just above the row and grows upward over the sidebar and the chats column beside it, with no dimming; a press outside, Esc or a window resize closes it.
- Files: `src/features/sessions/ui/LiveAgentsPreview.tsx`, `LiveAgentsPreview.test.ts`, [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: feature commit before the 0.16.0-local94 release
- Verified: tsc ✅ vitest sessions + shell 2,387 ✅ — desktop check pending

## 2026-12-07 13:47 IST — Release 0.16.0-local93
- Type: chore
- Why: user asked to release everything done so far.
- What: version 0.16.0-local93, carrying L-480 (Hari: several computers), L-481 (Default account, Sign in again, model lists follow it), L-482 (Working card and panel) and L-483 (Glass by area or by screen), plus the scheduled prompts plan.
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 8b1bf41a
- Verified: desktop tsc ✅ vitest 8,737 ✅ (one flaky failure on an earlier run, clean on re-run) build ✅ | Hari tsc ✅ vitest 464 ✅ (4 ProjectScreen and a watchFrames failure, pre-existing) — desktop checks for L-481, L-482, L-483 pending

## 2026-12-07 13:35 IST — Plan: scheduled prompts from the phone and desktop
- Type: docs
- What: a phase 1 plan in PLANNED.md: schedule a prompt from Hari (project, existing or new session, provider, model, account, time); at that time Hari runs it on the computer, waking it with Wake-on-LAN first if it is hibernating; a Scheduled drop-down beside the phone icon on the desktop title bar with +, Edit and Delete. Runs once, no retries.
- Why: user wants work lined up for when the 5-hour limit resets overnight.
- Files: [PLANNED.md](docs/PLANNED.md)
- Decision: the phone wakes the computer in phase 1; the computer's own wake timer, "at limit reset" and check-ins come later. Checked: this PC supports hibernate with wake timers on; the Airtel Nokia Beacon router has no Wake-on-LAN.
- Commit: 8b1bf41a
- Verified: docs only

## 2026-12-07 00:53 IST — Glass by screen, and areas that fade into each other (L-483)
- Type: feature
- What: Glass by area gets a By area / By screen switch. By screen sets glass at six points (four corners, middle of the top and bottom edges) on a small screen preview with one slider, plus looks (Even, Frosted top, Frosted bottom, Frosted corners). In both modes, over an image wallpaper, stronger and weaker glass now fade smoothly into each other instead of meeting at a straight edge.
- Why: user wanted control by screen position, and a smooth fade between areas.
- How: a strength map drawn as a tint layer and two extra-blurred wallpaper copies, each masked by the map; the wallpaper keeps the weakest blur. Off (no layers) while the glass is even.
- Files: [glassField.ts](src/features/settings/model/glassField.ts), [GlassField.tsx](src/app/shell/GlassField.tsx), [App.tsx](src/app/App.tsx), [index.css](src/styles/index.css), [appearance.ts](src/features/settings/model/appearance.ts), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx) (`GlassByArea`, `GlassByScreen`); test [glassField.test.ts](src/features/settings/model/glassField.test.ts)
- Decision: over a video, By screen varies only the tint (three video copies would be too heavy) and By area keeps each surface's own blur; By screen needs a custom wallpaper.
- Commit: 8b1bf41a
- Verified: tsc ✅ vitest settings, styles, app 1,360 ✅ — desktop check pending

## 2026-12-07 00:31 IST — Glass by area also blurs each area (L-483)
- Type: fix
- What: over a custom wallpaper each area slider now sets that area's blur as well as its tint, so Frosted sidebar gives a frosted sidebar over a clear chat. Without a wallpaper only the tint changes (the blur is Windows' own), and the row says so.
- Why: user found the area sliders only dimmed the background instead of changing the glass.
- Root cause: the first build changed only each area's tint; the wallpaper blur was one value for the whole window.
- Files: [appearance.ts](src/features/settings/model/appearance.ts) (`applyWindowGlassAreaTints`, `windowGlassAreaStrengths`), [index.css](src/styles/index.css) (`glass-blur-*`), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx) (`GlassByArea` `blurs`); test [appearance.glassAreas.test.ts](src/features/settings/model/appearance.glassAreas.test.ts)
- Decision: the wallpaper blurs to the weakest area; frostier areas add only the difference, and no blur layer exists while every area agrees.
- Commit: 8b1bf41a
- Verified: tsc ✅ vitest settings + styles 570 ✅ — desktop check pending

## 2026-12-07 00:15 IST — Glass strength by area (L-483)
- Type: feature
- What: Appearance → Glass & menus gets "Glass by area" under Glass strength: looks (Even, Frosted sidebar, Frosted chat) and a tint slider for the Sidebar, the Main area and Cards and panels. Each area follows Glass strength until moved; Reset puts it back.
- Why: user wanted more glass in one area and less in another.
- Files: [appearance.ts](src/features/settings/model/appearance.ts), [index.css](src/styles/index.css), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx) (`GlassByArea`), [settings.ts](src/features/settings/model/settings.ts); tests [appearance.glassAreas.test.ts](src/features/settings/model/appearance.glassAreas.test.ts), [insetWallpaper.test.ts](src/styles/insetWallpaper.test.ts), [settings.test.ts](src/features/settings/model/settings.test.ts)
- Decision: areas (not screen corners), tint only per area with one shared wallpaper blur, the main slider kept with detail behind a disclosure.
- Commit: 8b1bf41a
- Verified: tsc ✅ vitest settings + styles 568 ✅ — desktop check pending

## 2026-12-06 22:53 IST — Model lists follow the Default account (L-481)
- Type: fix
- What: Codex and Claude read their list of models with the account starred as Default, so a Pro account's models show (Codex showed only the Free login's 2). Choosing another Default, or signing the Default in again, re-reads the list.
- Why: user starred a Pro Codex account and the picker still showed the Free login's models.
- Root cause: the background model-list read started the CLI with its own login and never used the chosen account.
- Files: [providerAccounts.ts](src/features/providers/model/providerAccounts.ts) (`catalogProviderAccount`), [codexCatalog.ts](src/integrations/harness/providers/codex/codexCatalog.ts), [claudeCatalog.ts](src/integrations/harness/providers/claude/claudeCatalog.ts), [registry.ts](src/integrations/harness/core/registry.ts) (`followDefaultAccounts`), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx) (Sign in again); tests [codexCatalog.test.ts](src/integrations/harness/providers/codex/codexCatalog.test.ts), [providerAccounts.test.ts](src/features/providers/model/providerAccounts.test.ts)
- Decision: one model list per provider, read with the Default. A project that picked a different account still sees the Default's models (per-account lists left for later).
- Commit: 8b1bf41a
- Verified: tsc ✅ vitest 4,318 ✅ (integrations, providers, settings, sessions) — desktop check pending

## 2026-12-06 21:25 IST — Default account, Sign in again, and a Working card that opens a Working panel (L-481, L-482)
- Type: feature
- What: Settings → Accounts gets a star to make an account the Default for new chats (in projects without their own pick; the CLI's login is untouched), and the list reshuffles with the Default on top. Sign in again re-runs one account's login, warning first (on the CLI's own account it also changes the terminal's login; old chats may not continue). The model picker's account choice is now a horizontal switch, and the model button names the account ("Opus 5.5 · Interactive · imnakul") when a provider has two or more. The sidebar's Working list becomes one card, shown from one agent: counts, Dismiss all done, an open icon, and a "Needs you" line with an amber dot. Clicking it grows a Working panel (about 900 px by 60% of the window) with Running, Needs attention and Done columns, Dismiss all done and a collapse button; Esc or a click outside closes it, and opening a chat closes it too.
- Why: user has two Claude accounts and wanted to choose which one new chats use and re-login an account in place; the Working cards filled the sidebar.
- Files: [providerAccounts.ts](src/features/providers/model/providerAccounts.ts:225), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [useFlipOrder.ts](src/shared/hooks/useFlipOrder.ts:1), [ModelPicker.tsx](src/features/sessions/ui/ModelPicker.tsx), [LiveAgentsPreview.tsx](src/features/sessions/ui/LiveAgentsPreview.tsx:1), [icons.tsx](src/shared/ui/icons.tsx:298); tests [providerAccounts.test.ts](src/features/providers/model/providerAccounts.test.ts), [LiveAgentsPreview.test.ts](src/features/sessions/ui/LiveAgentsPreview.test.ts), [SidebarRename.test.ts](src/app/shell/SidebarRename.test.ts)
- Decision: the chosen Default is an app setting, separate from the CLI login, so "default" still means the account that can't be deleted. The panel reuses the sidebar's agent cards inside columns.
- Commit: 8b1bf41a
- Verified: tsc ✅ vitest 8,721 ✅ (iconCatalog timed out under the full run, passes alone) — desktop checks pending

## 2026-12-06 19:46 IST — Hari: pair with several computers and switch between them (L-480)
- Type: feature
- What: Hari can now stay paired with more than one computer, such as a PC at home and a laptop for travel, and works with one at a time. Settings → Computers (tap the computer card at the top of Settings) lists them: pick one to use it, and its own projects, sessions, Share history and choices come back at once; add another by scanning its code or pasting its link; remove one, and Hari moves to the next. Shares from other apps go to the computer in use. "Connect another desktop" on the project picker opens this page instead of unpairing.
- Why: user works on a laptop for days away from the PC, and the phone could only follow one computer, so switching meant unpairing.
- Files: [computers.ts](mobile/src/features/connection/computers.ts:1), [ConnectionProvider.tsx](mobile/src/features/connection/ConnectionProvider.tsx:60), [PairingScanner.tsx](mobile/src/features/connection/PairingScanner.tsx:1), [computers.tsx](mobile/src/app/settings/computers.tsx:1), settings index and layout, ConnectScreen.tsx, WorkspacePicker.tsx, [computers.test.ts](mobile/tests/computers.test.ts:1), WorkspacePicker.test.tsx (router mock)
- Decision: one computer at a time, not a merged view; the active pairing keeps its old storage key so the share sheet and every per-computer store work unchanged. Spec: [hari-multiple-computers.md](docs/specs/hari-multiple-computers.md)
- Commit: daff38e4
- Verified: Hari tsc ✅ lint ✅ (changed files) vitest 461 ✅ (4 ProjectScreen and a watchFrames failure, pre-existing) — phone checks pending

## 2026-12-06 19:38 IST — Release 0.16.0-local92
- Type: chore
- Why: user asked to push and release after the visual answers and Hari Recent work.
- What: version 0.16.0-local92, carrying L-478 (Visual answers, with checklists, tabs, endpoints, fields, code, key-values, trees and timelines), L-479 (Hari: hide projects from Recent) and L-476's glass More menu.
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 57c812c2
- Verified: desktop tsc ✅ vitest 8,713 ✅ build ✅ | Hari tsc ✅ vitest 458 ✅ (4 ProjectScreen and a watchFrames failure, pre-existing)

## 2026-12-06 19:13 IST — Visual answers for PRDs and API docs; Hari Recent hiding and a glass More menu (L-478, L-479, L-476)
- Type: feature
- What: Visual answers gain nine components for reading PRDs, API docs and architecture: a Checklist you can tick (ticks are kept on this computer), Tabs, Collapsible sections, API Endpoints with a copy button, schema Fields, Code samples with copy, Key-value facts, a file Tree and a Timeline. The agent is now asked to use visuals whenever an answer has structure, and to use Mermaid for branching diagrams. In a row, badges keep their own size instead of stretching, and a step flow that wraps no longer leaves an arrow at the end of a line. On the phone, long-press a session in Recent (or use Settings → Hidden from Recent) to keep a project such as a scratch or CLI folder off the Recent tab, so other sessions show in its place. The More menu now has the composer's glass look instead of a solid dark sheet.
- Why: user works from PRDs, backend contracts and API docs and wanted visuals for those; wanted test folders out of Recent; the More menu looked heavy next to the glass composer.
- Files: [visualLibrary.ts](src/features/visual/model/visualLibrary.ts:1), [visualAnswers.ts](src/features/visual/model/visualAnswers.ts:19), [visualChecks.ts](src/features/visual/model/visualChecks.ts:1), [VisualAnswer.tsx](src/features/visual/ui/VisualAnswer.tsx:1), visual tests; Hari [appLayout.ts](mobile/src/features/settings/appLayout.ts:108), [runningRows.ts](mobile/src/features/tabs/runningRows.ts:1), [running.tsx](mobile/src/app/(tabs)/running.tsx:1), [settings/index.tsx](mobile/src/app/settings/index.tsx:630), [MoreMenu.tsx](mobile/src/features/tabs/MoreMenu.tsx:1), [Backdrop.tsx](mobile/src/features/wallpaper/Backdrop.tsx:1), Icon.tsx, Hari tests
- Commit: 57c812c2
- Verified: typecheck ✅ (desktop and Hari) lint ✅ Hari changed files (2 existing import-order warnings in appLayout.test.ts) / — desktop (no ESLint config) tests ✅ (visual 16, localTurnSubmission, Hari appLayout + runningRows) build ✅ (OpenUI still only in the lazy VisualAnswer chunk)

## 2026-12-06 18:08 IST — Visual answers: cards, tables and charts in chat replies (L-478)
- Type: feature
- What: A new Visual answers item in the composer's + menu (and `/visual`) turns it on for one chat, shown by a violet Visual pill. While it is on, Claude can add small `openui` blocks to its replies, and the chat draws them as cards, stat tiles, tables, bar charts, step flows, lists, notes and meters in the app's glass look. Show code switches a visual back to its source. The instructions go to the agent once per native session (again after a compaction), like Tasks mode.
- Why: user asked for visual answers through OpenUI, because Whiteboard drawings come out messy when the agent cannot see the layout.
- Files: [visualAnswers.ts](src/features/visual/model/visualAnswers.ts:1), [visualLibrary.ts](src/features/visual/model/visualLibrary.ts:1), [VisualAnswer.tsx](src/features/visual/ui/VisualAnswer.tsx:1), [AgentMarkdown.tsx](src/features/sessions/ui/AgentMarkdown.tsx:1), [operatorCommand.ts](src/features/sessions/model/operatorCommand.ts:44), [Composer.tsx](src/features/sessions/ui/Composer.tsx:1), [modeCommands.tsx](src/features/sessions/ui/modeCommands.tsx:1), [App.tsx](src/app/App.tsx:1), session.ts, sessionStore.ts, SessionPane.tsx, PaneTree.tsx, package.json (`@openuidev/lang-core` 1.2.1, `zod` 4.6.7)
- Decision: only OpenUI's parser (`lang-core`) is used, with our own renderer. `react-lang` was rejected: its peer `react-native` needs React 19.3, and it mounts a devtools widget in development builds.
- Commit: 57c812c2
- Verified: typecheck ✅ lint — (no ESLint config in the repo) tests ✅ (localTurnSubmission harness binds `visualMode`) build ✅ (OpenUI only in the lazy VisualAnswer chunk)

## 2026-12-06 17:51 IST — Taste canvas for chatcn.dev
- Type: docs
- What: A design-reference canvas in `taste/chatcn/` (13 pieces: palette, fonts, type scale, hero, buttons, search, cards, meter, depth, motion, and an example settings card), measured from chatcn.dev with original copy. `source.png` is the page screenshot, git-ignored.
- Why: user asked to extract the site's taste with /extract-taste.
- Files: [index.html](taste/chatcn/index.html), [canvas.js](taste/chatcn/canvas.js), [.gitignore](taste/chatcn/.gitignore)
- Commit: 014967b1
- Verified: Playwright check (no console errors, both fonts load, every piece rendered and compared with the source) ✅

## 2026-12-05 19:06 IST — Release 0.16.0-local91
- Type: chore
- Why: user asked to push and release after the Hari header and Process monitor work.
- What: version 0.16.0-local91, carrying L-476 (Hari More drop-up and one-line Sessions header) and L-477 (Process monitor labels, steady rows, visible stopping). Idle auto-stop with MCP servers left unchanged by choice.
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after bc329f08
- Verified: desktop tsc ✅ vitest 8,697 ✅ | Hari tsc ✅ lint ✅ vitest 455 ✅ (4 ProjectScreen and a watchFrames failure, pre-existing)

## 2026-12-05 18:51 IST — Process monitor: labels, steady rows, visible stopping (L-477)
- Type: fix
- What: The Process monitor shows a chat's saved label (the accent name) in accent, instead of its original title. Stop outlines the row with a dashed border and a spinner until the process has really exited (up to 15 s), then it shows Exited in its place for one refresh. Rows keep their order between refreshes; before, the host's unordered list could move rows as soon as one stopped.
- Why: user report: renamed chats were not recognisable, and a stopped row jumped below at once, making the others hard to read.
- Files: [ProcessMonitor.tsx](src/app/shell/ProcessMonitor.tsx), [processMonitorModel.ts](src/app/shell/processMonitorModel.ts), [ProcessMonitor.test.ts](src/app/shell/ProcessMonitor.test.ts)
- Commit: see git log
- Verified: desktop tsc ✅ vitest 8,697 ✅ | manual: rename a chat, open the monitor, stop a row

## 2026-12-05 18:31 IST — Hari: More drop-up menu and one-line Sessions header (L-476)
- Type: feat
- What: Tapping More on the bar opens a menu that rises from the tab (Monos, Tasks, Notes, Notifications, Settings) instead of a More page, so it sits under the right thumb; the More page has no heading and shows only if the app reopens on it. A project's Sessions page puts the project name, search and filter on one line; tapping search slides the field open over the name (transform and opacity only), and a tap elsewhere shrinks it back to an icon unless it holds text.
- Why: items 2–4 of the 2026-12-04 request, missed when only auto-hibernate (L-468) was built.
- Files: [MoreMenu.tsx](mobile/src/features/tabs/MoreMenu.tsx), [HariTabBar.tsx](mobile/src/features/tabs/HariTabBar.tsx), [more.tsx](mobile/src/app/(tabs)/more.tsx), [CollapsingSearch.tsx](mobile/src/features/sessions/CollapsingSearch.tsx), [SessionsPage.tsx](mobile/src/features/sessions/SessionsPage.tsx), [sessions.tsx](mobile/src/app/(tabs)/sessions.tsx)
- Commit: see git log
- Verified: Hari tsc ✅ lint ✅ vitest 455 ✅ (4 ProjectScreen failures and a watchFrames load failure, pre-existing) | manual: phone checks pending

## 2026-12-05 17:28 IST — Release 0.16.0-local90
- Type: chore
- Why: user asked to push and release after the MCP, Skills and Wake tile work. local89's build failed on a GitHub runner DNS error while installing Rust (nothing published), so this release also carries L-469 to L-472.
- What: version 0.16.0-local90, carrying L-469 to L-472 (from local89), L-473 (MCP page redesign), L-474 (Skills page redesign) and L-475 (Hari Wake computer tile).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 4d9af10e
- Verified: desktop tsc ✅ vitest 8,694 ✅ (iconCatalog timed out under load, passes alone) | Hari tsc ✅ vitest 455 ✅ (4 ProjectScreen and a watchFrames failure, pre-existing) | cargo check ✅ | gradle compileDebugKotlin ✅

## 2026-12-05 17:25 IST — Hari: Wake computer Quick Settings tile (L-475)
- Type: feat
- What: A second Quick Settings tile, "Wake computer", next to Send to computer. A tap sends Wake-on-LAN to the computer used last, without opening Hari, and shows a short message ("Wake signal sent (works on the computer's Wi-Fi)"). When Hari has not learned the computer's network cards yet, it says to open Hari once while the computer is on. Hari keeps a copy of the cards in native storage each time it learns them, so the tile works with the app closed.
- Why: user request: wake the computer from the control center without opening the app.
- Files: [HariWakeTile.kt](mobile/modules/hari-live/android/src/main/java/expo/modules/harilive/HariWakeTile.kt), [HariLiveModule.kt](mobile/modules/hari-live/android/src/main/java/expo/modules/harilive/HariLiveModule.kt) (`setWakeCards`), [AndroidManifest.xml](mobile/modules/hari-live/android/src/main/AndroidManifest.xml), [nativeLive.ts](mobile/src/features/liveUpdates/nativeLive.ts), [wakeStore.ts](mobile/src/features/pc/wakeStore.ts)
- Commit: see git log
- Verified: Hari tsc ✅ vitest 455 ✅ (4 ProjectScreen failures and a watchFrames load failure, pre-existing) | gradle compileDebugKotlin ✅ | manual: add the tile, tap with the computer off on the same Wi-Fi

## 2026-12-05 16:38 IST — Skill preview: open or delete each copy, copy-only toolbar (L-474)
- Type: change
- What: Each path in the skill preview has Open skill file and Delete buttons. Delete removes that copy's whole folder (the folder holding its SKILL.md), after a confirm that names the folder; the title-row Delete removes every copy. The modal stays open on a remaining copy and closes when none are left. A safety check refuses any SKILL.md whose folder is a skills root, a dot folder or near the drive root. Preview / Source is gone from the skill preview (it can't be edited in MonoCode); copying uses the hover copy on each heading, and Open skill file covers the full file.
- Why: user feedback.
- Files: [SkillPanel.tsx](src/features/skills/ui/SkillPanel.tsx), [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [skills.ts](src/features/skills/model/skills.ts) (`skillFolderOf`), tests
- Commit: uncommitted
- Verified: tsc ✅ vitest skills, settings, sessions, files ✅ | not run: build, desktop manual checks

## 2026-12-05 16:27 IST — Skill preview header, and sync only after Use as home (L-474)
- Type: fix
- What: The preview modal no longer has a Step picker (drag a card between step columns instead). The on/off switch, Copy path, Open folder and Delete sit on the title row beside Close (Preview / Source was later removed, see 16:38). Sync now copies nothing into provider folders until the user picks "Use as home", as AC-21 says; before, app start and every Skills page open copied all of ~/.agents/skills into ~/.claude/skills.
- Why: user feedback (unclear header, Step not needed there) and codex-theme-switcher showing up as a Claude skill, which the early sync had copied without consent.
- Files: [SkillPanel.tsx](src/features/skills/ui/SkillPanel.tsx), [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [skills.ts](src/features/skills/model/skills.ts), tests
- Commit: uncommitted
- Verified: tsc ✅ vitest skills, settings, sessions, files ✅ | not run: build, desktop manual checks

## 2026-12-05 16:13 IST — Skills preview opens in a modal (L-474)
- Type: fix
- What: The skill preview now opens in the shared Modal (large, centred, fits the window) instead of a side panel, so the page never shifts and the panel can't land in the wrong place. Escape or the close button closes it and returns focus to the card that opened it. This replaces the overlay panel from the 15:58 entry.
- Why: the overlay panel showed up over the left of the page and covered the settings sidebar; the user asked for a modal.
- Files: [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [SkillPanel.tsx](src/features/skills/ui/SkillPanel.tsx), [SkillsPage.test.ts](src/features/skills/ui/SkillsPage.test.ts), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: uncommitted
- Verified: tsc ✅ vitest settings + skills 676 ✅ | not run: build, desktop manual checks

## 2026-12-05 15:58 IST — MCP and Skills layout polish (L-473, L-474)
- Type: fix
- What: Skills: the preview panel now lies over the right side, so the list no longer jumps off centre when it opens. Each step section (and each provider section) folds from its whole header row, with a chevron at the right end and a smooth height reveal. MCP: "Save current as preset" moved to the right end of the filter and search row; the preset chips row shows only when presets exist; the empty status line no longer leaves a gap above the list. Provider badges use the app's rounded-md corners instead of full pills. Refresh keeps the list on screen (dimmed), spins its icon, reads "Refreshing…" and stays busy for at least 600 ms.
- Why: user feedback on the redesign (layout shift, folding, gap, button place, pill shape, refresh that looked like it did nothing).
- Files: [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [SkillPanel.tsx](src/features/skills/ui/SkillPanel.tsx), [McpSettings.tsx](src/features/settings/ui/McpSettings.tsx)
- Commit: uncommitted
- Verified: tsc ✅ vitest settings + skills 680 ✅ | not run: build, desktop manual checks

## 2026-12-05 15:40 IST — MCP and Skills review fixes and shared UI (L-473, L-474)
- Type: fix
- What: A skill's switch now turns off every copy of it (each provider folder), and sync no longer brings a turned-off copy back. Two moves at once no longer lose an off-list entry; Fix duplicates turns look-alikes off one at a time. A second sync waits for the running one and gets its result. Old local off lists move at app start, before the first sync. A slow "show secrets" reply can no longer land after Hide. Config view and Test connection only accept config files discovery found. Moving a folder copies and deletes only across drives; any other failure leaves it in place. The new MCP and Skills UI now uses the shared SecondaryButton, primary button style, SearchableSelect and SegmentedSwitch instead of one-off buttons, pills and native selects.
- Why: diff review of the redesign (race on index.json, reveal ordering, off moving one copy only, sync not waiting, migration only on the Skills page).
- Files: [manage.rs](src-tauri/src/skills/manage.rs), [library.rs](src-tauri/src/mcp/library.rs), [lib.rs](src-tauri/src/lib.rs), [skills.ts](src/features/skills/model/skills.ts), [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [SkillPanel.tsx](src/features/skills/ui/SkillPanel.tsx), [FixDuplicatesModal.tsx](src/features/skills/ui/FixDuplicatesModal.tsx), [McpServerPanel.tsx](src/features/settings/ui/McpServerPanel.tsx), [McpSettings.tsx](src/features/settings/ui/McpSettings.tsx), [McpAddServerModal.tsx](src/features/settings/ui/McpAddServerModal.tsx)
- Commit: uncommitted
- Verified: tsc ✅ vitest (settings, skills, codex, opencode, windowArgs) 1,186 ✅ cargo test mcp:: 59 ✅ skills:: 51 ✅ rustfmt (changed files) ✅ | not run: build, desktop manual checks

## 2026-12-05 15:12 IST — MCP and Skills pages redesign (L-473, L-474)
- Type: feature
- What: Settings → MCP now has one row per server with provider badges, copy between providers, a per-project switch, add and test, and presets. Settings → Skills has compact cards in By step, By provider and Most used views, a side panel, real on/off (the folder moves), ~/.agents/skills as a home that MonoCode copies to ~/.claude/skills, and a Fix duplicates dialog.
- Why: spec docs/specs/mcp-skills-redesign-plan.md. Skills turned off in MonoCode were still loaded by providers; MCP servers were listed once per provider with no way to copy or switch them per project.
- Files: [McpSettings.tsx](src/features/settings/ui/McpSettings.tsx), [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [skills/manage.rs](src-tauri/src/skills/manage.rs), [mcp/library.rs](src-tauri/src/mcp/library.rs) and the files listed in L-473 and L-474 of docs/LOCAL-FEATURES.md
- Commit: uncommitted
- Verified: tsc ✅ vitest (settings, skills, codex, opencode, windowArgs) 1,182 ✅ cargo test mcp:: 58 ✅ skills:: 47 ✅ rustfmt ✅ | not run: build, desktop manual checks (see the spec)

## 2026-12-04 20:53 IST — Release 0.16.0-local89
- Type: chore
- Why: user asked to commit and release after the Chats and sidebar work.
- What: version 0.16.0-local89, carrying L-469 (chats without a project, on desktop and in Hari), L-470 (sidebar views as list, grid or More), L-471 (Chats section) and L-472 (foldable sections with counts, More opens in place, chats kept out of Projects).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 1d97d5b6
- Verified: desktop tsc ✅ vitest 3,103 ✅ | Hari tsc ✅ vitest 455 ✅ (4 ProjectScreen failures and a watchFrames load failure, both pre-existing) | cargo check ✅ | manual: checklists in the L-471/L-472 reports

## 2026-12-04 20:44 IST — More row opens in place (L-472)
- Type: style
- What: With the sidebar views folded, hovering or clicking More now grows its list in place under the row and pushes the sections below down, instead of opening on top of them.
- Why: The user wanted the list to be part of the sidebar, not an overlay.
- Files: [SidebarNavGroup.tsx](src/app/shell/SidebarNavGroup.tsx), [SidebarNavGroup.test.ts](src/app/shell/SidebarNavGroup.test.ts)
- Commit: uncommitted
- Verified: tsc ✅ vitest src/app/shell 285 ✅ | lint — (no root ESLint config) | manual: pending

## 2026-12-04 20:36 IST — Foldable sidebar sections, and chats kept out of Projects (L-472)
- Type: feature, fix
- What: Pinned, Groups, Projects and Chats can each be folded from their heading, with a smooth open and close and a count beside the name while folded. Opening a chat with no project no longer lists its hidden folder under Projects, and the second panel (Sessions, Explorer, Changes) stays closed for it while the project rail is open.
- Why: Opening a chat showed its folder as a project and opened an empty Workspace panel; the user also asked for smooth folding with counts.
- Files: [SectionFoldHeader.tsx](src/shared/ui/SectionFoldHeader.tsx), [sidebarNavLayout.ts](src/app/shell/sidebarNavLayout.ts), [ProjectRail.tsx](src/app/shell/ProjectRail.tsx), [ChatPanel.tsx](src/features/sessions/ui/ChatPanel.tsx), [Sidebar.tsx](src/app/shell/Sidebar.tsx), [recents.ts](src/features/projects/model/recents.ts), [recents.test.ts](src/features/projects/model/recents.test.ts), [ChatPanel.section.test.ts](src/features/sessions/ui/ChatPanel.section.test.ts), [SidebarNavGroup.test.ts](src/app/shell/SidebarNavGroup.test.ts)
- Commit: uncommitted
- Verified: tsc ✅ vitest shell/sessions/settings/projects/shared ui 3,103 ✅ (140 unhandled ShareButton `listen` errors in Settings tests also occur on HEAD) | lint — (no root ESLint config) | manual: checklist in the task report

## 2026-12-04 20:17 IST — Chats headed like Projects, and a More row for folded views (L-471, L-470)
- Type: feature
- What: The New chat row is gone. Chats is now a section headed like Projects, with a + at the end of the same line, under Projects in the project rail (or under the project's sessions when the rail is closed). Folding the sidebar views now shows one "More" row with a stack icon, a dot when an item has news, and highlighted when one of them is open, instead of a strip of icons. Chats keep working on a local chat when the open project is on a remote machine.
- Why: The user asked for Chats to match Projects and for the folded views to read as one clear row.
- Files: [ChatPanel.tsx](src/features/sessions/ui/ChatPanel.tsx), [Sidebar.tsx](src/app/shell/Sidebar.tsx), [ProjectRail.tsx](src/app/shell/ProjectRail.tsx), [SidebarNavGroup.tsx](src/app/shell/SidebarNavGroup.tsx), [RailAction.tsx](src/app/shell/RailAction.tsx), [icons.tsx](src/shared/ui/icons.tsx), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [SidebarNavGroup.test.ts](src/app/shell/SidebarNavGroup.test.ts), [ChatPanel.section.test.ts](src/features/sessions/ui/ChatPanel.section.test.ts)
- Commit: uncommitted
- Verified: tsc ✅ vitest shell/sessions/settings 2,915 ✅ (140 unhandled ShareButton `listen` errors in Settings tests also occur on HEAD) | lint — (no root ESLint config) | manual: checklist in the task report

## 2026-12-04 20:10 IST — Chats in the sidebar (L-471)
- Type: feature
- What: The sidebar now lists chats that have no project in a foldable Chats section under the current project's sessions, with a + to start one, and a New chat row under Search. Both can be hidden in Settings → Layout → Chats in the sidebar. Pinning, renaming, archiving or deleting such a chat updates the list at once.
- Why: On desktop there was no visible way to start or find a chat without a project.
- Files: [ChatPanel.tsx](src/features/sessions/ui/ChatPanel.tsx), [Sidebar.tsx](src/app/shell/Sidebar.tsx), [ProjectRail.tsx](src/app/shell/ProjectRail.tsx), [sidebarNavLayout.ts](src/app/shell/sidebarNavLayout.ts), [App.tsx](src/app/App.tsx), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [settings.ts](src/features/settings/model/settings.ts), [ChatPanel.section.test.ts](src/features/sessions/ui/ChatPanel.section.test.ts), [SidebarNavGroup.test.ts](src/app/shell/SidebarNavGroup.test.ts)
- Commit: uncommitted
- Verified: tsc ✅ vitest shell/sessions/settings 2,920 ✅ (104+36 unhandled ShareButton `listen` errors in SettingsView tests also occur on HEAD) | lint — (no root ESLint config) | manual: checklist in the task report

## 2026-12-04 19:32 IST — Chats without a project, and sidebar views as a list, grid or fold (L-469, L-470)
- Type: feature
- What: A chat with no project keeps a hidden folder, now made only when the agent first runs and deleted together with the chat. If the folder holds files, deleting asks first, shows how many, and offers Open folder. Hari shows these chats under a Chats entry at the top of its drawer and can start and delete them. The sidebar's top items can be shown as an icon grid that fits the width, or folded into one row that opens on hover. The 28 empty leftover folders were removed once by hand (3 belonging to live chats kept).
- Why: New chat made a folder every time, and deleting a chat left it behind (31 had piled up). Hari had no way to see or start chats without a project. The sidebar's growing list of views took a lot of room.
- Files: [fs.rs](src-tauri/src/fs.rs), [harness.rs](src-tauri/src/harness.rs), [pty.rs](src-tauri/src/pty.rs), [session_store.rs](src-tauri/src/session_store.rs), [mobile_access.rs](src-tauri/src/mobile_access.rs), [lib.rs](src-tauri/src/lib.rs), [fs.ts](src/platform/tauri/fs.ts), [DeleteSessionDialog.tsx](src/features/sessions/ui/DeleteSessionDialog.tsx), [App.tsx](src/app/App.tsx), [mobileWorkspace.ts](src/features/mobile/model/mobileWorkspace.ts), [useMobileWorkspace.ts](src/features/mobile/hooks/useMobileWorkspace.ts), [SidebarNavGroup.tsx](src/app/shell/SidebarNavGroup.tsx), [sidebarNavLayout.ts](src/app/shell/sidebarNavLayout.ts), [RailAction.tsx](src/app/shell/RailAction.tsx), [Sidebar.tsx](src/app/shell/Sidebar.tsx), [ProjectRail.tsx](src/app/shell/ProjectRail.tsx), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [settings.ts](src/features/settings/model/settings.ts); Hari [chats.ts](mobile/src/features/workspace/chats.ts), [deleteWarning.ts](mobile/src/features/sessions/deleteWarning.ts), [selection.ts](mobile/src/features/connection/selection.ts), [WorkspacePicker.tsx](mobile/src/features/connection/WorkspacePicker.tsx), [ProjectScreen.tsx](mobile/src/features/workspace/ProjectScreen.tsx), [SessionToolbar.tsx](mobile/src/features/sessions/SessionToolbar.tsx), [useSessionActions.ts](mobile/src/features/sessions/useSessionActions.ts), [types.ts](mobile/src/features/workspace/types.ts), [tasks/index.tsx](mobile/src/app/tasks/index.tsx), [task-edit/[taskId].tsx](mobile/src/app/task-edit/[taskId].tsx)
- Commit: uncommitted
- Verified: desktop tsc ✅ vitest 8,620/8,621 (one Whiteboard icon test timed out under full load, passes alone) ✅ cargo mobile_access/scratch 10 ✅ | Hari tsc ✅ lint ✅ vitest 455/459 (4 ProjectScreen + watchFrames failures also fail on HEAD) | desktop lint — (no root ESLint config) | manual: desktop and Hari checklist in the task report
## 2026-12-04 12:48 IST — Release 0.16.0-local88
- Type: chore
- Why: user asked to push and release after configurable auto-hibernate.
- What: version 0.16.0-local88, carrying L-468 (configurable auto-hibernate, on-top countdown, phone countdown card).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after e196ae4e
- Verified: desktop tsc ✅ vitest 547 ✅ cargo idle_hibernate/window ✅ Hari tsc/lint/vitest ✅ Kotlin ✅ | manual: checklist in the L-468 report

## 2026-12-04 12:45 IST — Configurable auto-hibernate with a countdown on top of everything (L-468)
- Type: feature
- What: Auto-hibernate now has settings on the desktop (Settings → General) and in Hari (Settings → Computer): on/off, idle time (default 10 min) and countdown (default 1 min). The computer is idle when no chat is working and the keyboard and mouse are untouched. The countdown shows in a small glass pill above every app (hidden from screen sharing), on the moon button, on Hari's Control tile, and as a phone notification with a live countdown and Stop. Stop snoozes everywhere and the feature stays on.
- Why: the old version was one-shot with fixed 2 min / 30 s times, and its notice was only inside MonoCode, so a countdown went unseen during a meeting with the app hidden.
- Files: [idle_hibernate.rs](src-tauri/src/idle_hibernate.rs), [window.rs](src-tauri/src/window.rs), [lib.rs](src-tauri/src/lib.rs), [mobile_pc.rs](src-tauri/src/mobile_pc.rs), [mobile_pc_extra.rs](src-tauri/src/mobile_pc_extra.rs), [IdleHibernate.tsx](src/app/shell/IdleHibernate.tsx), [idleHibernateModel.ts](src/app/shell/idleHibernateModel.ts), [HibernateCountdown.tsx](src/app/shell/hibernate-countdown/HibernateCountdown.tsx), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), Hari [idleHibernate.ts](mobile/src/features/pc/idleHibernate.ts), [DeviceControls.tsx](mobile/src/features/pc/DeviceControls.tsx), [settings/index.tsx](mobile/src/app/settings/index.tsx), [LiveUpdates.tsx](mobile/src/features/liveUpdates/LiveUpdates.tsx), [liveCards.ts](mobile/src/features/liveUpdates/liveCards.ts), [HariLive.kt](mobile/modules/hari-live/android/src/main/java/expo/modules/harilive/HariLive.kt)
- Commit: uncommitted
- Verified: desktop tsc ✅ vitest 547 (settings, model, windowArgs) ✅ cargo test idle_hibernate/window 28 ✅ | Hari tsc ✅ lint ✅ vitest 20 ✅ Kotlin compile ✅ | desktop lint — (no root ESLint config) | manual desktop and phone checks pending

## 2026-12-04 00:25 IST — Release 0.16.0-local87
- Type: chore
- Why: user asked to push and release after Tasks mode in Interactive Claude.
- What: version 0.16.0-local87, carrying L-465 (draft modal effort, two-row toolbar), L-466 (+ menu Tasks row explains a refusal) and L-467 (Tasks mode and Operator in Interactive Claude).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 55e6df87
- Verified: desktop tsc ✅ vitest 1102 (related) ✅ cargo control/claude_interactive ✅ | manual: desktop checklist in the L-467 report

## 2026-12-04 00:12 IST — Tasks mode and Operator in Interactive Claude (L-467)
- Type: feature
- What: Interactive Claude chats can turn on Tasks mode and use /operator. Claude's terminal now starts with the chat's app CLI key, and turns typed straight into the terminal can use it while the mode is on. Turning Tasks off (with Operator off) closes access at once. The + menu no longer says "Needs Structured mode".
- Why: the Interactive terminal was started without the app CLI's address and key, so `tasks.*` failed, and the app refused the toggle.
- Files: [control.rs](src-tauri/src/control.rs), [claude_interactive.rs](src-tauri/src/claude_interactive.rs), [registry.ts](src/integrations/harness/core/registry.ts), [claudeAdapter.ts](src/integrations/harness/providers/claude/claudeAdapter.ts), [claudeInteractive.ts](src/integrations/harness/providers/claude/claudeInteractive.ts), [types.ts](src/integrations/harness/core/types.ts), [App.tsx](src/app/App.tsx), [Composer.tsx](src/features/sessions/ui/Composer.tsx)
- Commit: uncommitted
- Verified: typecheck ✅ lint — tests ✅ (vitest 1102; cargo control 7, claude_interactive 17) build — (desktop check pending)

## 2026-12-03 23:54 IST — + menu Tasks row says why it cannot turn on (L-466)
- Type: fix
- What: In the chat's + menu, Tasks is disabled with a short reason when the chat cannot use it (Interactive Claude, or a removed worktree), instead of a click that seems to do nothing.
- Why: the refusal message went into the chat history, so Tasks looked broken next to Operator, which attaches straight away.
- Files: [Composer.tsx](src/features/sessions/ui/Composer.tsx)
- Commit: uncommitted
- Verified: typecheck ✅ lint — (desktop ESLint config needs migrating) tests ✅ (Composer.test.ts: 56) build —

## 2026-12-03 23:41 IST — Draft modal: effort visible, two-row toolbar (L-465)
- Type: fix
- What: The Add / Edit Draft and Work on… modal now shows the model picker's Structured / Interactive switch and the Effort slider (they were hidden below the fold). Its toolbar has two rows so the pickers and buttons are not squeezed, and the model button shows the chosen effort.
- Why: the composer was capped at 520px with its overflow clipped, so in the modal the effort row was cut off; the one-row toolbar truncated Permissions.
- Files: [QuickComposer.tsx](src/features/quick-composer/ui/QuickComposer.tsx), [QuickModelSelector.tsx](src/features/quick-composer/ui/QuickModelSelector.tsx), [quickEffort.ts](src/features/quick-composer/model/quickEffort.ts)
- Commit: uncommitted
- Verified: typecheck ✅ lint — (desktop ESLint config needs migrating) tests ✅ (quick-composer, session-board: 201) build —

## 2026-12-02 22:13 IST — Release 0.16.0-local86
- Type: chore
- Why: user asked to push and release after the Appearance move and live wallpapers.
- What: version 0.16.0-local86, carrying L-459 and L-460 (pinned strip, Tasks status sections), L-461 (classic blur removed), L-462 (Spotlight starts on click), L-463 (look switches in Appearance, Single/Slideshow wallpaper) and L-464 (live video wallpapers).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after a9dc1097
- Verified: desktop tsc ✅ full vitest 8605 ✅ cargo check ✅ | manual: desktop checklist in the L-463/L-464 report

## 2026-12-02 22:11 IST — Look switches move to Appearance; live wallpapers (L-463, L-464)
- Type: feature
- What: Settings → Appearance gets a Wallpaper group with a Single / Slideshow switch (Single: one picture or video; Slideshow: folder, interval, random order), plus Wallpaper drift and Accent from wallpaper, and a new Effects group with Working edge, Coloured prompt ticks, Grain texture, Cursor light, Spotlight while writing and Accent hover. Experimentation keeps Words ease in and Finish moments. The wallpaper can now be a video (MP4, WebM, M4V) that plays muted on a loop, pauses when the window is hidden and stays still with reduced motion.
- Why: the look switches that proved useful belong in Appearance, and the slideshow needed to be a clear choice next to a single wallpaper; videos were requested as live wallpapers.
- Files: [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [lookExperimentFlags.ts](src/features/settings/model/lookExperimentFlags.ts), [settings.ts](src/features/settings/model/settings.ts), [appearance.ts](src/features/settings/model/appearance.ts), [WallpaperVideo.tsx](src/app/shell/WallpaperVideo.tsx), [App.tsx](src/app/App.tsx), [index.css](src/styles/index.css), [fs.rs](src-tauri/src/fs.rs), [fs.ts](src/platform/tauri/fs.ts)
- Commit: uncommitted
- Verified: typecheck ✅ lint — (desktop ESLint config needs migrating) tests ✅ (settings, styles, windowArgs, shell, sessions) cargo check ✅ build —

## 2026-12-02 22:05 IST — Classic Windows blur removed; Spotlight starts on click (L-461, L-462)
- Type: fix
- What: The Classic Windows blur switch is gone; the window always uses the normal glass. Spotlight while writing now dims the sidebars as soon as you click into the composer or start typing, instead of after a long prompt, and they come back when you send or leave the composer.
- Why: With Classic blur on, the installed app showed solid black instead of glass, and turning the switch off didn't bring the glass back until a restart (Tauri's blur sets an accent flag that current Windows 11 paints black). Spotlight looked like it missed clicks because it waited for 160 characters.
- Files: [window.rs (lines 223–231, 236–262)](src-tauri/src/window.rs:223), [appearance.ts (syncNativeGlass)](src/features/settings/model/appearance.ts), [lookExperimentFlags.ts](src/features/settings/model/lookExperimentFlags.ts), [lookExperiments.ts (startSpotlight)](src/features/settings/model/lookExperiments.ts), [lookExperiments.spotlight.test.ts](src/features/settings/model/lookExperiments.spotlight.test.ts)
- Commit: uncommitted
- Verified: typecheck ✅ lint — (desktop ESLint config needs migrating) tests ✅ (settings: 534 passed) cargo check ✅ rustfmt ✅ | manual: glass after install; spotlight on click, on typing, off on send and on leaving the composer

## 2026-12-02 19:23 IST — Pinned strip collapses; clearer Tasks status sections (L-459, L-460)
- Type: fix
- What: A closed pinned item is one line again; opening it shows the pin in its own glass panel below. In the Tasks tab, By status headings are tinted pills that fold their section, with the tasks indented under them.
- Why: The closed pin still took the open pin's height, showing a large empty blurred block; status headings looked like task rows.
- Files: [PinnedStrip.tsx](src/features/sessions/ui/PinnedStrip.tsx), [SessionTasksTab.tsx](src/features/sessions/ui/SessionTasksTab.tsx), [sessionTasksView.ts](src/features/sessions/model/sessionTasksView.ts)
- Commit: uncommitted
- Verified: typecheck ✅ lint — (desktop ESLint config needs migrating) tests ✅ (sessions: 2086 passed) build —

## 2026-12-02 14:42 IST — Release 0.16.0-local85
- Type: chore
- Why: user asked to push and release after the Tasks tab and model picker work.
- What: version 0.16.0-local85, carrying L-454 (Working dock labels), L-455 (one-click provider switch), L-456 (Tasks tab Status filter and By status), L-457 (gliding overview lists) and L-458 (Accent hover experiment).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 80527e83
- Verified: desktop tsc ✅ full vitest 8595 ✅ cargo check ✅ | manual: desktop checklist in the L-456–L-458 report

## 2026-12-02 14:40 IST — Tasks tab Status filter and By status; gliding overview lists; Accent hover experiment (L-456, L-457, L-458)
- Type: feature
- What: The Session overview's Tasks tab has a Status checklist (all ticked at first; untick Completed to hide finished tasks) and a By status button that splits This chat and Project by status. Both are remembered. The Tasks and Notes lists now use the gliding hover. A new experiment, Accent hover, tints hover and selected fills with the accent colour.
- Why: A long list of finished tasks buried the open ones, the overview rows flashed instead of gliding like other lists, and the grey hover was wanted in the accent.
- Files: [sessionTasksView.ts](src/features/sessions/model/sessionTasksView.ts), [SessionTasksViewControls.tsx](src/features/sessions/ui/SessionTasksViewControls.tsx), [SessionTasksTab.tsx](src/features/sessions/ui/SessionTasksTab.tsx), [SessionNotesTab.tsx](src/features/sessions/ui/SessionNotesTab.tsx), [OverviewItemRow.tsx](src/features/sessions/ui/OverviewItemRow.tsx), [lookExperimentFlags.ts](src/features/settings/model/lookExperimentFlags.ts), [index.css](src/styles/index.css)
- Commit: uncommitted
- Verified: typecheck ✅ lint — (desktop ESLint config needs migrating) tests ✅ (sessions, settings, tasks: 2788 passed; unhandled Tauri-mock errors in TasksView/SettingsView tests also on HEAD) build —

## 2026-12-02 14:23 IST — Working dock labels; one-click provider switch in the model picker (L-454, L-455)
- Type: feature
- What: The sidebar's Working dock now shows a chat's saved label, in the accent, like the chat list. In the model picker, another provider's tab now offers its account and, for Claude, Structured or Interactive; they apply with the model you pick. Changing the account of a provider switch not sent yet applies at once instead of opening the Continue card.
- Why: Switching a Gemini chat to Claude landed on the default account in the last mode, and fixing the account then asked to continue the chat, though the new provider starts fresh anyway.
- Files: [LiveAgentsPreview.tsx](src/features/sessions/ui/LiveAgentsPreview.tsx), [ModelPicker.tsx](src/features/sessions/ui/ModelPicker.tsx), [App.tsx](src/app/App.tsx), [SessionPane.tsx](src/features/sessions/ui/SessionPane.tsx), [Composer.tsx](src/features/sessions/ui/Composer.tsx), [PaneTree.tsx](src/features/workspace/ui/PaneTree.tsx), [MonoSettingsDialog.tsx](src/features/monos/ui/MonoSettingsDialog.tsx); tests in LiveAgentsPreview.test.ts and ModelPicker.test.ts
- Commit: uncommitted
- Verified: typecheck ✅ lint — (desktop ESLint config needs migrating) tests ✅ (sessions, monos, app, workspace: 3172 passed) build —

## 2026-12-02 14:08 IST — Release 0.16.0-local84
- Type: chore
- Why: user asked to push and release after the Hari overview work.
- What: version 0.16.0-local84, carrying L-452 (Hari read-only Session overview), L-453 (Hari pinned strip), L-450 (Hari chat labels in the accent) and L-451 (Tasks and Go on in split panes).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after c81b262f
- Verified: desktop tsc ✅ full vitest 8590 ✅ (one flaky failure on the first run, passed on rerun) cargo check ✅ Hari tsc ✅ Hari lint ✅ | manual: phone checklist in the L-452 spec

## 2026-12-02 13:44 IST — Hari: read-only Session overview and pinned strip (L-452, L-453)
- Type: feature
- What: On the phone, a chat's menu has Overview. It opens a sheet with the desktop overview's Summary, Timeline, Bookmarks, Files, Tasks and Notes, read-only, with pull to refresh. Bookmarks pinned on the desktop show as a strip above the composer; tapping it opens Bookmarks.
- Why: user request to see the Session overview and pinned items on the phone (phase 1, read-only).
- Files: [mobileSessionOverview.ts](../../src/features/mobile/model/mobileSessionOverview.ts), [useMobileWorkspace.ts](../../src/features/mobile/hooks/useMobileWorkspace.ts), [mobile_access.rs](../../src-tauri/src/mobile_access.rs), [SessionOverviewScreen.tsx](../../mobile/src/features/sessions/SessionOverviewScreen.tsx), [sessionOverview.ts](../../mobile/src/features/sessions/sessionOverview.ts), [PinnedStrip.tsx](../../mobile/src/features/sessions/PinnedStrip.tsx), [session-overview/](../../mobile/src/app/session-overview/_layout.tsx), [SessionToolbar.tsx](../../mobile/src/features/sessions/SessionToolbar.tsx), [ProjectScreen.tsx](../../mobile/src/features/workspace/ProjectScreen.tsx); spec [hari-session-overview.md](../specs/hari-session-overview.md)
- Commit: uncommitted
- Verified: desktop tsc ✅ cargo check ✅ vitest (mobile, windowArgs: 124) ✅ Hari tsc ✅ Hari lint ✅ | manual: phone checks pending

## 2026-12-02 13:29 IST — Tasks in split panes (L-451); chat labels on Hari (L-450)
- Type: fix, feature
- What: Chats in a workspace pane layout had no Tasks item in the + menu (so no Go on either), because the pane layout did not pass the Tasks and Go on handlers to its chats; it does now. Hari now shows a chat's desktop label in place of its title, in the accent colour, on session cards, the running list, finished cards and the live pill.
- Why: user report: Tasks missing from the + menu; labels showed only on desktop.
- Files: [PaneTree.tsx](../../src/features/workspace/ui/PaneTree.tsx), [mobileWorkspace.ts](../../src/features/mobile/model/mobileWorkspace.ts) (`mobileSessionLabel`), [types.ts](../../mobile/src/features/workspace/types.ts), [sessionTitle.ts](../../mobile/src/features/sessions/sessionTitle.ts), [SessionCard.tsx](../../mobile/src/features/sessions/SessionCard.tsx), [FinishedSessions.tsx](../../mobile/src/features/sessions/FinishedSessions.tsx), [LiveSessions.tsx](../../mobile/src/features/sessions/LiveSessions.tsx), [running.tsx](../../mobile/src/app/(tabs)/running.tsx); tests `PaneTree.sessionProps.test.ts`, `mobileSessionLabel.test.ts`
- Commit: uncommitted
- Verified: desktop tsc ✅ Hari tsc ✅ Hari lint ✅ vitest (mobile, workspace, windowArgs: 482) ✅ | manual: Tasks in + menu of a pane chat; label in accent on Hari

## 2026-12-02 13:08 IST — Release 0.16.0-local83
- Type: chore
- Why: user asked to push and release once the Aside link work was done.
- What: version 0.16.0-local83, carrying L-449 (Aside link: one conversation, steps in the reply, lighter prompts, attachments) and L-445–L-448 (wallpaper blur, collapse opened notes and tasks, Spotlight click, look experiments round two).
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after d9be7092
- Verified: desktop tsc ✅ full vitest 8575 ✅ cargo check ✅ cargo test aside_link ✅ | manual: checklist in the L-449 spec

## 2026-12-02 13:07 IST — Aside link: one conversation, visible steps, lighter prompts (L-449)
- Type: feature
- What: Hari replies in Aside list the agent's steps as lines instead of an empty "Thinking…" row. Messages typed in MonoCode for an Aside chat go through `aside session resume`, so Aside shows them; when Aside can't take one, the chat shows "Open Aside to continue this chat" with Open Aside and Retry. The page note is sent only when it changes and the side-panel guide once per session (the bubble shows a Page chip). Sessions are found by Aside's chat ID; pictures and files attached in Aside become real attachments.
- Why: user reported the empty Thinking row and that Hari-side messages never appeared in Aside; chose the six stable improvements over a relay.
- Files: [asideReply.ts](../../src/features/aside-link/model/asideReply.ts), [asideRequest.ts](../../src/features/aside-link/model/asideRequest.ts), [asideConversations.ts](../../src/features/aside-link/model/asideConversations.ts), [asideResume.ts](../../src/features/aside-link/model/asideResume.ts), [asideSendState.ts](../../src/features/aside-link/model/asideSendState.ts), [AsideLinkBar.tsx](../../src/features/aside-link/ui/AsideLinkBar.tsx), [useAsideLink.ts](../../src/features/aside-link/hooks/useAsideLink.ts), [App.tsx](../../src/app/App.tsx), [SessionPane.tsx](../../src/features/sessions/ui/SessionPane.tsx), [AgentTranscript.tsx](../../src/features/sessions/ui/AgentTranscript.tsx), [aside_link.rs](../../src-tauri/src/aside_link.rs), spec [aside-link-sync-plan.md](../specs/aside-link-sync-plan.md)
- Commit: d9be7092
- Verified: desktop tsc ✅ vitest full (8575 passed; iconCatalog timed out under load, passes alone) ✅ windowArgs ✅ cargo fmt/check ✅ cargo test aside_link (11) ✅ | manual: see spec checklist

## 2026-12-02 12:46 IST — Look experiments round two (L-448)
- Type: feature
- What: Slideshow cross-fades between pictures instead of fading through a dark frame, picks pictures in random order by default (Random order switch), and offers 15 s, 30 s, 45 s, 1, 2, 5, 10, 15, 30 min and 1 h. Cursor light is a small focused glow (screen blend in dark, accent in light). Grain texture gets a strength slider (default 40%; the old fixed strength was invisible). Coloured prompt ticks now colour by what the turn did (red failed, green changed files, amber made a plan, accent ran commands) and the hover card shows a line like "Changed 3 files · Ran 2 commands". Chat mood glow and Project colour experiments removed.
- Why: user feedback after trying the experiments.
- Files: [lookExperiments.ts](../../src/features/settings/model/lookExperiments.ts), [lookExperimentFlags.ts](../../src/features/settings/model/lookExperimentFlags.ts), [turnMood.ts](../../src/features/sessions/model/turnMood.ts), [PromptOutline.tsx](../../src/features/sessions/ui/PromptOutline.tsx), [SessionPane.tsx](../../src/features/sessions/ui/SessionPane.tsx), [SettingsView.tsx](../../src/features/settings/ui/SettingsView.tsx) (`SlideshowSettingsRows`, `GrainStrengthRow`), [index.css](../../src/styles/index.css) (look experiments block); tests `turnMood.test.ts`, `lookExperimentFlags.slideshow.test.ts`, `lookExperiments.spotlight.test.ts`
- Commit: uncommitted
- Verified: desktop tsc ✅ vitest (settings, sessions/ui, turnMood, styles: 1351) ✅ | manual: slideshow fade with no dark frame, random order, 15 s interval; cursor light; grain slider; tick colours and card line

## 2026-12-02 12:32 IST — Blur behind the wallpaper; collapse opened notes and tasks; Spotlight click (L-445, L-446, L-447)
- Type: fix
- What: (1) With a wallpaper or slideshow on the dark glass, the solid fill under the wallpaper now follows Sidebar opacity, so the window blur shows through (it was hidden behind that fill). (2) An opened note or task in the Session overview gets a bar with a faint fill and clearer line, and a Collapse chevron at its right end; collapsing slides the half back down. Task rows centre the status icon on the title. (3) Spotlight while writing plays the Settings toggle click when you click into the composer.
- Why: user reported no background blur in local-82 even with Classic blur on, no way to close an opened note or task, a faint separator, misaligned task icons, and asked for the Spotlight click.
- Files: [index.css](../../src/styles/index.css) (wallpaper base, L-445), [insetWallpaper.test.ts](../../src/styles/insetWallpaper.test.ts), [OverviewItemRow.tsx](../../src/features/sessions/ui/OverviewItemRow.tsx), [ZenItemBar.tsx](../../src/features/zen/ui/ZenItemBar.tsx), [TaskPeekPane.tsx](../../src/features/tasks/ui/TaskPeekPane.tsx), [SessionNotesTab.tsx](../../src/features/sessions/ui/SessionNotesTab.tsx), [SessionTasksTab.tsx](../../src/features/sessions/ui/SessionTasksTab.tsx), [lookExperiments.ts](../../src/features/settings/model/lookExperiments.ts), [lookExperimentFlags.ts](../../src/features/settings/model/lookExperimentFlags.ts), [lookExperiments.spotlight.test.ts](../../src/features/settings/model/lookExperiments.spotlight.test.ts)
- Commit: uncommitted
- Verified: desktop tsc ✅ vitest (styles, settings, sessions/ui, zen, tasks, windowArgs: 1554) ✅ (280 unhandled Tauri-invoke errors in SettingsView/TasksView tests are the same on the untouched baseline) | manual: blur with Classic blur on and wallpaper below 100%; collapse animation; icon alignment; composer click sound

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

---

Closed 2026-12-11 09:22 IST · last commit bdf66df9 · continues in [CHANGELOG-07.md](CHANGELOG-07.md)
