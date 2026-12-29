# Changelog 07 — MonoCode Windows fork

Started 2026-12-11 09:22 IST after [CHANGELOG-06.md](CHANGELOG-06.md) (last commit bdf66df9). Newest first.

## 2026-12-29 10:20 IST — A message that never got sent says so, with Resend (L-584, L-585)
- Type: fix, feature
- Why: prompts to Interactive Claude failed to send in several projects and were announced as finished. Long drafts scrolled the input box out of the hidden terminal; a pasted image path made Claude receive the lines out of order; one failure locked the chat.
- What: all three causes fixed. A failed message shows "Not sent" and Resend left of Copy, survives a restart, and raises an alert that stays. The bell, the computer and the phone say Failed. An approval or question is now recorded as such in the bell (it said Finished). Top-right alerts start below the window buttons.
- Trade-off: an image path typed in a message stays as text; Claude opens the file itself.
- Files: [unsentMessage.ts](src/features/sessions/model/unsentMessage.ts), [App.tsx](src/app/App.tsx), [ApprovalToasts.tsx](src/features/sessions/ui/ApprovalToasts.tsx), [AgentTranscript.tsx](src/features/sessions/ui/AgentTranscript.tsx), [notifications.ts](src/features/notifications/model/notifications.ts), [layers.ts](src/shared/lib/layers.ts), [claudeInteractive.ts](src/integrations/harness/providers/claude/claudeInteractive.ts), [interactive_delivery.rs](src-tauri/src/interactive_delivery.rs), Hari [notificationFeed.ts](mobile/src/features/notifications/notificationFeed.ts)
- Spec: [unsent-messages-plan.md](../specs/unsent-messages-plan.md)
- Verified: tsc (also in a clean copy), desktop, phone, host and Rust tests | manual: the list in the spec
- Commit: `91706727`, released as `0.16.2-local15`

## 2026-12-29 08:45 IST — The desktop installer builds again (L-573)
- Type: fix
- Why: the 0.16.2-local13 build failed and was never published. `findLast` is newer than the ES2022 the project allows. The local type check missed it, because `E:/Developing/node_modules` (outside the repo) holds a `type-fest` that turns on the newest JavaScript types.
- What: an ordinary loop instead. No behaviour change. Everything listed for 0.16.2-local13 ships in 0.16.2-local14.
- Files: [replyPicks.ts](src/features/sessions/model/replyPicks.ts)
- Verified: `npm ci` and tsc in a clean copy outside `E:/Developing`, as GitHub does it, and the reply tests.
- Commit: see this entry's commit; released as 0.16.2-local14

## 2026-12-28 22:24 IST — The Resources branch joins the release, with two phone files renamed (L-578, L-579)
- Type: merge and fix
- Why: L-578 to L-583 were built on `feature/happy-euler-dpqbyg` on Linux. Two pairs of phone files differed only in capitals, which Windows treats as one name, so the phone type check and lint failed there.
- What: merged the branch with the checkbox work (L-573, L-574, L-577). `CloudSync.tsx` is now `CloudAutoSync.tsx`, and `ResourceFiles.tsx` is `ResourceFileViews.tsx`. No behaviour change.
- Files: [CloudAutoSync.tsx](mobile/src/features/cloud/CloudAutoSync.tsx), [ResourceFileViews.tsx](mobile/src/features/resources/ResourceFileViews.tsx)
- Verified: tsc (both), phone lint, desktop, phone, host and Rust tests, and the web build. Four desktop and five host tests failed while everything ran at once, and pass on their own. The desktop app and a real phone are left to try.
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-28 12:10 IST — Resources: type dropdown on the phone, readable menus, whole push times (L-529, L-579)
- Type: change and fixes
- Why: asked for by Nakul after seeing the screens. The phone's type tabs ran off the edge; light text on clear glass was lost when a menu opened over a bright picture; push times read "11:00 A".
- What:
  - Phone: one Type button, "All types 10", opens the list with counts. It is Learn's topic dropdown, now shared.
  - Computer: the Type, Filter and Sync menus of the Resources page have a nearly solid backing in dark mode. Light mode was solid already.
  - Settings → Resources: the push and analysis times are as wide as their text.
- Files: [Dropdown.tsx](mobile/src/ui/Dropdown.tsx), [phone Resources list](mobile/src/app/resources/index.tsx), [phone Learn screen](mobile/src/app/learn/index.tsx), [Popover.tsx](src/shared/ui/Popover.tsx) (`firm`), [ResourceSyncButton.tsx](src/features/resources/ui/ResourceSyncButton.tsx), [ResourcesSettings.tsx](src/features/resources/ui/ResourcesSettings.tsx)
- Decision: only these three menus are firmer; the glass elsewhere stays as set in Appearance.
- Verified: `tsc` (both), phone lint, 9377 desktop, 603 phone and 114 host tests, the web build and the Android bundle. Both were opened in Chromium with sample items: the phone list, its dropdown and picking Links; the computer's three menus, dark and light, and the settings page. Not opened: the installed apps, a real phone.
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-28 11:57 IST — Resources: the type tabs are a dropdown (L-529)
- Type: change
- Why: asked for by Nakul. The six tabs also ran under Fetch and Analyse in windows narrower than about 1650 px, and squeezed the search box.
- What: one dropdown beside search, "All types 10", with the count of each type in its list. The buttons on the right move to a second row when there is no room, instead of overlapping.
- Files: [ResourcesView.tsx](src/features/resources/ui/ResourcesView.tsx), [SearchableSelect.tsx](src/shared/ui/SearchableSelect.tsx) (new `toolbar` look)
- Decision: the composer's picker keeps its tabs; the phone's list followed in the entry above.
- Verified: `tsc`, 9377 desktop tests and the web build. The page was opened in Chromium with sample items at seven widths from 760 to 1920 px: nothing overlaps, and picking a type works. Not opened in the installed app.
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-28 04:01 IST — Analyse can only read and search (L-583)
- Type: security
- Why: saved pages, posts and transcripts are written by strangers, and one could hide instructions for the AI. The hidden analysis chat had full access to the computer, with only its prompt to stop it.
- What:
  - The analysis can search the web, open pages and read files in the item's own folder. Commands, changes, MCP servers and questions are off, held by the provider and not by the prompt.
  - It no longer runs the app's command to save. It replies with the result, and the app saves only the tags and the analysis, to the item it asked about.
  - Text in an item can't pull in other files, notes or skills. Claude Code used to paste in the file behind any `@/path` in a prompt.
  - Only Claude, Codex and OpenCode are offered, because the others can't be limited. If another one was chosen, Settings and a manual run say so, and automatic runs don't start.
  - Codex can't open files without commands, so it gets the item's first 4 pictures attached.
- Files: [researchOnly.ts](src/integrations/harness/core/researchOnly.ts), [claudeProtocol.ts](src/integrations/harness/providers/claude/claudeProtocol.ts), [codexProtocol.ts](src/integrations/harness/providers/codex/codexProtocol.ts), [opencodeProtocol.ts](src/integrations/harness/providers/opencode/opencodeProtocol.ts), [resourceTool.ts](src/features/resources/model/resourceTool.ts), [useResourceAnalysis.ts](src/app/hooks/useResourceAnalysis.ts), [ResourceAnalysisSettings.tsx](src/features/resources/ui/ResourceAnalysisSettings.tsx)
- Decision: keep web search, page opening and file reading, so the write-up still has its details; drop the shell instead of filtering commands.
- Verified: `tsc`, 9376 desktop tests, host tests and the web build. The current Claude, Codex and OpenCode programs were run with the app's own settings against a pretend AI that tried commands, file changes, an MCP tool and a file outside the folder, with user settings that allow everything: all blocked, the item's file and page opening still worked (Codex has web search only). Two tests timed out in the full run on a busy machine and pass on their own. Not tried: a real analysis with a real account, Windows, OpenCode 2.
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-28 01:25 IST — GitHub's checks pass again; Analyse waits for the content (L-582)
- Type: fix
- Why: every check on the pull request was red, mostly from before it, so a real problem could hide among them. And a new save could be analysed before its text had arrived.
- What:
  - macOS: `mono_chat.rs` did not compile. AlmaLinux: the web build ran out of memory (Node 20 allows it 2 GB), so `npm run build` now allows 4 GB.
  - macOS: one protected process made the whole process list fail, so the process monitor and parking idle chats could not work. It is left out now, and still counts as a running child.
  - Lint: suggestions applied; code only Windows uses is marked so on macOS and Linux. No behaviour change.
  - App: with no project open, the new layout showed Settings twice in the sidebar. Now once.
  - Tests that expected upstream's behaviour follow this fork's: wrapped code (L-87), the process monitor for resource pressure (L-84), Command Code as desktop-only (L-255), the Windows-only Wallpaper settings (L-463), and Windows' own folders instead of Homebrew's for git.
  - Resources: Analyse new items waits for the page or transcript.
