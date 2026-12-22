# Review — Live Claude text, idle shutdown, stop and model-switch notices, phone titles (L-554 to L-558)

- Tier: medium · Written 2026-12-23 01:57 IST with the build · Base: 0444e78c

## In plain words
In Interactive Claude chats the reply used to appear all at once, seconds after the terminal had shown it.
Now it appears line by line and each tool row shows as the tool starts. Claude's idle shutdown works again on
new CLI versions. Pressing Esc in the terminal ends the turn in the chat, and the chat says when Claude changed
model by itself. On the phone, an open chat's header shows the same name as Recents.

## Cause
- Claude saves a reply block to its session file only when the whole block is done; the chat read only that file.
- Idle shutdown allowed only versions 2.1.301 and 2.1.302 (`covers_background`).
- An interrupted turn fires no Stop hook, so the chat waited for one.
- The phone header used `session.title` and ignored `session.label`, which the lists show.

## Behaviour and rules
1. `MessageDisplay` (2.1.152+) and `PreToolUse` hooks show text and tools first. The saved file stays the
   authority: a saved block takes over the live one it matches; nothing is lost or doubled.
2. Hook message ids do not match the file's, so text is matched by content without whitespace, then by its
   first 24 characters when a hook was lost.
3. Saved text or thinking with no live copy goes above whatever is still live. A hook that arrives after its text was saved is ignored.
4. Live text that a normally finished turn never saved is removed. After an interrupt or failure it stays.
5. Subagent text and tools never show in the main chat. Question forms get no extra tool row.
6. Rows of a reply Claude starts by itself wait until the turn before it has ended.
7. `Interrupt` (2.1.335+) ends the open turn once its last records are in. New work after it means the notice
   was late and the turn goes on; Claude's own "[Request interrupted by user" note settles it either way.
8. `PostModelSwitch` (2.1.251+) shows a line only for `source: "auto"`.
9. Idle shutdown applies from 2.1.301 on. The vetoes stay: running shells, subagents, MCP tools, child processes.

## Not covered
- Thinking has no hook, so it still appears when saved.
- A fallback model used for one turn only fires no model-switch hook.
- Chats already open keep the old hooks until Claude restarts in them.

## Verified
- Hook order and timing on the real CLI 2.1.356: text 0.1–0.2 s apart, while the file came only after Stop.
  Esc gave `Interrupt` within 0.08 s and no Stop. Versions 2.1.303 to 2.1.355 were not run.
- Unit tests: `claudeInteractiveLive.test.ts`, `claudeInteractive.test.ts`, Rust `claude_interactive` tests,
  phone `ProjectScreen.test.tsx` and `liveCards.test.ts`.

## Manual checks (left to the user)
1. New Interactive Claude chat, long answer: text grows line by line, no repeated paragraph at the end.
2. A reply with several tools: rows appear at once and stay in order.
3. Esc in the terminal mid-reply: the chat stops, keeps the partial text and says "Stopped in the terminal".
4. An idle chat without MCP tools shuts down after the idle time.
5. Phone: rename a chat, open it from Recents; the header shows the new name.
