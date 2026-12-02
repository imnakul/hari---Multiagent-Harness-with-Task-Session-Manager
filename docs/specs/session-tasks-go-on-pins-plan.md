# In progress — Session Tasks, Go on, live progress, bookmarked blocks and pins (L-437 to L-442)

- Branch: `nakul/windows-support-upstream-0.16.0`, base `7d5c52ca` (0.16.0-local81) plus the uncommitted L-435/L-436 fixes.
- Tier: Large (new feature area, provider protocol change, agent access scope). Ships as one build.
- Desktop checks are manual (see Checklist); the implementing agent must not drive the Tauri window.

## Idea

Long chats lose track of the work: what is done, what needs testing, what Claude asked. Scrolling
back through prompts and replies to find out costs time. A per-chat task list that Claude and the user
both edit, shown in the Session overview, turns a chat into a list you can follow at a glance. The same
panel keeps bookmarked tables, lists, code and images, and pins a few at the top of the chat.

User stories:
- As the user, I turn on Tasks for a chat. Claude breaks a 45-page PRD into tasks and subtasks, then moves
  each through To do → Progress → Review / Blocked / Completed as it works. I see the state in the panel.
- As the user, I type a prompt (with images) and click **Send as task** instead of Send, so it becomes a
  task (or a subtask) instead of a message.
- As the user, I turn on **Go on**. Claude works through the To do tasks one turn per task, without
  stopping for questions (those tasks go to Review). When I come back, the list tells me what needs me.
- As the user, I bookmark a table from a reply with one click, pin it, and keep it at the top of the chat.

## Decisions already made (do not reopen)

| Topic | Decision |
|---|---|
| Ask aside in the panel | Dropped; Sidechat covers it. |
| Continue/handoff button | Dropped; done by hand. |
| Specs | Stay files in `docs/specs/`. Claude puts the spec path at the top of each related task's description. Clicking it opens the file in split mode, as files open today. |
| Agent notes on tasks | Not in this build. No one-line summaries from Claude. A **Jump to reply** icon per task does the job. |
| Statuses | No new status. Existing five: To do, Progress, Blocked, Review, Completed. **Review = needs the user** (testing, a yes/no, an answer). |
| Go on shape | One task per turn, driven by MonoCode. Not one endless turn (context growth, no checkpoints, a stuck item blocks all, Stop loses everything, every task would link to the same reply). |
| Go on cap | 5 tasks per run by default, editable. |
| Instructions | Sent once, not every turn (see L-437). |
| Approvals | Stay in chat, notifications and Hari; a task only shows "waiting" via Jump to reply. |
| Hari | Out of this build (tasks already sync; panel, pins and Go on are desktop only for now). |

## Research (what exists)

| Need | Already there | Gap |
|---|---|---|
| Task storage | `src-tauri/src/tasks.rs`: statuses, subtasks (L-373), `project_cwd`, `source_session_id`, `source_block_id`, `completed_at`; images in the description via `note-assets` (`TaskEditor.tsx` → `useMarkdownImages`) | None in the database. |
| Agent access | `agentApp.ts` `tasks.list/read/write/delete`; app access enforced per chat (`operatorEnabledInThread`, `App.tsx` ~14736); scoped modes: Whiteboard (L-394), Activity Ask | A **tasks-only** scope for a non-Operator chat. |
| Instructions once | Operator context is pushed only on the turn with the command (`App.tsx` ~11000); later turns don't repeat it | Same for Tasks; resend after compaction or a new native session. |
| Live checklist | `taskList.ts` + `claude.ts` emit `tasks.updated` for TodoWrite and TaskCreate/TaskUpdate (Structured) → `TaskListPreview` in `AgentTranscript.tsx` | `claudeInteractiveProtocol.ts` never emits `tasks.updated`. |
| Queue | `messageQueue.ts` (L-01, L-05) sends queued messages after a turn | Go on uses the same turn-end hook; queued messages go first. |
| Split editor | `ZenSplit.tsx` (slides in, drag edge, saved size per `name`), `TaskPeekPane.tsx`, `TaskEditor.tsx` | Reuse in the panel. |
| Session overview | `SessionPanel.tsx`, `sessionPanel.ts`: width (drag left edge, L-191) and tab saved; bookmarks JSON per chat in `session_panel` | Tabs Tasks and Notes; per-tab scroll position; bookmark kinds and `pinned`. |
| Block toolbars | Tables/code have a hover toolbar with Copy in `AgentMarkdown.tsx` | Bookmark button there and on images and lists. |

## Plan

### L-437 Tasks mode for a chat (switch, scope, instructions)