- Files: [mono_chat.rs](src-tauri/src/mono_chat.rs), [package.json](package.json), [Sidebar.tsx](src/app/shell/Sidebar.tsx), [useResourceAnalysis.ts](src/app/hooks/useResourceAnalysis.ts), [resourceFetch.ts](src/features/resources/model/resourceFetch.ts), [resource-pressure.spec.ts](tests/browser/resource-pressure.spec.ts), [providers.test.ts](host/providers.test.ts)
- Decision: none
- Verified: lint with warnings as errors for Linux and Windows; 1183 Rust, 9360 desktop and 114 host tests; the whole browser suite in Chromium; the web build. Not run here: macOS, WebKit, AlmaLinux (GitHub runs them).
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-27 16:45 IST — Saved links keep their video (L-581)
- Type: feature
- Why: a saved YouTube link or X video was only a link: gone when the site removed it, and nothing said in it could be found.
- What: with Settings → Resources → Videos turned on, saving a video link or an X post with a video keeps the file, its description and a transcript with times. Same marks, `Fetch N`, Try again and Stop as pages, in a queue of its own so a long video holds nothing up. At most 720p by default, and 1 GB. Turning it on downloads yt-dlp, Deno and ffmpeg once, each checked by checksum; yt-dlp then keeps itself current. When a video can't be had, the item says why and keeps what could be. The phone shows the transcript, the file and that reason.
- Files: [resource_video.rs](src-tauri/src/resource_video.rs), [resourceVideo.ts](src/features/resources/model/resourceVideo.ts), [transcript.ts](src/features/resources/model/transcript.ts), [resourceFetch.ts](src/features/resources/model/resourceFetch.ts), [resourceModel.ts](src/features/resources/model/resourceModel.ts), [resourceSettings.ts](src/features/resources/model/resourceSettings.ts), [ResourceVideoRow.tsx](src/features/resources/ui/ResourceVideoRow.tsx), [ResourceVideoSettings.tsx](src/features/resources/ui/ResourceVideoSettings.tsx), [phone ResourcePage.tsx](mobile/src/features/resources/ResourcePage.tsx)
- Decision: [DECISIONS.md](docs/DECISIONS.md), 2026-12-27
- Verified: tsc (desktop, phone), phone lint, vitest and Android bundle, cargo fmt, clippy and `cargo test` (1182 passed) on Linux; `cargo check` for Windows. Desktop vitest: 9354 passed, 1 failed (`SettingsView.test.ts`, appearance page), which also failed before. With the real programs, a public test video was saved, a missing one explained and a running one stopped. Not tried: YouTube, X, Instagram and TikTok (not reachable from the cloud session), the desktop app, a phone, running on Windows. Checklist: [spec](docs/specs/saved-videos-plan.md)
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-27 16:10 IST — Saved posts and blogs keep their full text (L-580)
- Type: feature
- Why: a saved X post or blog kept only its title, description and a picture, so it couldn't be read later or found by its words.
- What: saving a link fetches the whole article or X post with its pictures at once, from the page, the browser, the extension, a chat or the phone. Cards show whether that worked; a failed one says why and can be tried again. `Fetch N` in the toolbar gets everything missing in the background, with progress and Stop, and waits while offline. New filter "Not fetched yet". The text is searchable, goes along when the item is attached to a chat, and shows on the phone. The Chrome extension (1.1.0) sends the open page, without scripts and form fields, to Hari on the same computer: that covers signed-in pages and whole X posts. Without it X gives out only the text, and cuts long posts; the item then says so. Videos come next.
- Files: [pageContent.ts](src/features/resources/model/pageContent.ts), [resourceFetch.ts](src/features/resources/model/resourceFetch.ts), [resourceQueue.ts](src/features/resources/model/resourceQueue.ts), [resourceStore.ts](src/features/resources/model/resourceStore.ts), [ResourceContentSection.tsx](src/features/resources/ui/ResourceContentSection.tsx), [ResourceFetchButton.tsx](src/features/resources/ui/ResourceFetchButton.tsx), [link_preview.rs](src-tauri/src/link_preview.rs), [page.js](browser-extension/page.js), [phone ResourcePage.tsx](mobile/src/features/resources/ResourcePage.tsx)
- Decision: [DECISIONS.md](docs/DECISIONS.md), 2026-12-27
- Verified: tsc (desktop, phone), phone lint, vitest and Android bundle, cargo fmt, clippy and `cargo test` (1174 passed; one process test failed in the first run and passed in three later ones) on Linux. Desktop vitest: 9329 passed, 1 failed (`SettingsView.test.ts`, appearance page), which also failed before. Page reading was checked in real Chromium with four sites and three real X replies. Not tried: the desktop app, the extension in Chrome, a phone, Windows. Checklist: [spec](docs/specs/fuller-saves-plan.md).
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-27 13:50 IST — Resources on the phone, and files over 25 MB online (L-579)
- Type: feature
- Why: what was saved on the computer couldn't be looked up on the phone, and large files such as videos stayed on one computer.
- What: Hari → More → Resources lists the library with small pictures, search and filters. An item shows its picture, text, AI summary, notes, tags, comments and files; notes and tags can be edited, and the item copied, shared or deleted. It syncs online, or from the connected computer without Convex, and stays for offline. Files go online in parts of 4 MB, up to 1 GB each, small ones first, and a stopped transfer goes on where it was. Files over 25 MB still stay out of the GitHub backup. Learn and Resources share one phone database and sync loop. Needs the same `npm run deploy` in `cloud/sync` as L-578, and a new phone build.
- Files: [resource_cloud.rs](src-tauri/src/resource_cloud.rs), [resource_phone.rs](src-tauri/src/resource_phone.rs), [resource_preview.rs](src-tauri/src/resource_preview.rs), [records.rs](src-tauri/src/cloud_sync/records.rs), [phone resources/](mobile/src/features/resources/), [phone screens](mobile/src/app/resources/), [phone cloud/](mobile/src/features/cloud/), [MoreMenu.tsx](mobile/src/features/tabs/MoreMenu.tsx)
- Decision: [DECISIONS.md](docs/DECISIONS.md), 2026-12-27
- Verified: tsc (desktop, phone, server), phone lint, cargo fmt, clippy (nothing in these files) and `cargo test` (1173 passed) on Linux; phone vitest and the Android bundle. Desktop vitest: 9294 passed, 1 failed (`SettingsView.test.ts`, appearance page), which also failed before. Not tried: the screens on a phone or emulator, a real Convex project, the desktop app, Windows. Checklist: [spec](docs/specs/phone-resources-plan.md).
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-27 13:20 IST — One online connection that Learn and Resources plug into (L-578)
- Type: feature
- Why: Learn had its own Convex sync, hidden in Settings → General. Resources needs the same, and a second set-up with a second recovery code would be worse.
- What: the connection is now in Settings → Connections → Online sync, with a switch and status for each feature. An existing Learn link carries over and stays on. Resources can sync its items, notes, comments and files up to 25 MB, encrypted before they leave the computer; the folder stays the main copy, and only Delete in Hari deletes online. GitHub backup got a switch. On the phone the page is in Settings → Online sync, and still in Learn's menu. Resources needs the Convex functions deployed again (`npm run deploy` in `cloud/sync`); Learn works without that. The Resources list on the phone comes next.
- Files: [cloud/sync/](cloud/sync/), [cloud_sync/](src-tauri/src/cloud_sync/), [resource_cloud.rs](src-tauri/src/resource_cloud.rs), [cloud-sync/](src/features/cloud-sync/), [ResourceSyncButton.tsx](src/features/resources/ui/ResourceSyncButton.tsx), [ResourcesSettings.tsx](src/features/resources/ui/ResourcesSettings.tsx), [phone cloud/](mobile/src/features/cloud/), [phone sync.tsx](mobile/src/app/settings/sync.tsx)
- Decision: [DECISIONS.md](docs/DECISIONS.md), 2026-12-27
- Verified: tsc (desktop, phone, server), phone lint, cargo fmt, clippy (nothing in these files) and `cargo test` (1168 passed) on Linux. Phone vitest passes. Desktop vitest: 9294 passed, 1 failed (`SettingsView.test.ts`, appearance page), which also fails without this change. The server functions passed the live check's steps in `convex-test`. Not tried: a real Convex project, the desktop app, Windows, a real phone. Checklist: [spec](docs/specs/convex-connection-plan.md).
- Commit: see this entry's commit; released as 0.16.2-local13

## 2026-12-27 — Decisions for Resources on the phone, fuller saves and Convex sync
- What: recorded what was chosen for the next Resources work. No app code changed.
- Files: `docs/DECISIONS.md`
- Verified: docs only
- Commit: see this entry's commit; the landing site's catch-up is in hari-landing on `feature/happy-euler-dpqbyg`

## 2026-12-26 22:15 IST — Every lettered list in a reply gets checkboxes, and they stay after you answer (L-573, L-574, L-577)
- Type: bug fix
- Why: "Your options:" followed by A, B, C stayed plain bullets, because only a line that asked a question counted, and "**A.** Now" was not read at all. Options also turned back into bullets once you answered, which looked like the same bug.
- What: any A, B, C list in the latest reply can be clicked, also when written "**A.**", "(A)", "Option A:" or "A —". Each option has an empty checkbox with its letter beside it. After you answer, the boxes stay: what you chose is ticked, greyed out and not clickable; an answer in your own words, or an unclear one, ticks nothing. Coloured labels have small rounded corners on the desktop instead of full pills. The phone's options work the same way.
- Files: [replyChoices.ts](src/features/sessions/model/replyChoices.ts), [replyPicks.ts](src/features/sessions/model/replyPicks.ts), [ReplyChoices.tsx](src/features/sessions/ui/ReplyChoices.tsx), [replyMarks.ts](src/features/sessions/ui/replyMarks.ts), [phone ReplyRows.tsx](mobile/src/features/sessions/ReplyRows.tsx), [phone replyPicks.ts](mobile/src/features/sessions/replyPicks.ts)
- Verified: tsc (both), phone lint, desktop and phone vitest; two unrelated desktop tests (`iconCatalog`, `useQuickAttachments`) failed in the full run and pass alone. The desktop app and the phone are left to look at: [spec](docs/specs/reply-choices-and-visuals.md).
- Commit: 77c13e42, released as 0.16.2-local13

## 2026-12-26 13:40 IST — Click an option to answer, coloured labels, Visuals Auto and what they cost, on the phone too (L-572 to L-577)
- Type: feature and bug fix
- Why: answering a reply's questions meant typing "1A 2B", and its key words did not stand out. Visuals had to be switched on in every chat, with no way to see what they cost. Interactive Claude chats also locked with "The CLI accepted different input" when a background task ended just as a reply did.
- What: options in the latest reply are buttons that fill the message box, and they left the Suggestions card. "Recommended", Research, Common practice, My take and "One decision for you" are coloured, and checklists can be ticked; the app does this itself, at no token cost. New chats start with Visuals on Auto: the agent gets a short guide once and adds a small visual only when it replaces text. Auto, On and Off sit by a new chat's message box, in the + menu and in Settings › Chat, which also shows the estimated cost over time. The phone has the same options, labels, ticks and visuals. A background task's note no longer locks the chat.
- Files: [replyChoices.ts](src/features/sessions/model/replyChoices.ts), [replyMarks.ts](src/features/sessions/ui/replyMarks.ts), [ReplyChoices.tsx](src/features/sessions/ui/ReplyChoices.tsx), [visualAnswers.ts](src/features/visual/model/visualAnswers.ts), [VisualModeSwitch.tsx](src/features/visual/ui/VisualModeSwitch.tsx), [visualCost.ts](src/features/visual/model/visualCost.ts), [App.tsx](src/app/App.tsx), [claudeInteractive.ts](src/integrations/harness/providers/claude/claudeInteractive.ts), [phone ReplyRows.tsx](mobile/src/features/sessions/ReplyRows.tsx), [phone VisualBlock.tsx](mobile/src/features/sessions/VisualBlock.tsx)
- Verified: tsc (both), phone lint, desktop and phone vitest; one desktop test (`iconCatalog`) timed out in the full run and passes alone. The phone parts were looked at on an Android emulator with sample replies, light and dark. The desktop app, a real phone and a real paired chat are left to try: [spec](docs/specs/reply-choices-and-visuals.md).
- Commit: a0811487, released as 0.16.2-local12

## 2026-12-26 12:40 IST — Terminology: no more crash, one card at a time, Mark as read, sourced facts (L-571)
- Type: bug fix and feature
- Why: the phone app closed while scrolling Terminology. A moving drawing asked for a frame that isn't there, and an error on the UI thread closes the whole app. One card at a time was also easier to learn from than a long scroll.
- What: a drawing can no longer ask for a missing frame. Cards come one at a time: swipe on the phone, buttons or arrow keys on the desktop. Mark as read takes a card out until "Include read" is on; read cards look quieter. 61 of the 66 cards list facts and usual values, labelled Research, Standard, Guideline or Common practice, and all 66 have a source link. A few values were corrected (stagger 20–50 ms, line length 50–75, scrim 32%, touch target 44–48). On the phone the tabs and the topic share one row, one height and Hari's usual corners.
- Files: [facts.ts](src/features/learn/model/cards/facts.ts), [termFeed.ts](src/features/learn/model/termFeed.ts), [TermFeed.tsx](src/features/learn/ui/TermFeed.tsx), [phone poseAt.ts](mobile/src/features/learn/poseAt.ts), [phone TermFeed.tsx](mobile/src/features/learn/TermFeed.tsx), [phone Learn screen](mobile/src/app/learn/index.tsx), [ComputerParts.tsx](mobile/src/features/pc/ComputerParts.tsx)
- Verified: the crash was reproduced with the released app on an Android emulator; with this change over 200 swipes ran without it, and marking, Include read, the slider, the last card and a 360 dp wide screen were looked at. tsc (both), phone lint, desktop and phone vitest; four desktop tests that failed in the full run pass alone. The desktop app and a real phone are left to try: [spec](docs/specs/learn-picture-cards.md).
- Commit: 6568aa55, released as 0.16.2-local12

## 2026-12-26 05:05 IST — Learn's Terminology is a feed of picture cards (L-570)
- Type: feature
- Why: words alone were hard to remember, and the topic pills and mode switch took up two rows.
- What: Terminology is a column of cards with a drawing each, one per screen on the phone. Some have a value to drag, and about every ten cards one asks "Which one is right?" (one tap, no score). Terms made with Make more get a drawing too when one fits. Topic and mode are dropdowns. Past answers and saved items are kept.
- Files: [cards/](src/features/learn/model/cards/), [termFeed.ts](src/features/learn/model/termFeed.ts), [TermFeed.tsx](src/features/learn/ui/TermFeed.tsx), [TermPicture.tsx](src/features/learn/ui/TermPicture.tsx), [LearnView.tsx](src/features/learn/ui/LearnView.tsx), [phone TermFeed.tsx](mobile/src/features/learn/TermFeed.tsx), [phone Learn screen](mobile/src/app/learn/index.tsx)
- Verified: tsc (both), phone lint, desktop and phone vitest; three desktop files that failed in the full run pass alone. Desktop cards were looked at in a browser, light and dark. The phone screens and the desktop app are left to try: [spec](docs/specs/learn-picture-cards.md).
- Commit: 7a820993, released as 0.16.2-local11

## 2026-12-26 04:20 IST — Monos share notes with tasks, choose their effort, and can chat in Interactive (L-567 to L-569)
- Type: feature
- Why: a task knew nothing the Mono had saved, quietly copied the Mono's own effort, and the Mono's chat had no mode choice in its settings.
- What: a Mono picks saved notes for a task; Hari checks them and puts them at the top of its first message, and the task's card shows them. Starting a task without an effort is refused, with the choices listed. Mono settings has a Claude mode switch, and the Mono chat's model picker can open Claude's terminal.
- Files: [sharedNotes.ts](src/features/sessions/model/sharedNotes.ts), [monoMemory.ts](src/features/monos/model/monoMemory.ts), [agentApp.ts](src/features/agent-app/model/agentApp.ts), [App.tsx](src/app/App.tsx), [LaunchedSessionCard.tsx](src/features/monos/ui/LaunchedSessionCard.tsx), [MonoSettingsDialog.tsx](src/features/monos/ui/MonoSettingsDialog.tsx), [MonoModelPicker.tsx](src/features/sessions/ui/MonoModelPicker.tsx), [monoFiles.ts](src/features/monos/model/monoFiles.ts), [control_cli.rs](src-tauri/src/control_cli.rs)
- Verified: tsc, desktop vitest and `cargo test` (only the two known macOS-path failures). Files that failed in the full run pass alone. Desktop checks are listed in the [spec](docs/specs/mono-task-notes-effort-mode.md).
- Commit: c7c7becf, released as 0.16.2-local11

