# Progress — Hari: schedule polish, background runs, model chooser, composer, offline queue (L-498 – L-512)

Branch `nakul/windows-support-upstream-0.16.0`, base `bdf66df9`. Created 2026-12-11 08:49 IST.

## Idea

Twelve issues from trying scheduled prompts (L-494) on the phone, plus nearby rough edges:

| # | Issue | ID |
|---|---|---|
| 1 | Schedule form drawers (Day, Hour, Minute, Project, Send in) and the row "…" sheet use a solid black panel, not the glass look | L-498 |
| 2 | Schedule form has a top-right check and a big Schedule button for the same action | L-499 |
| 3 | The schedule's Model chooser fails with the computer off | L-499 |
| 4 | Tapping a scheduled prompt should open it in a glass sheet with Edit / Delete at the top right | L-499 |
| 5 | A schedule ran only when Hari was opened, not at the set time | L-500 |
| 6 | Sessions tab showing one project: "+" asks for a project again | L-501 |
| 7 | Model chooser: show the current model, effort and accounts at once; "Switch" goes provider → model → its options | L-502 |
| 8 | Hari composer with attachments shows about two lines of a long message | L-503 |
| 9 | Desktop Share panel composer stays one line | L-504 |
| 10 | Sending while the computer is offline should queue and send in order on reconnect | L-505 |
| 11 | "Saved on this phone", "Message not sent", "Could not change the session" are black Android alerts | L-506 |
| 12 | "Desktop window did not answer" until MonoCode was force-quit | L-507 |
| 13 | Sheets barely slide up; the schedule form should be the same sheet, draggable like a drawer (phone test) | L-508 |
| 14 | The More drop-up shows the wallpaper, not the sheets' dimmed glass | L-509 |
| 15 | A schedule's Model spins for ever; attaching fails with "unregistered ActivityResultLauncher"; changing model in the same provider needs Switch | L-510 |
| 16 | With the keyboard open the composer (more so with images) hides the chat and the reply | L-511 |
| 17 | A message with 4 photos also left a "4 attachments" copy in the desktop queue | L-512 |

User story: As a Hari user away from my desk, I want schedules, sends and model choices to work
whether or not the computer is awake, in the app's own glass look, so I can rely on the phone.

## Research