- **Switch:** a **Tasks** item in the composer's + menu and `/tasks`. On → a system block
  `tasksAccess: true` (same pattern as `operatorAccess`); off from the same item → `tasksAccess: false`.
  New helper `tasksEnabledInThread(blocks)` in `operatorCommand.ts`. Operator chats have it implicitly.
- **Scope (enforced in `agentApp.ts`, not by instructions):** a Tasks-mode chat without Operator may call
  only `tasks.list`, `tasks.read`, `tasks.write`, `tasks.delete`.
  - `tasks.write` creating a task: `projectCwd` defaults to the chat's project, `sourceSessionId` to the chat.
  - It may update any task of its project. It may delete only tasks linked to this chat.
  - `App.tsx`'s access gate accepts `tasksAccess` for `tasks.*` only.
- **Instructions** (`tasksModeContext(cli)` in new `src/features/tasks/model/sessionTasks.ts`), pushed on
  the first turn after the switch turns on, and again on the first turn after a compaction or a new native
  session (resume, account switch). Content, in short:
  - You have a task list in MonoCode that you and the user both edit (`app tasks.*`; run `--help`).
  - Put your plan there: tasks, and subtasks under a task for related steps. New items start in To do.
  - Move a task to Progress when you start it.
  - Move it to Review when it needs the user: something to test, a yes/no, or an answer. Then go on.
  - Move it to Blocked when you can't continue. Move it to Completed only when it doesn't need the user.
  - When you write a spec and create tasks from it, put the spec file path on the first line of each
    task's description.
  - Don't use the list for one-step requests.
- **Reply link:** when a Tasks-mode chat writes a task, the host stores `taskId → the turn's user block id`
  in that chat's `session_panel` JSON (`taskTurns`). No database schema change. Jump to reply goes to the
  last assistant text of that turn.

### L-438 Session overview: Tasks and Notes tabs, split editor, hover actions, saved place

- Tabs: Summary · Timeline · Bookmarks · **Tasks** · **Notes** · Files (`SessionPanelTab` gains `tasks`, `notes`).
- **Tasks tab:** search, **Add**, then **This chat** (`sourceSessionId` = chat), a divider, then
  **Project** (same `projectCwd`, not this chat's).
  - No filters; subtasks indented under their task.
  - The status icon on each row opens a small menu to change status.
- **Notes tab:** the same layout: This chat (`source_session_id`), a divider, Project (`source_cwd`).
- **Hover row actions:** on hover, the row's right end slides in from the right (transform and opacity)
  with **Jump to reply** (only when a link exists), **Edit** and **Delete**; the row's text fades out under
  them (mask). The same on subtasks. Keyboard focus shows them too.
- **Split:** clicking a row or Add opens the editor in the panel's bottom half with `ZenSplit` (new names
  `session-tasks`, `session-notes`; drag edge; size saved). It reuses `TaskPeekPane`/`TaskEditor` and the
  Notes editor; images paste and drop as today.
- **Spec link:** a task whose description starts with a spec path shows it as a link in the editor's header.
  Clicking opens the file in split mode, like other file links.
- **Saved place:** width (already saved) and tab (already saved); scroll position per tab and the open
  editor item are kept per chat for the app session. Closing and reopening the panel returns to the same
  tab and place.

### L-439 Send as task

- When Tasks mode is on, the composer shows a **Send as task** button beside Send.
- Clicking it opens a small menu: **New task**, then **Subtask of…** with this chat's open tasks.
- The first line becomes the title; the rest plus attached images become the description (images saved
  through `saveNoteImagesFromFiles`). The task is linked to the chat and its project, in To do.
- The composer clears. Nothing is sent to Claude.

### L-440 Go on

- A **Go on** toggle in the composer row, shown only in Tasks mode. A small menu sets the cap (default 5).
- **Driver** (new `goOn.ts` pure model + `App.tsx` turn-end hook): after a turn ends with no error, no
  queued message, no pending approval and Go on on, MonoCode picks the next To do task of this chat (list
  order: task, then its subtasks) that it hasn't sent in this run. It sends:
  `Go on (task 2 of 5): <title>\n\n<description>` with the description's images as attachments and the task
  id, asking Claude to work on it and move its status.
- Queued messages always go first; Go on resumes after them.
- **Stops** when no To do tasks are left, the cap is reached, Stop is pressed, a turn errors or hits a usage
  limit, or Go on is turned off.
- A task Claude left in To do is not sent twice in one run.
- When a run ends, MonoCode adds a local system line, worked out from statuses (no tokens):
  "Go on finished: 3 completed, 1 in Review, 1 blocked".

### L-441 Live progress for Interactive Claude

