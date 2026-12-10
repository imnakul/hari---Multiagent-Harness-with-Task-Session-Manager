# Progress — Scheduled prompts from the phone and desktop (L-494)

- Branch: `nakul/windows-support-upstream-0.16.0` · base commit `3558510c`
- Source: `docs/PLANNED.md` → "Scheduled prompts from the phone and desktop", Phase 1.

## Idea

Set a prompt to run later: in a new chat or an existing one, in a chosen project, with a
chosen provider, model and account. Create, edit and delete schedules from Hari or from the
desktop title bar. At the set time the computer sends it; if the computer is asleep or
hibernated, the phone wakes it (Wake-on-LAN) and asks it to send.

- User story: As Nakul, I want to queue a prompt for 3 a.m. (when my usage limit resets)
  from my phone or PC, so the work starts without me being awake.

## Research

- The phone's requests already run through one path: `mobile_access::handle` routes a method
  to the window that owns the project or session (`pick_owner`) and waits for
  `mobile_reply`. `App.tsx`'s mobile `command` handles `session.start` (new chat, idempotent
  by command ID) and `conversation.send`. A schedule run reuses that path from Rust
  (`dispatch_local`), so no new send logic exists in the frontend.
- Windows publish their catalog only while phone access is on. When no catalog names an
  owner, the run goes to the `main` workspace window (else the first one).
- `reminders.rs` is the scheduler model: sqlite table in the session store, a thread that
  claims due rows once, a changed event.
- Phone side: `HariShareTask` (Headless JS service), `HariPc.wake` (Wake-on-LAN, L-475),
  `readWakeCards` per computer, `shareHeadless.ts` (pairing + `request` with no window).
- Monitor off on wake: `mobile_pc::monitor_off_marked` (L-280/L-288).

## Plan

### Data (one record, stored on the computer, mirrored on the phone)

`id, runAt (ms), projectId, projectName, sessionId? + sessionTitle? (absent = new chat),
harness, model, providerAccountId?, modelSettings?, runtimeMode?, text, createdOn
(desktop|phone), status (waiting|running|sent|failed), error?, resultSessionId?, createdAt,
updatedAt, finishedAt?`

### Computer (`src-tauri/src/scheduled_prompts.rs`)

- Table `scheduled_prompts` (id, run_at, status, body JSON) in the session store.
- Commands: `scheduled_prompt_list`, `scheduled_prompt_save` (only while waiting),
  `scheduled_prompt_delete` (not while running), `scheduled_prompts_ready` (a window's
  request listener is attached).
- Thread every 10 s, after a window is ready: due waiting rows are claimed once
  (`UPDATE … WHERE status='waiting'`). Up to 15 min late it runs; later it is failed
  "The computer was off or asleep at the set time" (unless the phone asks, see below).
- Run = `mobile_access::dispatch_local`: `session.start` (command ID `schedule:<id>`, so a
  repeat never makes a second chat) or `conversation.send` (fails if the session is busy).
  Result → `sent` with the session ID, or `failed` with the reason. No retries.
- Phone methods (off-lock, like bookmarks): `schedules.list`, `schedules.save`,
  `schedules.delete`, `schedules.run {id, woke}`. `woke` turns the monitor off first; `run`
  allows up to 6 h late (the phone woke the computer for it) and waits for the result.
- Events: `monocode:scheduled-prompts-changed`, `monocode:scheduled-prompt-finished`
  (desktop bell entry: "Scheduled prompt sent" / "Scheduled prompt failed: reason").

### Desktop UI

- Title bar: a clock button beside the phone (Share) button, with a count badge of waiting
  schedules. Opens a `Popover` list: time, project, session or "New chat", one line of the
  prompt; + to add, Edit / Delete per row; failed ones show the reason until dismissed.
- Form (`Modal`): project (`SearchableProjectPicker`), New chat or one of the project's
  sessions, `ModelPicker` (harness, model, settings), date and time, prompt.

### Phone (Hari)

- Schedules screen (route `/schedules`, opened from the home menu): list per computer
  in use, + to add, tap to edit, delete. Form: project, New chat or session, model (the
  phone's model choice for the project), date and time, prompt.
- Mirror: last `schedules.list` per computer, kept in storage; shown when offline.
- Outbox: a save or delete made while the computer can't be reached waits on the phone and
  is sent on the next connection (and by the alarm before running).
- Exact alarm per waiting schedule (`AlarmManager.setExactAndAllowWhileIdle`, re-armed after
  reboot from saved alarms). On fire, a foreground Headless JS service `HariScheduleRun`:
  send the outbox, call `schedules.run`; if unreachable, Wake-on-LAN, poll up to 4 min,
  then `schedules.run {woke: true}`. Posts a phone notification with the result.

## Acceptance criteria

1. Desktop: add a schedule 2 min ahead for a new chat → at the time a new chat starts with
   the prompt, model and account chosen; the row shows Sent; the bell has an entry.
2. Existing session target: the prompt is sent in that session; if it is busy at that
   moment, the schedule is Failed "The session was busy".
3. Edit and delete work until it runs; a running schedule can't be edited or deleted.
4. A schedule made on the phone appears in the desktop list, and vice versa.
5. Phone with the computer hibernated: at the time the phone wakes it, the monitor stays
   off, the prompt is sent once, the phone shows a notification with the result.
6. Both sides trying to run the same schedule send it once.
7. Computer off for longer than the grace window and no phone run → Failed with the reason.

## States

Empty list, list, loading (phone), offline (phone, from mirror + outbox, marked "Waiting to
reach the computer"), saving, error (save/delete failed), past-time validation, running,
sent, failed with reason.

## Out of scope (Later in PLANNED.md)

Windows wake timer (computer wakes itself), "when the limit resets" trigger, check-ins,
retries, repeat schedules.

## Todos

- [x] Rust module, phone methods, `dispatch_local`, tests
- [x] Desktop model, hook, title-bar button, list, form, bell entry
- [x] Phone screen, mirror, outbox, alarms, headless run, boot re-arm
- [x] Gates, changelog, LOCAL-FEATURES row, manual checklist
- [ ] Kotlin build (Gradle) and the manual desktop/phone checks

## Issues and fixes

- `cargo fmt` on the crate reformatted unrelated files; reverted. Check only the touched files with `rustfmt --edition 2021 --check`.
- Editing a schedule keeps its model unless a model is picked in the form (the phone's new-chat pick is shared with the composer's, so a leftover pick must not silently replace it).
- The phone carries the schedule in `schedules.run` only while its save is still queued; a schedule the computer had and lost was deleted there, so the phone forgets it instead of re-creating it.
- Adding the title-bar button widened the Mono panel's reserved control room to 15rem (MonoSidebar test, L-201).
- Hari has no test runner, so the phone model (`scheduleModel.ts`) is covered by typecheck only.

## Learnings

## Done
