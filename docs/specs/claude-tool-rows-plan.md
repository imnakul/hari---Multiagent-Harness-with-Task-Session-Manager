# Review — Tool times, subagents at work, real context size (L-559 to L-561)

Medium. Interactive Claude only. Created 2026-12-23.

## In plain words
Tool rows show how long a call has been running, then how long it took. Edits show the change as it landed, with the file's line numbers. A subagent's row says what it is doing now. The context meter knows whether the chat has 200k or 1M.

## Behaviour
- **Times:** the timer shows from 2 s; the final time from 1 s, from the hook's `duration_ms`. Waiting for approval does not count. Work handed to the background gets no time, because that number only measures starting it.
- **Applied edit:** from `structuredPatch` in the hook, and the same object in the saved row. Removed lines carry old numbers, the rest new ones. 40 lines at most; the counts stay exact.
- **Subagents:** a subagent's hooks carry `agent_id`, not the call that started it. Rust reads `toolUseId` from `subagents/agent-<id>.meta.json` and adds it as `parent_tool_use_id`. Steps bypass the open turn, because a subagent can outlive it (`outlivesTurn`).
- **Running** is never saved: after a restart nothing is running.
- **Context size:** `context_window.context_window_size` from the main chat's hooks only; forgotten on `PostModelSwitch`.

## Left out
- Diffs for files changed by shell commands: `bashEditDiff` is not reliable on Windows.
- Live command output: possible. Claude writes it to `%TEMP%\\claude\\<hash>\\<session id>\\tasks\\<id>.output` while a command runs and deletes the file at the end; a test chat saw it grow about once a second. Undocumented, and the file name does not say which command it belongs to, so parallel commands cannot be matched for certain.

## Manual checks
1. A command of 10 s or more: timer, then the exact time.
2. An edit: hover the row, compare the line numbers with the file.
3. A background subagent: its row names its current step while the reply has already ended, then shows its step count and time.
4. The context meter on a 1M model.