- `claudeInteractiveProtocol.ts` / `claudeInteractive.ts` emit `tasks.updated` from the native log, using
  the existing `taskListFromTodos` / `applyClaudeTaskTool`, as `claude.ts` does for Structured.
- The chat then shows `TaskListPreview` live.

### L-442 Bookmarked blocks and pins

- A **Bookmark** button beside Copy on tables, lists, code blocks and images in replies.
- `SessionBookmark` gains `kind` (`quote` | `reply` | `table` | `list` | `code` | `image`), `content`
  (markdown, or the image path) and `pinned`. Old bookmarks parse as `quote`/`reply`; JSON version stays
  compatible.
- The Bookmarks tab renders each kind (a real table, code with Copy, the image) and has a pin toggle.
- **Pinned strip** at the top of the chat shows one pinned item at a time; dots show how many there are.
  - The mouse wheel over the strip steps through pins.
  - Click, or hover for about 300 ms, expands the item smoothly below as an overlay over the chat:
    clip-path and opacity, so the chat is not laid out again.
  - A hover-opened item closes on mouse leave. A click-opened item closes on an outside click, the
    collapse button or Esc.
  - Copy is always in the strip.

## Out of scope

Hari UI for these; Continue/handoff; Ask aside; agent notes on tasks; approvals from tasks; one endless
turn; pins seen from other chats; changing the five statuses.

## Risks

- **Interactive JSONL shapes:** TaskCreate's id comes from its result text. Test with recorded lines.
- **Go on racing the queue and approvals:** one driver, run only from the turn-end event; covered by unit
  tests on `goOn.ts`.
- **Scope leaks:** the access gate must reject every non-`tasks.*` action for a Tasks-only chat (tests).
- **Long chats:** the pinned strip and hover actions animate transform, opacity and clip only.
- **Upstream merges:** keep changes in new files where possible; `App.tsx` hooks are small and commented
  with the L-ids.

## Todos

- [x] L-441 interactive `tasks.updated` + tests with recorded JSONL
- [x] L-437 `tasksAccess` block, `tasksEnabledInThread`, + menu item and `/tasks`, access gate, agentApp scope, `tasksModeContext` (once; resend after compaction/new native session), `taskTurns` link + tests
- [x] L-438 tabs, This chat / Project lists, status menu, hover actions, ZenSplit editor, spec link, saved place
- [x] L-439 Send as task button and menu + tests
- [x] L-440 `goOn.ts` (next task, stop rules, summary) + driver + toggle and cap + tests
- [x] L-442 bookmark kinds and toolbar buttons, Bookmarks tab rendering and pin, pinned strip + parse tests
- [x] Records: LOCAL-FEATURES rows L-437 to L-442, changelog, this spec's Done section
- [ ] Gates: `npx tsc --noEmit`, full `npx vitest run`, `cargo check` if Rust changed, `npm run check`

## Checklist (manual, desktop)

1. + menu → Tasks: ask Claude (Interactive) to break a short doc into tasks; they appear under This chat, with subtasks.
2. Ask it to do one: it moves to Progress, then Completed or Review. Jump to reply scrolls to and highlights the reply.
3. Hover a task: Jump, Edit and Delete slide in from the right. Click a task: the editor opens in the bottom half; drag the edge; reopen the panel and the size, tab and scroll are kept.
4. Send as task with an image → a To do task with the image; Subtask of… adds under the chosen task.
5. Go on with 3 To do tasks, one needing an answer: it works through all 3, the question one ends in Review, then it stops with the summary line. A queued message goes before the next task.
6. Interactive Claude multi-step job: the live checklist shows and updates in the chat.
7. Bookmark a table, a code block and an image; pin two. Wheel over the strip switches; hover and click expand smoothly; outside click and Esc fold.
8. A Tasks-only chat asking for `sessions.list` is refused.

## Issues and fixes

- Interactive Claude chats cannot turn Tasks mode on (its session has no app access path).
- New files sit in the existing flat folders (`sessions/ui`, `tasks`), not new sub-folders.
- A subtask is title-only, so Send as task refuses extra text or images for a subtask.
- Send as task shows no success status: the composer clearing is the feedback.
- Task images reuse the `note-assets/<taskId>` store.
- `localTurnSubmission.test.ts` extracts App's source; it needed `tasksMode = false` added to its bindings.
- Not tested: composer item and `/tasks` gating (inline JSX, needs a render test).

## Learnings

- Tests that extract App.tsx source break when a new closure variable is used in the extracted section; add it to their bindings.

## Done

Built 2026-12-02. All gates in the Todos list ran (see the final report); the desktop Checklist above is for the user to run.
