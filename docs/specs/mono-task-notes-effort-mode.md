# Monos: notes for tasks, a chosen effort, and Interactive chats — spec (L-567 to L-569)

- Tier: Medium · Snapshot: 2f1bf994, 2026-12-26

## In plain words
A Mono can hand a task the saved notes it needs, and the task's card shows them. It must also choose how hard
each task thinks (effort) instead of copying its own. A Mono's own chat can run in the real Claude app
(Interactive) or in the background (Structured), chosen in its settings.

## Plan
- **Notes (L-567).** `sessions.start` takes `notes`: `{find}` for one current entry of MEMORY.md, `{topic, find}` for one in
  a topic, `{topic}` for a whole topic. Hari reads the files itself; a missing, outdated, repeated-match or oversized
  choice (12 notes, 6,000 characters) stops the launch. The text goes in a `<shared_notes>` block at the top of the first message
  (after it for a slash command), so every provider and account works. Titles, branch names and reports leave it out.
  The card reads "3 notes shared" and opens them.
- **Effort (L-568).** A Mono or habit that starts a task without `effort` gets an error naming the choices. Models with no
  effort setting are exempt. Normal chats and `session_manager` are unchanged.
- **Mode (L-569).** "Claude mode" in Mono settings, Claude only, held while it works. The chat's model picker gets the same
  switch and "Open native terminal". The choice is never saved as the default for new chats. Habits stay Structured.

## Files
`sharedNotes.ts` (new), `monoMemory.ts` (`noteToShare`), `agentApp.ts`, `App.tsx`, `monoSpawnedSessions.ts`, `LaunchedSessionCard.tsx`,
`monoFiles.ts` (rules, version 19), `control_cli.rs` (help), `MonoModelPicker.tsx` (new), `MonoSettingsDialog.tsx`, `models.ts`.

## Risks
- Retrying a launch with the same request id after a note changed is refused, because the text differs. Rare; use a new id.
- Interactive queues messages sent mid-reply instead of steering. The setting says so.
- The phone does not show the notes on the card.

## Manual checks
1. Ask a Mono to start a coding task: its card says "N notes shared", opens the notes, and the task ran on high effort.
2. The task's title comes from the task, not the notes.
3. Mono settings → Claude mode → Interactive: send a message, get a reply, then open the terminal from the model picker.
4. Send a second message while it works: it waits, then runs.
5. Switch back to Structured and continue the same conversation.
6. Open a new normal chat: its mode did not change.