## 2026-12-25 14:25 IST — 0.16.2-local10, so the update button offers it (L-533)
- Type: bug fix
- Why: 0.16.1-local11 was numbered by hand. The desktop updater compares the name as text, so it counted as older than local7 and Hari said "You are on the latest version".
- What: the same code as 0.16.1-local11 under a number that is newer than every earlier release. Each patch now starts at local10, so local10 to local99 stay in order.
- Files: the five version files, [justfile](justfile)
- Verified: `just bump` accepts it, and semver ranks it above local7, local8 and local11.
- Commit: the release commit of 0.16.2-local10

## 2026-12-25 12:57 IST — Release build works again (local9 and local10 were never published)
- Type: bug fix
- Why: Learn uses `at` and `replaceAll`, which the ES2020 type library in `tsconfig.json` lacks. Extra packages on the development computer hid it, so only the release server failed.
- What: the type library is ES2022. Nothing changes in the app. local11 carries everything meant for local9 and local10.
- Files: [tsconfig.json](tsconfig.json)
- Verified: a clean clone with `npm ci` failed with the same two errors, and `npm run build` passes there with the fix.
- Commit: e40352f1, released as 0.16.1-local11

## 2026-12-25 12:42 IST — Centre chat also moves the pinned strip, prompt marks and jump button (L-518)
- Type: bug fix
- Why: with "Centre chat in the window" on, these three stayed centred on, or at the edge of, the pane while the chat moved.
- What: the pinned strip and the jump button shift with the chat. The prompt marks stand just right of the chat column, or at the pane edge when there is no room. Nothing changes with the experiment off or in split view.
- Files: [SessionPane.tsx](src/features/sessions/ui/SessionPane.tsx), [PinnedStrip.tsx](src/features/sessions/ui/PinnedStrip.tsx), [PromptOutline.tsx](src/features/sessions/ui/PromptOutline.tsx), [TranscriptJumpToBottom.tsx](src/features/sessions/ui/TranscriptJumpToBottom.tsx), [index.css](src/styles/index.css)
- Verified: tsc and desktop vitest. Desktop check left to the user.
- Commit: c9a95636, released as 0.16.1-local11

## 2026-12-25 12:35 IST — Learn sync through your own Convex project (L-565)
- Type: feature
- Why: the phone and the computer could only trade Learn changes while both were on and linked.
- What: with Learn sync on, each side syncs by itself with an online copy: at the start, on coming back to Learn, and a few seconds after a change. Every record is encrypted on the device first, with keys made from a recovery code. Set up is in Settings → General → Learn sync, which also shows the recovery code and the code a phone scans; Learn's bar shows how fresh the copy is and syncs on click. On the phone it is Learn → menu → Sync. The newer copy of a record wins and deletions travel too. "Turn off" keeps the online copy; "Delete online copy" stops sync on every device and leaves what they hold. The direct phone link keeps working as before.
- Files: [cloud/learn/](cloud/learn/), [learn_cloud.rs](src-tauri/src/learn_cloud.rs), [learn.rs](src-tauri/src/learn.rs), [learn_cloud.json](src-tauri/testdata/learn_cloud.json), [LearnCloud.tsx](src/features/learn/ui/LearnCloud.tsx), [learnCloud.ts](src/features/learn/model/learnCloud.ts), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [sync.tsx](mobile/src/app/learn/sync.tsx), [learnCloud.ts](mobile/src/features/learn/learnCloud.ts), [cloudCrypto.ts](mobile/src/features/learn/cloudCrypto.ts), [LearnCloudSync.tsx](mobile/src/features/learn/LearnCloudSync.tsx), [PairingScanner.tsx](mobile/src/features/connection/PairingScanner.tsx)
- Decision: [DECISIONS.md](docs/DECISIONS.md), 2026-12-25
- Verified: tsc (both and the server), phone lint, cargo fmt, clippy, the vite build and the Android bundle pass. Desktop vitest 9080 passed, phone vitest 542 passed. cargo test --lib: 1146 passed, only the 2 known macOS-path `fs::tests` fail. Against the deployed project with made-up records: the server check passed, and the phone code traded 450 records and a deletion between two stand-in phones; both erased their records. Not tried by hand: the screens, scanning the code, and the computer app against the real project.
- Commit: 4e986c67, released as 0.16.1-local11

## 2026-12-25 12:21 IST — Added and removed lines on each file in Changes (L-566)
- Type: improvement
- Why: the Changes tab showed only a total, so you could not see which file held most of the lines.
- What: each file shows its + and − lines beside the status letter, in list and tree view. Hovering a row swaps them for Discard and Stage; the open file shows both. A file with staged and unstaged edits shows its combined count in both sections.
- Files: [GitChangesPanel.tsx](src/features/source-control/ui/GitChangesPanel.tsx)
- Verified: tsc and desktop vitest. Desktop check left to the user.
- Commit: c9a95636, released as 0.16.1-local11

## 2026-12-25 12:16 IST — Learn: 236 more questions; "Open question" beside the bookmark (L-565)
- Type: improvement
- Why: Nakul asked for 200 to 300 more questions, aimed at understanding the work as well as interviews, and for the Saved panel's button to sit beside the bookmark.
- What: 424 starter questions, up from 188: Design 102, Product 81, and 30 to 38 words in each of the seven Terminology topics. The new ones ask how and why things work, each with a checklist and examples. In Saved, on the computer and the phone, "Open question" is in the top row beside the bookmark, and the title uses the full width.
- Files: [starter/deeper/](src/features/learn/model/starter/deeper/), [build.ts](src/features/learn/model/starter/build.ts), [bank.ts](src/features/learn/model/bank.ts), [learnModel.test.ts](src/features/learn/model/learnModel.test.ts), [SavedPanel.tsx](src/features/learn/ui/SavedPanel.tsx), [saved.tsx](mobile/src/app/learn/saved.tsx), [shared/](mobile/src/features/learn/shared/)
- Verified: tsc (both), phone lint, the vite build and the Android bundle pass. Phone vitest 528 passed. Desktop vitest 9072 passed; `iconCatalog.test.ts` failed in the full run and passes alone. All 103 new source links open. Not tried by hand.
- Commit: 4e986c67, released as 0.16.1-local11

## 2026-12-25 11:40 IST — Learn: 86 more questions, in random order (L-565)
- Type: improvement
- Why: Nakul kept meeting the same first questions, some already answered in an earlier test, and wanted more in every category.
- What: 188 starter questions, up from 102: Design 37, Product 36, and 14 to 18 words in each of the seven Terminology topics, each with a checklist and 2–3 examples. Unanswered questions and new flashcards come in random order, new each time Hari starts and steady until then. The weekly exercise still comes first when due, and answered questions come last, lowest score first. Going back to an answered question makes Next a new one. Weak topics no longer come first; they still show in History and steer "Make more".
- Files: [starter/](src/features/learn/model/starter/), [schedule.ts](src/features/learn/model/schedule.ts), [stats.ts](src/features/learn/model/stats.ts), [InteractivePane.tsx](src/features/learn/ui/InteractivePane.tsx), [Practice.tsx](mobile/src/features/learn/Practice.tsx), [learnModel.test.ts](src/features/learn/model/learnModel.test.ts), [shared/](mobile/src/features/learn/shared/)
- Verified: tsc (both) and phone lint pass. Desktop vitest 9073 passed, phone vitest 524 passed. The vite build and the Android bundle pass. All 120 source links open. Not tried on a phone.
- Commit: 1e111e5a, released as 0.16.1-local11

## 2026-12-25 11:26 IST — Learn on the phone, synced with the computer; feedback buttons in one row (L-565)
- Type: feature
- Why: Nakul wants to practise away from the computer, and the answer buttons sat in separate rows.
- What: Learn is in the phone's More menu. Practice, flashcards, saving answers, history, saved items, own examples and About you work without the computer. Feedback, discussion and "Make more" run on the computer, with the same model as there or one picked on the phone. Both sides trade changes over the phone link: the newer copy wins, and deletions travel too. An older Hari on the computer gives an "Update Hari on your computer" message. On the desktop, "Model answer" is on the left and the feedback and rewrite buttons on the right of the same row.
- Files: [app/learn/](mobile/src/app/learn/), [features/learn/](mobile/src/features/learn/) (`shared/` is a copy of [model/](src/features/learn/model/), kept equal by [sharedCopies.test.ts](tests/mobile/sharedCopies.test.ts)), [MoreMenu.tsx](mobile/src/features/tabs/MoreMenu.tsx), [_layout.tsx](mobile/src/app/_layout.tsx), [learn.rs](src-tauri/src/learn.rs), [mobile_access.rs](src-tauri/src/mobile_access.rs), [useMobileWorkspace.ts](src/features/mobile/hooks/useMobileWorkspace.ts), [learn/](src/features/learn/)
- Decision: [DECISIONS.md](docs/DECISIONS.md), 2026-12-25
- Verified: tsc (both), phone lint, cargo fmt, the vite build and the Android bundle pass. Phone tests pass. Desktop vitest: 9070 passed; `iconCatalog.test.ts` timed out under load and passes alone. cargo test --lib: only the 2 known macOS-path `fs::tests` fail. Clippy's errors are in files this change does not touch. Not tried on a phone or with real AI replies.
- Commit: 1e111e5a, released as 0.16.1-local11

## 2026-12-25 10:47 IST — Learn: account menu, examples in answers, clearer rewrite button (L-565)
- Type: improvement
- Why: on first use Nakul could not see which Claude account Learn used or that it runs Claude Interactive, did not know what "Improve my answer" was for, and wanted examples with the model answers.
- What: an account menu beside the model, shown for Claude and Codex even with one account; Claude's says "Interactive", and a row opens Settings → Providers to add another. All 102 starter answers have 2–3 examples, and "Make more" asks for them too. "Improve my answer" is now "Rewrite for a new score", with a line saying what happens.
- Files: [AccountChoice.tsx](src/features/learn/ui/AccountChoice.tsx), [AgentChoice.tsx](src/features/learn/ui/AgentChoice.tsx), [AnswerBlock.tsx](src/features/learn/ui/AnswerBlock.tsx), [InteractivePane.tsx](src/features/learn/ui/InteractivePane.tsx), [examples.ts](src/features/learn/model/starter/examples.ts), [bank.ts](src/features/learn/model/bank.ts), [prompts.ts](src/features/learn/model/prompts.ts), [replies.ts](src/features/learn/model/replies.ts), [records.ts](src/features/learn/model/records.ts), [types.ts](src/features/learn/model/types.ts)
- Verified: tsc and the vite build pass. Full desktop vitest: 9065 passed; `iconCatalog.test.ts` timed out under load and passes alone. Desktop check left to the user.
- Commit: 1e111e5a, released as 0.16.1-local11

## 2026-12-25 04:20 IST — Learn: practise design, product and technical words (L-565)
- Type: feature
- Why: Nakul wants to become an expert Product & Design Engineer: use the right terms, answer interview questions, and back answers with facts and examples.
- What: a Learn page, off by default (Settings → General). Design, Product and Terminology tabs, each with Interactive (type an answer) and Read (flashcards; missed cards return sooner). 102 starter questions, with source links on cited facts. Feedback now or later from Claude, Codex or Antigravity: score 0–3, what was good, what was missing, a stronger answer and a term to remember. Discussion under each question, "Make more" questions (marked Unverified), history with weak topics, saved items, own work examples and a file import. Stored on this computer; sync and the phone are step 2.
- Files: [learn/](src/features/learn/), [learnHelper.ts](src/integrations/harness/core/learnHelper.ts), [learn.rs](src-tauri/src/learn.rs), [session_store.rs](src-tauri/src/session_store.rs), [lib.rs](src-tauri/src/lib.rs), [settings.ts](src/features/settings/model/settings.ts), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [appViewTabs.ts](src/features/workspace/model/appViewTabs.ts), [SegmentedSwitch.tsx](src/shared/ui/SegmentedSwitch.tsx), [App.tsx](src/app/App.tsx), [Sidebar.tsx](src/app/shell/Sidebar.tsx), [ProjectRail.tsx](src/app/shell/ProjectRail.tsx), [TitleBar.tsx](src/app/shell/TitleBar.tsx). Spec: [hari-learn-plan.md](docs/specs/hari-learn-plan.md)
- Decision: [DECISIONS.md](docs/DECISIONS.md), 2026-12-25
- Verified: tsc, cargo fmt and the vite build pass. Desktop vitest: 8 files failed while two full runs were going at once and pass when run alone. cargo test --lib 1131 passed, 2 failed (the known macOS-path `fs::tests`). Clippy reports 18 errors, all in files this change does not touch. AI replies were not tried against real accounts. Desktop check left to the user.
- Commit: 1e111e5a, released as 0.16.1-local11