- **Item 1.** `ChoiceSheet` (`mobile/src/ui/ChoiceMenu.tsx`) paints `colors.sheet` (#181818). The
  More menu (L-476) already has the glass recipe: Android with a wallpaper → `BackdropWindow`
  (the wallpaper blurred) plus a `colors.listCard` tint; iOS → `BlurView`; no wallpaper or glass
  off → `colors.sheet`. Reusing it in `ChoiceSheet` fixes every drawer that uses `ChoiceMenu`.
- **Item 3.** `useModelCatalog` keeps catalogs only in an in-memory `Map`, so a cold start with
  the computer off has nothing. The catalog is small JSON; `expo-sqlite/kv-store` (already used
  for every per-computer store) can keep the last one per computer and project.
- **Item 5.** Evidence: the phone is Xiaomi / HyperOS (L-247, L-334). On MIUI/HyperOS an app
  without **Autostart** is not started by alarms or broadcasts once its process is gone, and
  battery "restricted" apps get alarms late (dontkillmyapp.com/xiaomi). When Hari is opened,
  `ScheduleSync` → `syncAlarms` arms the overdue alarm again, Android fires a past-due exact alarm
  at once, and the prompt is sent: exactly "it ran when we opened the app". The JS task itself
  (`scheduleRun.ts`) reads its store synchronously and works headless. No logcat was available,
  so the fix also records when the phone's alarm actually went off.
  - `setAlarmClock()` alarms are exempt from Doze and App Standby limits and are what clock apps
    use; they also exempt the foreground-service start (Android 12+ "exact alarm" exemption).
    Cost: Android shows an alarm icon and the next alarm time; acceptable for a timed send.
  - The real switch on Xiaomi is Autostart + "No restrictions" battery. Android exposes
    `isIgnoringBatteryOptimizations` and `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`; Autostart
    has no public API, only Xiaomi's settings screen, so Hari can open it but not read it.
- **Item 8.** Root cause: the field is uncontrolled and is remounted with seeded text
  (`setFieldText`) after a failed send and after dictation. Android doesn't fire
  `onContentSizeChange` for a `defaultValue`, so `inputHeight` stays at `INPUT_MIN` (64 dp); the
  screenshot measures ~61 dp. A failed send ("did not answer", item 12) restored the text, which
  is how it showed up. The 160 dp cap is also small on a tall phone.
- **Item 9.** Root cause: `ShareComposer`'s textarea is `rows={1}` with no auto-resize, so it
  never grows. A textarea grows only by script (set height from `scrollHeight`) or CSS
  `field-sizing: content` (Chromium 123+, so WebView2 has it; not WebKit's older builds). The app
  already has `resizeComposer()` (chat composer, Mono composer): reuse it, with a cap and scroll.
- **Item 11.** Hari has no toast. Notices are inline (notes banner) or `Alert.alert`.
- **Item 12.** `webview-crashes.log` has no entry for the incident, so the page process neither
  crashed nor was reported unresponsive. Every phone request waits 25 s on the owner window's JS
  listener (`useMobileWorkspace.ts`), which awaits workspace calls; one that never settles (a
  stuck invoke) or a page that stops running JS yields "Desktop window did not answer", and the
  scheduled runner goes through the same path. There is no record of which call hung.

## Plan

- **L-498 glass sheets.** New `mobile/src/ui/SheetGlass.tsx`: the More menu's background as a
  reusable absolute layer. `ChoiceSheet` uses it (transparent sheet, glass behind). Cards inside
  stay `surfaceRaised` so text reads.
- **L-499 schedules.** Remove the header check (keep the Schedule button). Rows open a detail
  sheet (`ScheduleSheet`) built on the same glass: prompt, when, project, chat, model, status or
  error, and Edit / Delete at the top right (Edit only while waiting). Model chooser offline: the
  catalog is kept per computer and project and shown when the computer can't be reached, with a
  note that it's from the last connection.
- **L-500 background runs.** Alarms via `setAlarmClock` (fallback to the exact/inexact path).
  A Schedules card "Let Hari run in the background" shown while battery optimisation is on, with
  "Allow" (system dialog) and, on Xiaomi/Redmi/POCO, "Autostart" (Xiaomi's screen, falls back to
  app settings). The headless task records when it started; a run that started more than 2 min
  after its time says "Sent N min late: Android held Hari" in the details. If the foreground
  service is refused, a notification "Tap to send your scheduled prompt" opens Hari, which sends
  it (the re-arm path).
- **L-501 "+" in a project.** Sessions tab with one project selected: "+" opens a new session in
  it; All projects keeps the picker.
- **L-502 model chooser.** One screen, three steps on the same route:
  1. *Current*: the selected model card, its options (effort and the rest, from `ModelOptions`)
     and the Account block, all inline; a "Switch" button.
  2. *Providers*: banner "Switching from {Provider · Model}"; the providers as rows.
  3. *Models*: banner "Switching from {Provider · Model} → {Provider}"; that provider's models.
     Tapping one applies it and returns to *Current* with its options shown.
  Search stays; the `/models/options` route stays for other callers.
- **L-503 composer height.** A hidden measuring `Text` at the field's width drives the height
  for any text (typed, restored, dictated), and the cap becomes ~28% of the window (min 160).
- **L-504 Share composer.** `resizeComposer` on draft change, cap ~40% of the panel's window
  height (min 160), scroll inside past it.
- **L-505 offline queue.** Per computer and session outbox in kv-store. Sending with the computer
  offline (or a "can't reach" failure) queues the message with its attachments; queued messages
  show above the composer (QueueStrip's look) with remove; on reconnect they go one by one,
  oldest first, stopping at the first failure. A failure where the computer may have received it
  ("did not answer") restores the draft instead of re-sending, so nothing is sent twice.
  New sessions still need the computer (the project page says so).
- **L-506 notices.** `mobile/src/ui/Notice.tsx`: a glass toast at the top (LiquidView), title +
  message, auto-hides, tap to dismiss; a host in the root layout and `showNotice()` anywhere.
  Replaces the three alerts (and the schedules "Couldn't refresh").
- **L-507 desktop watchdog.** Rust logs each unanswered phone request (method, window, wait) to
  `mobile-bridge.log` and then pings the window with a no-await event. No answer in 5 s → the
  page is hung: reload it (L-160's limit of 3 per 2 minutes) and log it. The phone's message
  says the computer's window was restarted and to try again.

## Todos

- [x] L-498 SheetGlass + ChoiceSheet
- [x] L-499 header check, detail sheet, offline model catalog
- [x] L-500 setAlarmClock, background card, late note, refused-service notification
- [x] L-501 "+" in a project
- [x] L-502 model chooser
- [x] L-503 composer measuring
- [x] L-504 Share composer resize
- [x] L-505 offline outbox
- [x] L-506 Notice + replace alerts
- [x] L-507 bridge log + watchdog
- [x] Records: LOCAL-FEATURES, changelog; checks
- [x] L-508 GlassSheet slide/drag; schedule form sheet
- [x] L-509 More menu dim + blur
- [x] L-510 models in place, project lookup, configChanges plugin, pickProblem
- [x] L-511 composer typing posture
- [x] L-512 composer sends once

## Acceptance criteria

- Every `ChoiceMenu` drawer shows the wallpaper through it when glass is on.
- The schedule form has one save action. A row opens its details with Edit / Delete.
- With the computer off, the schedule's Model chooser lists the last known models.
- On a phone with Hari allowed in the background, a schedule fires within a minute of its time
  with Hari closed; the details show when the phone sent it.
- In a single project, "+" opens a new session there with no picker.
- The model chooser opens on the current model with its effort and accounts; Switch → provider →
  model → options, with the "Switching from … → …" banner.
- A long restored or dictated message grows the Hari field up to its cap; the Share composer
  grows up to its cap and then scrolls.
- With the computer off, a sent message appears in the queue and goes when it reconnects, once.
- No black Android alert for the three cases; a glass notice instead.
- A hung desktop page is reloaded after a phone request goes unanswered, and the log says which
  method hung.
- Sheets visibly slide up and follow a drag; down closes. The schedule form opens part way and
  drags (or, with the keyboard, goes) to near the top.
- The More menu dims the screen and blurs the wallpaper behind it.
- A schedule's Model loads for a project outside the workspace list, and says so if it is gone.
- Under the effort slider, the provider's models open in place; picking one closes the list.
- After a font size or display size change, attaching still opens the picker.
- With the keyboard up, the session composer folds its context row, keeps the field at about
  16% of the screen, and shows attachments as a stack; tapping it lowers the keyboard.

## States

Offline / reconnecting, queued, sending, failed (restored draft), empty (no schedules, no cached
models), long text, many attachments, glass off / no wallpaper (solid sheet), iOS (BlurView).

## Out of scope

- Queuing new-session starts offline (needs a session ID minted by the computer).
- Reading Xiaomi's Autostart state (no public API).
- Changing the desktop schedule runner.

## Issues and fixes

- **L-505 changed from the plan.** A failed queued send is not turned back into a draft. It
  stays in the queue with its reason and Retry / Remove, and holds back the ones after it, so
  order is kept and nothing is sent twice unless the user chooses Retry.
- **L-507 phone message.** Three cases instead of one: the window answered the ping (still
  busy, try again); it didn't and was reloaded; it didn't and the reload limit was reached
  (restart MonoCode).
- **L-503 cap.** 30% of the window (not 28%), at least the old 160 dp.
- **Tests.** `ChoiceMenu` now loads `SheetGlass` (expo-blur, the wallpaper), which crashed three
  test files at import ("reading 'EventEmitter'"); they mock `@/ui/SheetGlass` now. Composer's
  test mocks `useWindowDimensions` and `expo-haptics`; ProjectScreen's mocks `OutboxStrip`.
- **Pre-existing, fixed in passing.** `ProjectScreen.test.tsx` failed 4 tests at `bdf66df9`:
  `PinnedStrip` (2026-12-02) needs `useFocusEffect` and `radii`, which its mocks lack. It mocks
  `PinnedStrip` now (pins have `sessionPins.test.ts`).
- **Pre-existing, not fixed.** `../tests/mobile/watchFrames.test.ts` fails to load under Hari's
  vitest at `bdf66df9` too. `tests/Composer.test.tsx:77` has a `react/display-name` lint error
  (the TextInput mock's `forwardRef`).
- **L-507 root cause not confirmed.** Ruled out: a WebView2 crash or unresponsive report (none
  logged for the incident), routing to a closed window (closed windows' catalogs are pruned), a
  serial queue (each request runs on its own). Left: a workspace call that never settles, or a
  page that stopped running script. The new `mobile-bridge.log` line (with the ping result)
  tells them apart next time.
- **L-510 attach root cause.** Expo's `AppContextActivityResultRegistry` unregisters each
  launcher on the activity's ON_DESTROY and re-registers only when the host resumes after
  `onHostDestroy`; a destroyed and recreated MainActivity in a living process (Hari's
  foreground services) is left with none (expo/expo#50386, fix PR #49634 unreleased). The config
  plugin adds `fontScale|fontWeightAdjustment|density|locale|layoutDirection` to MainActivity's
  `configChanges`; `pickProblem` explains the rest. Revisit when expo-modules-core ships #49634.
- **L-510 spinner root cause.** `useModelPicker` resolved the project from `projects` only
  (the filtered workspace list), so a schedule for a hidden project never asked for models.
- **L-511 design.** The fold follows react-native-keyboard-controller's progress (Android: one
  timed glide on start, as the screen's lift; iOS: each frame). Height and offsets come from
  JS-known amounts (context row, strip, field over its typing cap), so the morph and the fold
  compose in one animated height.
- **L-512 root cause.** A second Send tap before the composer redrew read the cleared words
  (a ref) with the old files (state) and sent the photos alone under a new command ID, which
  the desktop queued mid-turn. Fixed with a send lock held until the redraw.

## Learnings

- On Xiaomi / HyperOS an exact alarm alone does not start a closed app: Autostart and "No
  restrictions" battery decide it. Autostart can be opened but not read.
- An uncontrolled React Native `TextInput` on Android reports no content size for text it is
  rebuilt with; measure the text with a hidden `Text` instead.
- Any Hari module that renders a `ChoiceMenu` sheet now pulls in native modules through
  `SheetGlass`; its tests need that mocked.

## Done

2026-12-11: all ten IDs built. Hari tsc ✅, lint ✅ on changed files, vitest 477 ✅. Desktop tsc
✅, vitest mobile + windowArgs 129 ✅. cargo test 1,077 ✅ (2 known macOS-only `fs.rs` failures),
rustfmt ✅. Uncommitted. Needs a Hari native build (Kotlin and manifest changed). Phone and
desktop checks are listed in the changelog entries.

2026-12-11 10:37: phone-test follow-ups L-508 – L-511 built. Hari tsc ✅, lint ✅ on changed files
(known `Composer.test.tsx` display-name error), vitest 487 ✅. Uncommitted. The L-510 manifest
change needs a native build; the rest reloads over Metro.

2026-12-11 13:35: L-512 built (duplicate photos from a second Send tap). Hari tsc ✅, lint ✅ on
changed files, vitest 489 ✅. Uncommitted; reloads over Metro.