## 2026-12-24 16:35 IST — Frosted phone and ClickUp panels beside chats; composer suggestion no longer moves your word (L-564, L-528)
- Type: improvement, bug fix
- Why: the phone panel beside a chat (clear since L-306) and the ClickUp task panel were hard to read over a detailed wallpaper. In the composer, grey text that did not fit pulled the last typed word to the next line while the caret stayed behind.
- What: both panels always carry the frosted layer the Session overview uses (L-564). The grey suggestion is outside the text flow, cut with "…" at the edge and hidden with under 72 px of room; when it is cut, the list above shows it even for a single suggestion (L-528).
- Files: [SharePanel.tsx](src/features/mobile/ui/SharePanel.tsx), [ClickupView.tsx](src/features/clickup/ui/ClickupView.tsx), [ComposerGhost.tsx](src/features/prompt-improve/ui/ComposerGhost.tsx), [usePromptAutocomplete.ts](src/features/prompt-improve/ui/usePromptAutocomplete.ts), [Composer.tsx](src/features/sessions/ui/Composer.tsx)
- Verified: tsc and full desktop vitest pass (useSessionBoard timed out under load and passes alone). Desktop check left to the user.
- Commit: 6fd4d4c6, released as 0.16.1-local8

## 2026-12-24 16:27 IST — Changed-files card after every turn; Claude's own menus in the chat (L-562, L-563)
- Type: bug fix, improvement
- Why: turns that ended in a commit, or ran in a folder holding several repositories, showed no changed files. Claude's question on returning to an old conversation was visible only in the terminal.
- What: committed files stay on the card marked "Committed", without Undo and Commit; files from a pull or branch switch are not counted. Repositories inside the chat's folder are recorded at the same time and shown on one card; sending waits at most 3 s for each. Recordings reuse a private index, so later turns are faster. Files Claude writes are captured from the path named when the tool started (L-562). Claude's own menus show as the question card on desktop and phone; the choice is entered in the terminal and checked on screen (L-563).
- Files: [capture.rs](src-tauri/src/checkpoint/turn/capture.rs), [commits.rs](src-tauri/src/checkpoint/turn/commits.rs), [repos.rs](src-tauri/src/checkpoint/turn/repos.rs), [turn.rs](src-tauri/src/checkpoint/turn.rs), [checkpoint.rs](src-tauri/src/checkpoint.rs), [SessionReview.tsx](src/features/sessions/ui/SessionReview.tsx), [sessionEditTracking.ts](src/features/sessions/model/sessionEditTracking.ts), [checkpoint.ts](src/features/sessions/model/checkpoint.ts), [App.tsx](src/app/App.tsx), [claudeInteractiveMenu.ts](src/integrations/harness/providers/claude/claudeInteractiveMenu.ts), [claudeInteractive.ts](src/integrations/harness/providers/claude/claudeInteractive.ts), [claudeInteractiveTerminal.ts](src/integrations/harness/providers/claude/claudeInteractiveTerminal.ts). Spec: [claude-changed-files-and-menus-plan.md](docs/specs/claude-changed-files-and-menus-plan.md)
- Decision: [DECISIONS.md](docs/DECISIONS.md), 2026-12-24
- Verified: tsc, phone vitest and cargo fmt pass. Desktop vitest: 4 files timed out while the machine was busy and pass when run alone. cargo test --lib 1127 passed, 2 failed (the known macOS-path `fs::tests`). The real resume question could not be made to appear; check it when it next shows. Desktop check left to the user.
- Commit: 6fd4d4c6, released as 0.16.1-local8

## 2026-12-23 02:38 IST — Interactive Claude: tool times and applied edits, subagents at work, real context size (L-559 to L-561)
- Type: improvement
- Why: tool rows gave no time, edits had no file line numbers, a subagent's row showed nothing of its current work, and the context meter guessed the model's size.
- What: tool rows count up from 2 s and keep the exact time from Claude's `PostToolUse` hook (from 1 s); Edit and Write show the change as applied with real line numbers, up to 40 lines (L-559). A subagent's row names its current step with a timer, also after the reply ended, then goes back to counting steps (L-560). The context meter uses the size Claude reports, 200k or 1M (L-561). Left out: diffs for files a shell command changed (Claude does not report them reliably on Windows) and live command output.
- Files: [claudeInteractive.ts](src/integrations/harness/providers/claude/claudeInteractive.ts), [claudeInteractiveLive.ts](src/integrations/harness/providers/claude/claudeInteractiveLive.ts), [claudeInteractiveProtocol.ts](src/integrations/harness/providers/claude/claudeInteractiveProtocol.ts), [apply.ts](src/integrations/harness/core/apply.ts), [preview.ts](src/integrations/harness/core/preview.ts), [types.ts](src/integrations/harness/core/types.ts), [AgentTranscript.tsx](src/features/sessions/ui/AgentTranscript.tsx), [transcriptActivity.ts](src/features/sessions/model/transcriptActivity.ts), [session.ts](src/features/sessions/model/session.ts), [sessionStore.ts](src/features/sessions/data/sessionStore.ts), [FilePreview.tsx](src/features/files/ui/FilePreview.tsx), [App.tsx](src/app/App.tsx), [claude_interactive.rs](src-tauri/src/claude_interactive.rs)
- Verified: tsc, full vitest, phone vitest, cargo fmt, cargo check and the claude_interactive Rust tests pass. Hook fields checked in a real CLI chat; the app itself was not run against it. Desktop check left to the user.
- Commit: d5d2c126, released as 0.16.1-local7

## 2026-12-23 01:57 IST — Phone: an open chat's header shows its current name (L-558)
- Type: bug fix
- Why: Recents showed a chat's name (label) but the open chat's header kept the original title.
- What: the header, project rows, drawer, sidebar, live cards, notifications and accessibility labels now use `sessionCardTitle`, the same rule as Recents.
- Files: [ProjectScreen.tsx](mobile/src/features/workspace/ProjectScreen.tsx), [ProjectRow.tsx](mobile/src/features/tabs/ProjectRow.tsx), [WorkspaceDrawer.tsx](mobile/src/features/workspace/WorkspaceDrawer.tsx), [WorkspaceSidebar.tsx](mobile/src/features/workspace/WorkspaceSidebar.tsx), [liveCards.ts](mobile/src/features/liveUpdates/liveCards.ts), [SessionNotifications.tsx](mobile/src/features/notifications/SessionNotifications.tsx), [LiveSessions.tsx](mobile/src/features/sessions/LiveSessions.tsx), [FinishedSessions.tsx](mobile/src/features/sessions/FinishedSessions.tsx)
- Verified: mobile tsc, eslint and vitest pass. Phone check left to the user.
- Commit: a790ca8a, released as 0.16.1-local6

## 2026-12-23 01:57 IST — Interactive Claude: live text and tools, idle shutdown, stop and model-switch notices (L-554 to L-557)
- Type: improvement, bug fix
- Why: the chat read replies only from Claude's session file, which gets a block once it is finished, seconds after the terminal. Idle shutdown accepted only CLI 2.1.301 and 2.1.302. Esc in the terminal left the chat waiting.
- What: `MessageDisplay` and `PreToolUse` hooks show text and tool rows as they happen; the saved text takes over each live block (L-554). Idle shutdown works from 2.1.301 on (L-555). `Interrupt` ends the turn and says who stopped it (L-556). `PostModelSwitch` says when Claude changed model by itself (L-557). Also: Browser extension settings handle a failed event listener, which made the test run exit with errors.
- Files: [claudeInteractiveLive.ts](src/integrations/harness/providers/claude/claudeInteractiveLive.ts), [claudeInteractive.ts](src/integrations/harness/providers/claude/claudeInteractive.ts), [claudeInteractiveProtocol.ts](src/integrations/harness/providers/claude/claudeInteractiveProtocol.ts), [apply.ts](src/integrations/harness/core/apply.ts), [types.ts](src/integrations/harness/core/types.ts), [streamingPerformance.ts](src/features/sessions/model/streamingPerformance.ts), [App.tsx](src/app/App.tsx), [claude_interactive.rs](src-tauri/src/claude_interactive.rs), [BrowserExtensionSettings.tsx](src/features/resources/ui/BrowserExtensionSettings.tsx). Spec: [claude-live-text-plan.md](docs/specs/claude-live-text-plan.md)
- Verified: tsc, full vitest, cargo check and the claude_interactive Rust tests pass. Hook order and timing checked on the real CLI 2.1.356; the app itself was not run against it. Desktop check left to the user.
- Commit: a790ca8a, released as 0.16.1-local6

## 2026-12-21 15:11 IST — Auto-hibernate countdown moves to the right edge (L-553)
- Type: UI change
- Why: at top centre the countdown pill covered app title bars and tabs.
- What: `place` puts the countdown window at the right edge of the work area of the screen under the pointer, 14px in (`PILL_RIGHT`), vertically centred. Size and look unchanged.
- Files: [idle_hibernate.rs](src-tauri/src/idle_hibernate.rs), [HibernateCountdown.tsx](src/app/shell/hibernate-countdown/HibernateCountdown.tsx) (comment)
- Verified: cargo check clean (one old dead-code warning). Desktop check left to the user.
- Commit: a790ca8a, released as 0.16.1-local6

## 2026-12-21 11:20 IST — Suggested replies: AI sees the agent's work and your voice, writes fewer when unsure (L-552)
- Type: UI improvement
- Why: the AI saw only the last message and the reply prose, so its lines missed the real state (failed tests, uncommitted edits), sounded generic, and it always filled 3 slots even with nothing good to say.
- What: `finishedTurn` adds `work` (`turnWorkSummary`: files edited, commands run, failed tool calls; reads and searches left out) and `recent` (the last 5 typed messages before this turn, 200 chars each). The prompt adds `<developer_earlier_messages>` (match length, casing, tone, prefixes like "do:"; don't copy) and `<agent_work>` (a failure usually leads to a fix message), and asks for up to 3, fewer when the next step is unclear, or only NONE. `parseReplySuggestions` reads NONE as an empty, successful answer, so the reply's own lines fill the card.
- Files: [replySuggestions.ts](src/features/prompt-improve/model/replySuggestions.ts), [replySuggestHelper.ts](src/integrations/harness/core/replySuggestHelper.ts), [replySuggestions.test.ts](src/features/prompt-improve/model/replySuggestions.test.ts)
- Verified: tsc clean; vitest prompt-improve, replySuggestHelper, composer (141) pass. Desktop check left to the user.
- Commit: d553f69a, released as 0.16.1-local5

## 2026-12-21 11:12 IST — Suggested replies: at most 3, best first, grouped by source (L-551)
- Type: UI improvement
- Why: the card showed up to 4 reply lines, 6 question rows and 4 AI lines; AI lines often reworded a reply line (two "Go ahead…" rows), and a near-identical icon was the only sign of which came from the reply and which from our AI.
- What: at most 3 message rows, most relevant first: up to 2 from the reply (its own order: picks, quoted reply, yes/no, next steps), then AI lines (the AI now writes exactly 3, most likely first). With no AI lines coming, the reply can fill all 3. Rows sit in two labelled groups, "From the reply" and "Suggested by AI" (sparkles in the accent colour), with a thin divider; while the AI writes, its label shows over "Writing suggestions…". The AI prompt lists the reply lines already shown (`already_offered`), and `sameSuggestion` drops an AI line that rewords one (75% of the shorter line's words) or is a second go-ahead. Question pills unchanged.
- Files: [replySuggestions.ts](src/features/prompt-improve/model/replySuggestions.ts), [replySuggestHelper.ts](src/integrations/harness/core/replySuggestHelper.ts), [useReplySuggestions.ts](src/features/prompt-improve/ui/useReplySuggestions.ts), [ReplySuggestionList.tsx](src/features/prompt-improve/ui/ReplySuggestionList.tsx), [replySuggestions.test.ts](src/features/prompt-improve/model/replySuggestions.test.ts), [useReplySuggestions.test.ts](src/features/prompt-improve/ui/useReplySuggestions.test.ts)
- Verified: tsc clean; vitest prompt-improve, replySuggestHelper, composer (137) pass. Desktop check left to the user.
- Commit: d553f69a, released as 0.16.1-local5

## 2026-12-21 10:05 IST — Reply block actions slide in and fade the text under them (L-550)
- Type: UI fix
- Why: the Copy section / Copy list row shown when hovering a heading or list in an agent reply appeared on top of the text, and its see-through background left the words and the icons overlapping and hard to read.
- What: the row now slides in from the right edge (180 ms, ease-out) and the text under it fades out at the same pace with a soft edge (a CSS mask driven by a registered `--hover-actions-fade` length), so nothing overlaps. For a list only the band beside the row fades; for a heading its whole height. The row moved from inside the hovered element to the reply's Markdown root so the mask doesn't hide it; "Copy section" skips it. Right-to-left blocks fade from the left. Reduced motion shows both at once.
- Files: [HoverBlockActions.tsx](src/features/sessions/ui/HoverBlockActions.tsx), [hoverBlockTargets.ts](src/features/sessions/ui/hoverBlockTargets.ts), [index.css](src/styles/index.css), [HoverBlockActions.test.ts](src/features/sessions/ui/HoverBlockActions.test.ts), [hoverBlockTargets.test.ts](src/features/sessions/ui/hoverBlockTargets.test.ts)
- Verified: tsc clean; vitest hoverBlockTargets, HoverBlockActions (new), AgentMarkdown*, TranscriptSelection pass. Desktop check left to the user.
- Commit: e72808bf, released as 0.16.1-local5

## 2026-12-16 13:18 IST — Suggested replies card folds to one line (L-549)
- Type: UI improvement
- Why: the open card covers the end of the agent's reply, and the only ways to read it were Esc (which throws the suggestions away) or picking some first.
- What: the card's title line is now a fold button with a chevron. Folded, only that line shows, with the count ("4 ready · click or Alt+↑ to show"); the rows fold away with the shared height reveal (RevealHeight). The fold is remembered on this device. Folded, Tab is left to the composer and Alt+↑/↓ unfolds; Esc and Ctrl+Z work as before. Typing suggestions (same card) are unchanged.
- Files: [SuggestionsCard.tsx](src/features/prompt-improve/ui/SuggestionsCard.tsx), [ReplySuggestionList.tsx](src/features/prompt-improve/ui/ReplySuggestionList.tsx), [useReplySuggestions.ts](src/features/prompt-improve/ui/useReplySuggestions.ts), [useReplySuggestions.test.ts](src/features/prompt-improve/ui/useReplySuggestions.test.ts)
- Verified: tsc clean; vitest prompt-improve and Composer (265) pass. Desktop check left to the user.
- Commit: 81aacea7, released as 0.16.1-local4 (rebuilt)

## 2026-12-16 12:28 IST — Extra high effort for AI helpers; Suggested replies get an effort picker (L-548)
- Type: feature
- Why: Suggested replies always ran at Low with no way to change it, and the Effort switches stopped at High although Claude and Codex offer Extra high.
- What: the helper effort list gains Extra high (xhigh), labelled "Extra high" in Session overview and Improve prompt. New Settings → Chat → Suggestions effort row (Automatic / Low / Medium / High / Extra high, Low by default so nothing changes until picked), shown while Suggested replies is on, for either model choice; Automatic sends no effort. Where a model lacks Extra high: Claude's older models already map it to max, Codex now falls back to High instead of Low, Antigravity and Command Code keep the model's own level. Searchable in Settings.
- Files: [sessionMetadataAi.ts](src/features/sessions/model/sessionMetadataAi.ts), [promptImproveStore.ts](src/features/prompt-improve/model/promptImproveStore.ts), [replySuggestHelper.ts](src/integrations/harness/core/replySuggestHelper.ts), [codexText.ts](src/integrations/harness/providers/codex/codexText.ts), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [settings.ts](src/features/settings/model/settings.ts), tests
- Verified: tsc clean; vitest settings, prompt-improve, replySuggestHelper (680) pass, plus sessions model and codex (2141 in the wider run before the search-index fix). Desktop check left to the user.
- Commit: bcdecb5a, released as 0.16.1-local4

## 2026-12-16 11:38 IST — Skills: the description shows once in an open row (L-545)
- Type: UI fix
- Why: an open skill row showed the description twice: the cut-off line under the name and the full text below it.
- What: opening the row now lets that line wrap to the full description in place (in the brighter reading colour); the separate copy in the opened part is removed. The line stays the open/close button, so keyboard use is unchanged. The icon, eye and chevron are pinned to the top of the row (at the spot they had closed) so they no longer slide down as the text grows. Smoother opening: the description box eases from one line to its full height in step with the reveal (CSS `interpolate-size`; the "…" comes back only after closing finishes); rows are memoized so opening one re-renders only that row (handlers reach the page through a `live` ref); a row loads its providers when the pointer reaches it, so the list is there before the click and the row doesn't grow twice (an already loaded list refreshes after the reveal); rows off screen skip layout and paint (`content-visibility: auto`).
- Files: [SkillRow.tsx](src/features/skills/ui/SkillRow.tsx), [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx)
- Verified: tsc clean; vitest skills (150) pass. Desktop check left to the user.
- Commit: bcdecb5a, released as 0.16.1-local4

## 2026-12-16 11:02 IST — Resources modal: long pictures scroll, glass Type dropdown, quieter save label; extension shortcut Alt+Shift+H (L-546, L-547)
- Type: UI fix
- Why: a long page screenshot shrank to fit the modal's height and was unreadable; the Type dropdown's trigger had a solid dark fill that showed as black on the glass modal (the extension card's Type list was the system's black menu); every modal said "Saved" on opening; Alt+Shift+S was already taken on the user's machine.
- What: a tall picture fills the left side's width at its own height and that side scrolls on its own, inside a `contain: strict` scroll area with async decoding so scrolling repaints only that side; the Type dropdown uses the transparent trigger (Source link field now the same height); the save label stays hidden until a change, shows "Saved" for 1.8 s, then fades (errors in red). Extension: shortcut Alt+Shift+H (popup says where to change it), the Type list uses Chrome's customizable select (dark glass, Chrome 135+; native list on older Chrome), version 1.0.1.
- Files: [ResourceDetail.tsx](src/features/resources/ui/ResourceDetail.tsx), [manifest.json](browser-extension/manifest.json), [popup.html](browser-extension/popup.html), [toast.js](browser-extension/toast.js)
- Verified: tsc clean; vitest resources (59) pass; `node --check` on toast.js; manifest parses. Desktop and Chrome checks left to the user.
- Commit: bcdecb5a, released as 0.16.1-local4

## 2026-12-16 10:20 IST — "Save to Hari" Chrome extension (L-547); Hari APK release retries
- Type: feature + CI fix
- Why: saving from the web meant copying a link into Hari and losing the picture, the page details and where a quote came from. The 0.16.1-local2 release failed: the Hari APK build couldn't download a Gradle plugin (`foojay-resolver-convention` 1.0.0) during a short plugin-portal outage, and the three quick retries failed on Gradle's cached miss
- What: new `browser-extension/` (Manifest V3, plain JS): right-click menus for picture, video, selected text, link and page, plus Alt+Shift+S; fetches the file with the page's sign-in (blob: files read inside the page), reads og/twitter/meta details, icon and keywords; a glass card in the page offers Type and tags; offline saves queue and retry every minute. Desktop: `browser_link.rs` serves 127.0.0.1:4519 for extension origins only, one-time 6-digit pairing code (10 min, 5 tries), tokens in `browser-link.json`, files to a temp folder, the focused window saves through `browserSave.ts` and answers. Settings → Resources → Chrome extension: Load extension (writes the folder, opens chrome://extensions, shows and copies the path), pairing code with countdown, Unpair, on/off. New source "Chrome extension". Release workflow: the APK step now tries 4 times, with `--refresh-dependencies` and a stopped Gradle daemon after the first, waiting 60, 120 and 240 s
- Spec: [browser-extension-plan.md](docs/specs/browser-extension-plan.md)
- Files: [background.js](browser-extension/background.js), [toast.js](browser-extension/toast.js), [page.js](browser-extension/page.js), [popup.js](browser-extension/popup.js), [browser_link.rs](src-tauri/src/browser_link.rs), [lib.rs](src-tauri/src/lib.rs), [browserSave.ts](src/features/resources/model/browserSave.ts), [BrowserExtensionSettings.tsx](src/features/resources/ui/BrowserExtensionSettings.tsx), [useResourceCapture.ts](src/features/resources/ui/useResourceCapture.ts), [hari-release.yml](.github/workflows/hari-release.yml)
- Verified: tsc clean; `cargo check`, `cargo fmt --check`, `cargo test --lib browser_link` (7) pass; vitest resources (59) and windowArgs pass; full vitest 8947 passed (one icon-catalog timeout under load, passes alone). Extension scripts pass `node --check`. Chrome and desktop checks left to the user
- Commit: 095a4ac0, released as 0.16.1-local3

## 2026-12-16 09:58 IST — Resources card actions and modal; MCP all-apps switch; skill row actions (L-545, L-546)
- Type: feature + UI
- Why: switching an MCP server off meant one toggle per app; the opened skill row repeated itself and spread its actions over two places; Resources had no quick copy or Open in folder, cropped long pictures, and the modal's text was hard to read over a white picture.
- What: merged `feature/reply-suggestions` (L-542 – L-544, fast-forward). MCP detail: a switch beside Test for every app copy, spinner while saving, icon-only Edit and Delete, Test tooltip names the config it uses. Skills: actions (Open file, Sync, Copy to library, Turn off, Delete) on the type and path line; "Switch every provider off", the provider names line and the Sync note removed. Resources: hover Copy (turns into a tick) and Open in folder on cards and list rows; masonry shows pictures in full (capped at 56rem); modal tint (`panelTint`); tall media beside the fields; Type dropdown beside Source link.
- Files: [McpServerDetail.tsx](src/features/settings/ui/McpServerDetail.tsx), [SkillRow.tsx](src/features/skills/ui/SkillRow.tsx), [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [icons.tsx](src/shared/ui/icons.tsx), [ResourceCardActions.tsx](src/features/resources/ui/ResourceCardActions.tsx), [ResourceCard.tsx](src/features/resources/ui/ResourceCard.tsx), [ResourceDetail.tsx](src/features/resources/ui/ResourceDetail.tsx), [resourceModel.ts](src/features/resources/model/resourceModel.ts), [Modal.tsx](src/shared/ui/Modal.tsx), [index.css](src/styles/index.css)
- Verified: tsc clean; vitest on resources, skills, settings and shared/ui pass (755). Desktop check left to the user.
- Commit: 095a4ac0, released as 0.16.1-local3

## 2026-12-16 05:00 IST — Suggested replies after an agent reply (L-544)
- Type: feature
- Why: replies often end with choices ("1A, 2B… or go with your picks") or a yes/no; answering meant typing it out after reading.
- What: when a reply finishes, the empty composer's Suggestions card shows the reply's questions as option pills and its yes/no, quoted reply or next steps at once, then 3–4 messages from one short helper call (last message + reply, tools off). Picks add up in the composer ("1A 2B", then messages), the picked row dissolves, Ctrl+Z takes one back, Esc hides; nothing is sent until Enter. Settings → Improve prompt: Suggested replies and its model. The card shell is now shared with typing suggestions.
- Decision: [DECISIONS.md](docs/DECISIONS.md) "Suggested replies" and "One warm agy acp" (2026-12-16). Spec: [reply-suggestions-plan.md](docs/specs/reply-suggestions-plan.md)
- Files: [replySuggestions.ts](src/features/prompt-improve/model/replySuggestions.ts), [replySuggestHelper.ts](src/integrations/harness/core/replySuggestHelper.ts), [useReplySuggestions.ts](src/features/prompt-improve/ui/useReplySuggestions.ts), [ReplySuggestionList.tsx](src/features/prompt-improve/ui/ReplySuggestionList.tsx), [SuggestionsCard.tsx](src/features/prompt-improve/ui/SuggestionsCard.tsx), [AutocompleteList.tsx](src/features/prompt-improve/ui/AutocompleteList.tsx), [Composer.tsx](src/features/sessions/ui/Composer.tsx), [promptImproveStore.ts](src/features/prompt-improve/model/promptImproveStore.ts), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [settings.ts](src/features/settings/model/settings.ts)
- Verified: tsc clean; vitest on prompt-improve, harness core, sessions and settings pass (the known `appearance` settings failure stays). Desktop check left to the user.

## 2026-12-16 04:10 IST — Operator picks the account and Interactive Claude for new chats (L-543)
- Type: feature + fix
- Why: an Operator chat could start Claude chats only on the project's selected account, and only Interactive when the new chat used the same model; Continue still forced Structured when Operator was on, although Operator works in Interactive since L-467; the "needs native transcript storage" refusal didn't say what was wrong.
- What: `sessions.start` takes `account` (ID or name, listed by `models.list`) and `claudeExecution` (`interactive` / `structured`); an explicit choice wins over a Mono's Interactive default and remote projects refuse Interactive. Continue keeps the Interactive choice. The refusal now names the case: private chats (the claude CLI always saves the conversation; `--no-session-persistence` is print mode only) or orchestration leads (parked in `docs/PARKED.md` with a plan).
- Files: [agentApp.ts](src/features/agent-app/model/agentApp.ts), [quickComposer.ts](src/features/quick-composer/model/quickComposer.ts), [quickLaunchSession.ts](src/app/model/quickLaunchSession.ts), [control_cli.rs](src-tauri/src/control_cli.rs), [ContinueButton.tsx](src/features/sessions/ui/ContinueButton.tsx), [AgentTranscript.tsx](src/features/sessions/ui/AgentTranscript.tsx), [App.tsx](src/app/App.tsx), [claudeInteractive.ts](src/integrations/harness/providers/claude/claudeInteractive.ts), [PARKED.md](docs/PARKED.md), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Verified: tsc clean; vitest on agent-app, quick launch, Continue, transcript and Interactive Claude pass; `cargo test --lib control_cli` 15 passed. Desktop check left to the user.

## 2026-12-16 03:00 IST — Antigravity AI helpers reuse one warm process (L-542)
- Type: feature
- Why: each helper call (Improve prompt, Reframe, Sharpen, titles…) on Antigravity started a new `agy acp`, so most of the wait was the CLI starting, not the model. Groundwork for reply suggestions, which need fast helpers.
- What: one `agy acp` started on first use in the empty helper folder serves every helper call as its own fresh session, closed afterwards. It forces the supervised mode, still fails a reply on any tool call, approval or question, stops after 10 idle minutes, restarts after a crash, and falls back to the old one-off process if it cannot start. Faster-helper ideas for Command Code and Claude are parked in `docs/PARKED.md`.
- Files: [antigravityCliHelperPool.ts](src/integrations/harness/providers/antigravity-cli/antigravityCliHelperPool.ts), [antigravityCliHelper.ts](src/integrations/harness/providers/antigravity-cli/antigravityCliHelper.ts), [antigravityCli.ts](src/integrations/harness/providers/antigravity-cli/antigravityCli.ts), [antigravityCliAdapter.ts](src/integrations/harness/providers/antigravity-cli/antigravityCliAdapter.ts), [PARKED.md](docs/PARKED.md), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Verified: tsc clean; vitest on the Antigravity provider pass (9 new warm-process tests). Real `agy` timing and the desktop check left to the user.

## 2026-12-16 01:10 IST — Resources analysis failed on Interactive Claude; Deselect all (L-541)
- Type: fix
- Why: every analysis failed with "Interactive mode needs native transcript storage. Use Structured for orchestration turns. No prompt was sent." after an Interactive Claude chat; selecting items to analyse had no obvious way to deselect them.
- What: the hidden chats started by Resources analysis and Mono habits copied the last chat's Interactive setting; they now always run Claude in Structured mode (`structuredClaude`). The Analyse bar's "Clear" became an always-visible "Deselect all".
- Files: [claudeInteractiveProtocol.ts](src/integrations/harness/providers/claude/claudeInteractiveProtocol.ts), [useResourceAnalysis.ts](src/app/hooks/useResourceAnalysis.ts), [useMonoHabits.ts](src/app/hooks/useMonoHabits.ts), [ResourceAnalyseControls.tsx](src/features/resources/ui/ResourceAnalyseControls.tsx)
- Verified: tsc clean; vitest on the Claude protocol, Resources and app hooks pass. Desktop check left to the user.
- Commit: 4dc4aa92; released as 0.16.1-local2; landing changelog f512–f518 (hari-landing)

## 2026-12-16 00:40 IST — Suggestions hover fix and chat-aware suggestions, New words menu, Reframe card alignment, queued message editor (L-539, L-540)
- Type: fix + feature
- Why: hovering Suggestions made rows and text jump; the New words card had no hover glide and no way to reuse a term; the third Reframe step sat out of line and Stop looked jittery; queued messages could only be edited on one line and their images could not be changed.
- What: hover in Suggestions only glides the marker (picking a row changed the ghost text, which grew the box and moved the list under the pointer); the Tab chip always takes its space; suggestions also finish words and phrases from this chat's last six replies. New words glide like a menu and a click on a term opens Copy, Add to prompt, Add to notes, Add to Prompts, Add to Resources, Send to phone. Step icons share one box; the timer has a fixed width and Stop a colour-only hover. Queued messages edit in a growing box with file chips (remove, add with the paperclip, paste images).
- Files: [AutocompleteList.tsx](src/features/prompt-improve/ui/AutocompleteList.tsx), [autocomplete.ts](src/features/prompt-improve/model/autocomplete.ts), [usePromptAutocomplete.ts](src/features/prompt-improve/ui/usePromptAutocomplete.ts), [promptRecall.ts](src/features/sessions/model/promptRecall.ts), [PromptModeCards.tsx](src/features/prompt-improve/ui/PromptModeCards.tsx), [TranscriptSelectionMenu.tsx](src/features/sessions/ui/TranscriptSelectionMenu.tsx), [QueuedMessageEditor.tsx](src/features/sessions/ui/QueuedMessageEditor.tsx), [MessageQueue.tsx](src/features/sessions/ui/MessageQueue.tsx), [Composer.tsx](src/features/sessions/ui/Composer.tsx), [SessionPane.tsx](src/features/sessions/ui/SessionPane.tsx), [App.tsx](src/app/App.tsx)
- Verified: tsc clean; vitest on prompt-improve, MessageQueue, QueuedMessageEditor, promptRecall, Composer pass. Desktop checks left to the user.
- Commit: 4dc4aa92; released as 0.16.1-local2; landing changelog f512–f518 (hari-landing)

## 2026-12-16 01:30 IST — Resources AI analysis, `/resources` in any chat, Resources shortcuts, Skills Inactive tab (L-534 to L-538)
- Type: feature
- Why: saved items had no write-up, so finding them later meant remembering the title; chats could not search the library; the capture and attach shortcuts were not in Keybindings; library-only skills looked active while no provider had them.
- What: an AI helper writes a short analysis for each Resources item (summary, highlights, why saved, when it helps, price and free tier, components), one at a time in the background with "Analysing N of M" and Stop; it runs on request (toolbar, Select mode, the item), at set times or when chats are quiet, and for new saves, and is saved in the item's `item.json`; search reads it. `resources.search/read/save/update` app actions and a `/resources` command. "App: Save to Resources" and "Composer: Attach Resource" (Ctrl+Alt+E) in Keybindings. Editable Source link; the Prompts tab shows only prompts saved into Resources. Skills gets a right-most amber Inactive tab (library-only and turned-off skills), replacing the Off section.
- Files: [resourceAnalysis.ts](src/features/resources/model/resourceAnalysis.ts), [useResourceAnalysis.ts](src/app/hooks/useResourceAnalysis.ts), [resourceTool.ts](src/features/resources/model/resourceTool.ts), [resourceToolHost.ts](src/features/resources/model/resourceToolHost.ts), [resourceModel.ts](src/features/resources/model/resourceModel.ts), [resourceSettings.ts](src/features/resources/model/resourceSettings.ts), Resources ui (`ResourceAnalyseControls`, `ResourceAnalysisMark`, `ResourceAnalysisSection`, `ResourceAnalysisSettings`, `ResourcesView`, `ResourceDetail`, `ResourceCard`, `ResourcesSettings`), [agentApp.ts](src/features/agent-app/model/agentApp.ts), [operatorCommand.ts](src/features/sessions/model/operatorCommand.ts), [Composer.tsx](src/features/sessions/ui/Composer.tsx), [settings.ts](src/features/settings/model/settings.ts), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx), [control_cli.rs](src-tauri/src/control_cli.rs), [skillInactive.ts](src/features/skills/model/skillInactive.ts), [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [SegmentedSwitch.tsx](src/shared/ui/SegmentedSwitch.tsx); spec [resources-analysis-plan.md](docs/specs/resources-analysis-plan.md)
- Verified: tsc clean; vitest 178 files pass (new: `resourceAnalysis`, `resourceTool`, `useResourceAnalysis`, `skillInactive`, plus cases in resourceModel, resourceSettings, agentApp, operatorCommand, settings); cargo check; `cargo test --lib` 1110 pass (2 known macOS path failures). Desktop checks pending (owner).
- Commit: 4dc4aa92; released as 0.16.1-local2; landing changelog f512–f518 (hari-landing)

## 2026-12-16 00:50 IST — Release 0.16.0-local100 failed; shipped as 0.16.1-local1 (L-533)
- Type: fix
- Why: the local100 release stopped at its first step ("Version 0.16.0-local100 is outside Hari's build number range"): the phone's build number is minor·10000 + patch·100 + local, so local only fits 0 to 99. Widening it would not have helped: the desktop updater compares versions by SemVer, where `local100` sorts before `local99` (letters compare as text), so local99 installs would never have been offered it.
- What: released as 0.16.1-local1 (SemVer above local99; phone build number 160101 above 160099). `just bump` now refuses a version that either updater would not see as newer. The tag `hari-v0.16.0-local100` (no release was made) was deleted.
- Files: [justfile](justfile) (`bump`), version files
- Verified: `just bump 0.16.0-local100` from local99 → refused with the SemVer message; `0.16.1-local100` → refused (build number range); `0.16.1-local1` → accepted, `versionCode` 160101
- Commit: f573ca7c; released as 0.16.1-local1

## 2026-12-16 00:20 IST — Brought Reframe/Sharpen and the Resources library onto this branch (L-527 to L-532)
- Type: fix
- Why: both features were built on `feature/prompt-modes` off 0.16.0-local98, while this branch had meanwhile used L-498 to L-503 for the Hari schedule batch, so the ids collided and two integration bugs came with the merge.
- What: merged `nakul-fork/feature/prompt-modes`; renumbered its ids (L-498→L-527, L-499→L-528, L-500→L-529, L-501→L-530, L-502→L-531, L-503→L-532) in code, tests, specs, decisions and the register. Three fixes on top: the Resources clipboard chord moved off Ctrl+Alt+H (the Share bar, L-320, holds it and registers first, so capture silently failed) to Ctrl+Alt+L; Settings → Resources now draws its cards with the shared Settings `Group`, so Settings search can scroll to "Resources folder", "Backup to GitHub" and "Save from any app" and flashes them like every other page; the resource preview uses the Share panel's clear glass, like the skill preview.
- Files: [resourceSettings.ts](src/features/resources/model/resourceSettings.ts), [resourceSave.ts](src/features/resources/model/resourceSave.ts), [resource_library.rs](src-tauri/src/resource_library.rs), [ResourcesSettings.tsx](src/features/resources/ui/ResourcesSettings.tsx), [ResourceDetail.tsx](src/features/resources/ui/ResourceDetail.tsx), [SettingsView.tsx](src/features/settings/ui/SettingsView.tsx) (`Group` exported), [settings.ts](src/features/settings/model/settings.ts), [lib.rs](src-tauri/src/lib.rs), docs records
- Verified: tsc ✅ vitest 8,853 ✅ (1 pre-existing: `iconCatalog` times out only under full parallel load, 5 ✅ alone) · cargo fmt ✅ check ✅ test 1,109 ✅ (2 pre-existing macOS `/opt/homebrew/bin` path tests) | manual: desktop checks below
- Commit: bbd81b34; hari-landing changelog f506–f511

## 2026-12-15 23:40 IST — Resources library (L-529 to L-532)
- Type: feature
- Why: Nakul's request — one library for links, products, repos, visuals, prompts, skills, MCP servers, ideas and terms, with notes and comments, attachable to chats, backed up to GitHub. Spec: `docs/specs/resources-library-plan.md`. Decisions: 2026-12-15 entries in `docs/DECISIONS.md`.
- What: a Resources tab (masonry, grid, list; group tabs; search; Filter; detail editor; drop and paste to save; saved prompts, glossary and bookmarks shown in place). Save from the Browser panel's right-click, chat links and selections, Ctrl+Alt+L from any app (Windows/macOS) and Hari's tile and share target. Attach with `~word` or the composer's Resources panel (tick, Attach (N items)). Plain files in a chosen folder; git commit on every change, pushes at set times with catch-up, Sync now, public-repo warning.
- Files: `src-tauri/src/resource_library.rs` (new), `lib.rs`, `quick_composer.rs` (capture chord), `link_preview.rs` (`fetch_public_image`), `mobile_share.rs` (`to_resources`); `src/features/resources/**` (new); `src/app/App.tsx`, `src/app/shell/{Sidebar,ProjectRail,MenuBar,TitleBar,SettingsRail}.tsx`, `src/features/workspace/model/appViewTabs.ts`; `src/features/sessions/ui/{Composer,TranscriptSelectionMenu}.tsx`; `src/features/browser/{model/browserMenu,model/linkMenu,ui/BrowserContextMenu,ui/LinkContextMenu}`; Settings (`settings.ts`, `SettingsView.tsx`); `src/shared/ui/icons.tsx`; `mobile/modules/hari-live/android/...` (`HariShare.kt`, `HariClip.kt`, manifest), `mobile/src/features/share/{shareModel,shareTransfers}.ts`.
- Verified: see the spec's Done line | manual: desktop and phone checks in the spec
- Commit: bbd81b34 (merged from `feature/prompt-modes`)

## 2026-12-15 21:10 IST — Reframe, Sharpen and autocomplete in the composer (L-527, L-528)
- Type: feature
- Why: Nakul's request — turn pstack's `/reframe` and `/sharpen` skills into composer actions that run outside the chat's context, show what changed so he learns the terms, plus local autocomplete. Spec: `docs/specs/prompt-modes-plan.md`.
- What: the ✨ arrow opens Reframe (Ctrl+Alt+R) and Sharpen (Ctrl+Alt+S) and an Autocomplete switch. Both rewrite in place through Improve's helper pipeline; a glass progress card and then a lesson card float above the composer (terms with sources and Save to glossary, "did you mean" chips, a pro's approach), toggled by a learnings pill. Reframe on Claude helpers may use only WebSearch/WebFetch to check sources; other helpers keep no tools and give look-up links marked not verified. Ghost-text autocomplete (Tab / Esc / Alt+Up-Down) from sent prompts (last 200, local), saved prompts, the glossary and file names.
- Files: `src/features/prompt-improve/model/promptModes.ts` (new) prompts, parser; `autocomplete.ts` (new) ranking; `promptImproveStore.ts` (lines 30-33, 291-333, 521-550) mode instructions, history, glossary terms; `ui/PromptModeMenu.tsx`, `PromptModeCards.tsx`, `AutocompleteList.tsx`, `usePromptAutocomplete.ts` (new); `ui/usePromptImprove.ts` (lines 66-173, 381-435) modes, lesson, choices; `ui/PromptImproveControls.tsx` (lines 40-80, 238-283) split ✨, pill, inline cards; `src/integrations/harness/core/promptImproveHelper.ts` (lines 62-91, 130-214) mode + web access; `providers/claude/claudeText.ts` (lines 44-50, 415-445, 534-561), `claudeProtocol.ts` (lines 487-488, 522-524), `claudeAdapter.ts` (line 171) web-only helper; `src/features/sessions/ui/Composer.tsx` (lines 1334-1364, 2029-2037, 2694-2700, 2795-2802) autocomplete, shortcuts, floating cards, ghost text; `QuickComposer.tsx` (lines 720-724) shortcuts; Settings (`settings.ts` lines 706-723, 2350-2360; `SettingsView.tsx` lines 2358-2418, 2543-2555); `icons.tsx`, `index.css` (lines 5394-5422); `NOTICE` pstack MIT attribution.
- Verified: tsc ✅ vitest 8,799 ✅, 1 fail pre-existing on the base commit (`SettingsView.test.ts` appearance page) | manual: desktop checks in the spec
- Commit: bbd81b34 (merged from `feature/prompt-modes`)

## 2026-12-15 19:25 IST — Skills: type tabs and skill cards, glass preview centred on the page, honest duplicate count (L-526)
- Type: change
- Why: the page offered four views (All, By type, By provider, Most used) when by type is the only one worth having; a row showed the name and the description side by side at the same weight, so nothing read as a heading and there was no sign of which providers hold the skill; the preview dialog still looked near-black, because `glass="composer"` fills 45% of the window base colour instead of the Share panel's blur-with-almost-no-fill; the dialog is portalled to the body, so it centred on the window and sat about 150px left of the page it covers; and the “14 duplicates” warning was mostly made up — a scan of this machine found 3 real name clashes and 10 look-alike groups from a heuristic that paired anything sharing a guessed type and a five-letter name start (`animate` with `animation-vocabulary`, `ai-integration` with `api-integration`).
- What: the view switch is gone and the types are tabs across the top (All first, each with its count); one type shows at a time, so the list starts at the top of the page instead of behind a column of folding headers. Dragging a skill onto a tab still moves it to that type — `SegmentedSwitch` takes an optional `onOptionDrop`, and the tab lights up while the pointer is over it. A row is now a small card: the name as a 14px semibold heading with the provider marks (the same logos the session list uses) at the right end of that line, the description on the line below, and the type pill moved into the opened row, where it has space and a label. The preview opens on a new `glass="panel"` surface — the Share panel's treatment, a blur with a 4% fill — and `Modal` takes a `centerOn` ref so the dialog centres over the Settings pane and follows it when the sidebar or window resizes. `findSimilarSkills` now only groups names that are the same name written another way (case, separators and a trailing s), so look-alikes stop being flagged; the warning button counts real clashes only, and look-alike groups are reachable through a quiet button when there are no clashes.
- Files: `src/shared/ui/Modal.tsx`, `src/shared/ui/SegmentedSwitch.tsx`, `src/styles/index.css`, `src/features/skills/ui/SkillRow.tsx`, `src/features/skills/ui/SkillsPage.tsx`, `src/features/skills/model/skillTypes.ts`, `src/features/skills/model/skillTypes.test.ts`, `src/features/skills/ui/SkillsPage.test.ts`
- Checks: `npx tsc --noEmit` clean; `npx vitest run src/features/skills` 145 passed; `npx vitest run src/shared/ui src/features/mobile` 174 passed; `npx vitest run src/shared/ui src/features/sessions/ui/ChatPanel.test.ts` 53 passed; `npx vitest run src/features/settings src/shared/ui/Modal.test.ts` 551 passed.
- Commit: fe744739; hari-landing changelog f489–f505

## 2026-12-15 18:05 IST — Skills page on the Settings look: one scrolling list, glass preview, actions inside the open row (L-525)
- Type: change
- Why: the Skills page used its own headings and text sizes, broke the list into pages of twelve, opened the preview on a dark near-opaque panel, hid Sync and Delete behind hover, and crammed the row's details into the left half with the providers box empty on the right.
- What: the page now uses the same type scale and card as every other Settings page (13px section heading with a 12px description, 13px/12px rows, `rounded-xl border-content/10 bg-content/3`), the filter, rescan and view switch sit on their own row above the card, and the whole filtered list scrolls on one page — no page numbers. The skill preview opens on the app's glass (`glass="composer"`) instead of a dark fill. Sync, Copy to library and Delete only appear when the row is opened, next to the provider switches, and each provider is a full-width line with its folder path on the left and the switch at the right edge. The collapsed row keeps the name, type pill, uses and the open control only.
- Files: `src/features/skills/ui/SkillsPage.tsx`, `src/features/skills/ui/SkillRow.tsx`, `src/features/skills/ui/SkillInstallPanel.tsx`, `src/features/skills/ui/SkillsPage.test.ts`, `src/features/skills/ui/SkillsPageInstall.test.ts`
- Checks: `npx tsc --noEmit` clean; `npx vitest run src/features/skills` 145 passed.
- Commit: fe744739

## 2026-12-15 17:05 IST — Skills: one library, a switch per provider, sync only on a button (L-524)
- Type: feature
- Why: sync ran by itself on app start and on every visit to the Skills page, so there was no way to keep a skill out of one provider: the next automatic run copied it straight back. Turning a skill off was all-or-nothing and moved folders into `~/.monocode/disabled-skills`, which is a second place to lose a skill.
- What: `~/.agents/skills` is the one library, and each skill's row carries a switch per provider that has its own folder (Claude, OpenCode; Codex and Antigravity read the library itself, so they have no switch). Switching a provider off deletes that provider's copy of that one skill and nothing else; switching it on re-creates it from the library, as a junction where the file system allows one. Nothing is pushed out on its own any more: app start and page load only take skills in (which can only fill gaps in the library), and copies go out when the user presses Sync — the global Sync & sort, or the Sync button that appears on a row on hover or keyboard focus. The helper text under both says a sync adds the skill to every provider, including ones switched off. Delete now lists the exact folders it would remove and keeps copies inside the project unless that line is ticked. A project-only skill gets Copy to library so Sync can reach it.
- Files: `src-tauri/src/skills/manage.rs` (`sync_to_targets` takes one folder, `sync_in_with` takes `push`, `push_one_in`, `places_in`, `set_provider_in`, `delete_plan_in`, `delete_in`, `copy_to_library_in`, `safe_folder`, `SWITCHABLE`), `src-tauri/src/lib.rs`, `src/features/skills/model/skills.ts`, `src/features/skills/ui/SkillRow.tsx`, `src/features/skills/ui/SkillsPage.tsx`
- Commit: fe744739
- Verified: `cargo fmt --check` clean · `cargo check --lib` clean (one unrelated pre-existing warning) · `cargo clippy --lib --all-targets` adds nothing in `skills/manage.rs` · `cargo test --lib skills` 77 passed · `npx tsc --noEmit` clean · `npx vitest run src/features/skills src/integrations/harness/core/skillTypeHelper.test.ts` 155 passed. The desktop check by hand is still open.

## 2026-12-15 14:13 IST — Skills: types and icons, sync to every provider, install by command (L-520, L-521, L-522, L-523)
- Type: feature
- Why: skills were only copied to a few folders, so a skill that lived in one MonoCode account or in OpenCode's own folder was invisible everywhere else; the page grouped skills by seven "steps" that did not match how they are actually used; and adding a skill meant leaving MonoCode for a terminal to run the Skills CLI by hand.
- What: sync now writes into every MonoCode Claude account folder and `~/.config/opencode/skills`, and adopts from those plus `~/.gemini/antigravity/skills` before copying anything out (Codex and Antigravity read `~/.agents/skills` themselves, per Antigravity's own docs, so they need no copies). Steps are replaced by ten types with a per-skill icon, stored in `~/.monocode/skill-types.json` as the user's own choices plus a separate `auto` half for the model's, so a re-run never overwrites a hand-picked type; the old `skill-steps.json` migrates once. One "Sync & sort" button syncs, rescans and then asks the AI helper model (same target list as the whiteboard helper, batches of 40) to sort what the user has not sorted. "Install" runs `npx skills add <source> -g -a codex -y` with the audit left on, shows the exact command first, streams stdout and stderr, and stops the whole process tree on Stop; "Update all" runs `npx skills update -g -y`. The list itself is now one row per skill, twelve to a page, opening in place for the path, Open file and Turn off.
- Files: [manage.rs](src-tauri/src/skills/manage.rs), [install.rs](src-tauri/src/skills/install.rs), [skills.rs](src-tauri/src/skills.rs), [lib.rs](src-tauri/src/lib.rs), [skillTypes.ts](src/features/skills/model/skillTypes.ts), [skillIcons.ts](src/features/skills/ui/skillIcons.ts), [skillTypeHelper.ts](src/integrations/harness/core/skillTypeHelper.ts), [SkillRow.tsx](src/features/skills/ui/SkillRow.tsx), [SkillInstallPanel.tsx](src/features/skills/ui/SkillInstallPanel.tsx), [SkillsPage.tsx](src/features/skills/ui/SkillsPage.tsx), [skills.ts](src/features/skills/model/skills.ts) — spec: [skills-types-sync-install-plan.md](../specs/skills-types-sync-install-plan.md)
- Commit: fe744739
- Verified: tsc ✅ · vitest src/features/skills + skillTypeHelper ✅ (151) · cargo fmt --check ✅ · cargo check --lib ✅ · cargo test --lib skills ✅ (69) · desktop UI still to be checked by hand (rows, pagination, pickers, a real `npx skills add` run).

## 2026-12-15 09:14 IST — MCP switches are global per app; Centre chat experiment; Hari sheet glass (L-517, L-518, L-519)
- Type: feature
- Why: MCP servers were switched per project and per provider in MonoCode's own list, so servers loaded where they weren't wanted and switching one needed a restart. The chat column sat off-centre beside the sidebars. Hari's New session sheet had a dark fill unlike the other sheets.
- What: Settings → MCP is two columns: servers on the left (search, All / On / Off), and per app on the right a toggle, Edit (opens the file), Delete (with a confirm) and Connect. A switch writes the app's own global config (Claude `deniedMcpServers`, Codex `enabled = false`, OpenCode `enabled: false`, Antigravity `disabled: true`), the same in every account of that app, and open chats pick it up without a restart. Add puts a server into every app, switched off. Experimentation → "Centre chat in the window" centres the single chat column on the window when it fits. Hari's New session sheet, icon picker and (Android, with a wallpaper) composer use the Schedule sheet's glass. Also: the Phone button no longer leaves an unhandled error when it can't listen for share changes.
- Files: [global.rs](src-tauri/src/mcp/global.rs), [controls.rs](src-tauri/src/mcp/controls.rs), [McpSettings.tsx](src/features/settings/ui/McpSettings.tsx), [McpServerDetail.tsx](src/features/settings/ui/McpServerDetail.tsx), [McpAddServerModal.tsx](src/features/settings/ui/McpAddServerModal.tsx), [mcpLibrary.ts](src/features/settings/model/mcpLibrary.ts), [mcpApply.ts](src/features/settings/model/mcpApply.ts), [claudeMcpGeneration.ts](src/integrations/harness/providers/claude/claudeMcpGeneration.ts), [codex.ts](src/integrations/harness/providers/codex/codex.ts), [centreShift.ts](src/features/sessions/model/centreShift.ts), [useCentreShift.ts](src/features/sessions/ui/useCentreShift.ts), [SessionPane.tsx](src/features/sessions/ui/SessionPane.tsx), [ShareButton.tsx](src/features/mobile/ui/ShareButton.tsx), [TabSheet.tsx](mobile/src/features/tabs/TabSheet.tsx), [ComposerGlass.tsx](mobile/src/features/sessions/ComposerGlass.tsx); spec [mcp-global-per-provider-plan.md](docs/specs/mcp-global-per-provider-plan.md)
- Commit: fe744739
- Verified: tsc ✅ vitest 836 files ✅ (no unhandled errors) · cargo fmt ✅ · cargo test 1079 ✅ / 2 ❌ (`fs.rs` git PATH tests, another session's work) · clippy ❌ only in other sessions' files (`harness.rs`, `claude_interactive.rs`, `attachment_storage.rs`, `clickup.rs`, `activity/store.rs`, `mobile_*`) · Hari tsc ✅ lint ✅ vitest 65 ✅ — desktop and phone checks pending

## 2026-12-13 — MCP panel layout exploration
- What: Three isolated desktop layouts with sample provider connections. No shipped behavior changed.
- Files: `prototypes/mcp/main.tsx` (line 1 onward), `Matrix.tsx`, `Provider.tsx`, `Inspector.tsx` and supporting files beside them.
- Verified: Project and prototype type checks passed. `prototypes/mcp/check.cjs` passed in Edge. Layout selection pending.
- Commit: fe744739

## 2026-12-12 11:12 IST — A stopped background agent no longer pins the model and effort (L-516)
- Type: fix
- Why: every send showed "Claude still has work running in the background, so this message was sent with the settings it is running on" long after the workflow that started the work was stopped, and a model or effort change made on the desktop or the phone never took effect.
- Root cause: a subagent is tracked by its `SubagentStart`/`SubagentStop` pair, but a stopped subagent never gets a `SubagentStop`. The task list Claude sends with every `Stop` hook does list subagents (`type: "subagent"`, id equal to `agent_id` — confirmed against Claude CLI 2.1.346), yet the reconcile replaced only the `task:` keys, so the orphaned `agent:` key stayed forever. That key keeps `waitingOnBackground` true, which is what sends on the launch settings (L-365) and what blocks idle shutdown and compaction.
- What: the `Stop` snapshot now replaces every tracked key, agents included, and re-keys each entry by its type so a later `SubagentStop` still matches.
- Files: [claudeInteractive.ts (lines 430-460)](src/integrations/harness/providers/claude/claudeInteractive.ts:430), [claude_interactive.rs (lines 666-686)](src-tauri/src/claude_interactive.rs:666), [claudeInteractive.test.ts (lines 1586-1631)](src/integrations/harness/providers/claude/claudeInteractive.test.ts:1586)
- Commit: fe744739
- Verified: desktop tsc ✅ — vitest src/integrations/harness ✅ (1540) — cargo test --lib claude_interactive ✅ (17) — both new tests fail without the fix — payload shape checked against a live `claude -p` run with command hooks on Stop/SubagentStart/SubagentStop: a stopped subagent fires SubagentStart and no SubagentStop, and the Stop list comes back empty


## 2026-12-12 10:59 IST — A file link opens the file it names (L-515)
- Type: fix
- Why: a chat showed the full path of the global `CLAUDE.md` under `AppData`, but clicking it opened `Backup/CLAUDE.md` inside the open project instead.
- Root cause: `resolveOpenablePath` matched the link against the project index and, on a miss, fell through to matching by file name alone — picking the shortest same-named file in the project. That repair is meant for a path the agent wrote loosely, but nothing stopped it from rewriting a full path to a real file somewhere else.
- What: a link whose path exists now opens that file, and the by-name repair runs only when nothing exists where the link points.
- Files: [fileIndex.ts (lines 240-246, 273-277)](src/features/files/model/fileIndex.ts:240), [fileIndex.related.test.ts (lines 61-72)](src/features/files/model/fileIndex.related.test.ts:61)
- Commit: fe744739
- Verified: desktop tsc ✅ — vitest src/features/files + AgentMarkdown ✅ (338) — the new test fails without the fix and returns the exact wrong path the user saw — no lint config on desktop — build not run (no routing/asset change)

## 2026-12-11 13:59 IST — Schedule dialog has its padding back (L-494)
- Type: fix
- Why: on the desktop, the "Schedule a prompt" dialog's fields, calendar and Schedule button touched the dialog's edges, while its title sat indented.
- Root cause: the shared Modal pads only its header (`px-4 pt-3`); each dialog pads its own body. The schedule form had no padding of its own.
- What: the form now has the same 16px sides as the title, and room above and below.
- Files: [ScheduledPromptForm.tsx (line 167)](src/features/scheduled-prompts/ui/ScheduledPromptForm.tsx:167)
- Commit: fe744739
- Verified: desktop tsc ✅ — no test (a padding class; the form has no render test) — desktop check pending

## 2026-12-11 13:58 IST — Working cards show model, effort and account; the panel folds onto its button (L-514)
- Type: feature + fix
- Why: closing the Working panel ended as a flat glass strip above and to the right of the Working button instead of on it, and the cards did not say which model, effort or account a run used.
- Root cause (close): the frame was scaled around the row's middle (`scale(x, 0.04)`), which shrinks it toward that point but does not put its edges on the row's edges, so it ended wider than the row, shifted right, and sitting above it.
- What: closing now moves and scales the frame onto the row's own rectangle (origin at its corner), still a transform only, so the glass keeps its blur and reduced motion stays instant. Each card's third line now reads harness icon, model · effort · account (account only when the provider has two or more), with the project at its right end; the finish time and duration moved to the end of the status line. The values come from what the latest turn recorded, else the chat's current choice. The card's tooltip and screen-reader label include them.
- Files: [liveAgents.ts](src/features/sessions/model/liveAgents.ts), [LiveAgentsPreview.tsx](src/features/sessions/ui/LiveAgentsPreview.tsx), [liveAgents.test.ts](src/features/sessions/model/liveAgents.test.ts), [LiveAgentsPreview.test.ts](src/features/sessions/ui/LiveAgentsPreview.test.ts)
- Commit: fe744739
- Verified: desktop tsc ✅ vitest src/features/sessions + src/app/shell 2399 ✅ (the fold test fails on the old code) — desktop check pending

## 2026-12-11 13:51 IST — Sent files sit in a pile that lifts on hover (L-513)
- Type: feature
- Why: a message with several files showed them as a wrapping row of chips; a small pile reads quicker and takes less room.
- What: in a sent message, two or more files (not the large photos) sit in an overlapping pile: the first in front, up to two more stepping right and up behind it, and "+N" for the rest. The card under the pointer (or holding keyboard focus) lifts slightly and comes to the front. "See all" spreads them into the old row, and "Stack" folds them back. Each card still opens and drags as before. The composer keeps its row so files stay removable.
- Files: [AttachmentChip.tsx](src/features/sessions/ui/AttachmentChip.tsx), [AgentTranscript.tsx](src/features/sessions/ui/AgentTranscript.tsx), [AttachmentStack.test.ts](src/features/sessions/ui/AttachmentStack.test.ts), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: fe744739
- Verified: desktop tsc ✅ vitest src/features/sessions/ui 831 ✅ — desktop check pending

## 2026-12-11 13:35 IST — Hari no longer sends photos twice (L-512)
- Type: fix
- Why: a message with 4 photos sent from the phone mid-turn arrived, and a second copy with the photos but no words sat in the desktop's queue as "4 attachments".
- Root cause: Send clears the typed words at once (a ref) but the attached files and the "sending" flag only on the composer's next redraw. Preparing 4 photos for the request keeps the phone busy, so a second tap handled before that redraw still passed the send check, read no words and the old photos, and sent `("", 4 photos)`. Being different from the first, it got its own command ID, so the desktop's repeat check (by ID) rightly took it as a new message and queued it behind the running turn.
- Ruled out: a resend of the same request by the phone link: the desktop answers a repeated command ID from its first run (`receipts` in `useMobileWorkspace`), and a resend would have carried the words.
- What: a send holds a lock from the tap until the composer has redrawn without the message, so further taps until then do nothing. It lets go once the send finishes or fails, so a retry still works. The same covers a message kept on the phone while the computer is away.
- Files: [Composer.tsx](mobile/src/features/sessions/Composer.tsx), [Composer.test.tsx](mobile/tests/Composer.test.tsx), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: fe744739
- Verified: regression tests failed before the fix (second send was `("", 4)`) and pass after. Hari tsc ✅ lint ✅ (changed files; the known `Composer.test.tsx` display-name error stays) vitest 489 ✅ (`watchFrames.test.ts` known load failure) — phone check pending

## 2026-12-11 10:37 IST — Hari composer gives the chat room while typing (L-511)
- Type: feature
- Why: with the keyboard open the composer (more so with images attached) took most of the screen, so past messages and the reply could hardly be scrolled or read.
- What: as the keyboard rises, the card folds what it doesn't need for typing. A session's project and branch line fades away, the field stops at about a sixth of the screen (its text scrolls inside), and attachments tuck into a small overlapping stack of thumbnails ("+N" past three) beside the model. Tapping the stack lowers the keyboard, and the full strip with its remove buttons comes back. The fold follows the keyboard's own slide; with reduced motion it is instant. A new chat keeps its project picker.
- Files: [Composer.tsx](mobile/src/features/sessions/Composer.tsx), [ProjectScreen.tsx](mobile/src/features/workspace/ProjectScreen.tsx), [Composer.test.tsx](mobile/tests/Composer.test.tsx), [LOCAL-FEATURES.md](docs/LOCAL-FEATURES.md)
- Commit: fe744739
- Verified: Hari tsc ✅ lint ✅ (changed files; the known `Composer.test.tsx` display-name error stays) vitest 487 ✅ (`watchFrames.test.ts` known load failure) — phone check pending

## 2026-12-11 10:37 IST — Model chooser lists models in place; attaching works again (L-510)
- Type: fix
- Why: a schedule's Model kept loading; attaching an image failed with "IllegalStateException: Attempting to launch an unregistered ActivityResultLauncher"; changing model in the same provider meant going through Switch.
- Root cause (Model): the chooser looked for the schedule's project only in the workspace list, which leaves out hidden or other-computer projects, so it never asked for models and showed the spinner for ever.
- Root cause (attach): Expo's activity-result registry drops the pickers when Android destroys MainActivity for a configuration change it doesn't handle (font size or weight, display size, language) and doesn't register them again while Hari's process lives on (its foreground services keep it alive). Expo issue #50386; the fix (PR #49634) isn't released.
- What: the chooser also looks in every project, and says the project isn't on the computer any more if it is gone. Under the effort slider a "Change model" card lists the provider's models, folded by default and opening in place; Switch is only for another provider. A config plugin lets MainActivity ride out those changes, so the pickers stay registered; if Android still resets them, the message says to close Hari fully and open it again.
- Files: [ProviderModels.tsx](mobile/src/features/models/ProviderModels.tsx), [ModelPicker.tsx](mobile/src/features/models/ModelPicker.tsx), [with-main-activity-config-changes.js](mobile/plugins/with-main-activity-config-changes.js), [app.config.js](mobile/app.config.js), [attachments.ts](mobile/src/features/sessions/attachments.ts), [Composer.tsx](mobile/src/features/sessions/Composer.tsx), [SharePanel.tsx](mobile/src/features/share/SharePanel.tsx), tests (`ModelPicker`, `mainActivityConfigChanges`, `drafts`, `appConfig` fixture)
- Commit: fe744739
- Verified: Hari tsc ✅ lint ✅ vitest 487 ✅ — needs a native build (manifest); phone check pending

## 2026-12-11 10:37 IST — Hari sheets slide and drag; the schedule form is one; More menu dims (L-508, L-509)
- Type: feature
- Why: the sheets barely moved as they opened; the new or edit schedule form was a plain screen; the More drop-up showed the wallpaper behind it instead of the sheets' dimmed glass.
- What: one `GlassSheet` for every sheet. It slides up from the bottom over a dimming screen (300 ms, a sheet's curve; 220 ms down) and follows a drag on its top: down far or fast enough closes it. The schedule form opens two thirds up as that sheet, drags up to near the top (and goes there when the keyboard opens), and scrolls inside, with its check beside the title. The More menu dims the screen and blurs the wallpaper under its glass.
- Files: [GlassSheet.tsx](mobile/src/ui/GlassSheet.tsx), [ChoiceMenu.tsx](mobile/src/ui/ChoiceMenu.tsx), [SheetGlass.tsx](mobile/src/ui/SheetGlass.tsx), [Backdrop.tsx](mobile/src/features/wallpaper/Backdrop.tsx), [MoreMenu.tsx](mobile/src/features/tabs/MoreMenu.tsx), [ScheduleSheet.tsx](mobile/src/features/schedules/ScheduleSheet.tsx), [schedules/_layout.tsx](mobile/src/app/schedules/_layout.tsx), [schedules/edit.tsx](mobile/src/app/schedules/edit.tsx), [schedules/index.tsx](mobile/src/app/schedules/index.tsx), tests (`glassSheetMock.tsx`)
- Commit: fe744739
- Verified: Hari tsc ✅ lint ✅ vitest 487 ✅ — phone check pending
