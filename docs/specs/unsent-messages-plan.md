# Review — Messages that were never sent (L-584, L-585)

- Tier: Medium · Written 2026-12-29 · Base `3aa83c85`

## In plain words

Prompts to Interactive Claude sometimes failed to send and nobody noticed until a day later: the chat was announced as "finished", and it then refused the next message too. Now the known causes are fixed. If a send still fails, the message says **Not sent** with a Resend button, and an alert stays on the computer (and shows on the phone) until it is dealt with. Alerts at the top right no longer cover minimise, maximise and close.

## What went wrong (from the saved chats since 24 Dec: about 590 sends, 15 first failures, 16 refused after one)

| Message shown | Cause | Fix |
|---|---|---|
| "Claude's prompt never showed the message" | The draft was taller than the hidden terminal (40 rows), so the top edge of Claude's input box scrolled away and Hari could not find the box | 100 rows; the box is also recognised by its bottom part (`draftTail`) |
| "accepted different input" | A pasted line that is only an image path makes Claude read that file in the background, so later lines landed first and Claude got the text out of order | The path is split across two pastes, so it stays text; invisible characters no longer count as a difference |
| "Prompt delivery is unconfirmed" on every later send | The chat stayed locked after one failure | It unlocks once Claude's input box is empty again |

## Rules that must hold

- `PromptNotSentError` means the message certainly never arrived. Only then does Hari mark it. "Accepted different input" and unclear results show an error instead, because the message may have arrived.
- Nothing is sent again without a click. Resend replaces the failed turn; it is offered only for the latest turn, while nothing runs, and only if the agent produced nothing for it.
- Resend sends exactly what was sent (skills, notes, handoff), never the cards now in the composer.
- A Mono's queued message keeps its own Retry; Resend is not offered beside it.
- The mark is saved with the chat. Dismissing the alert keeps the mark and the button.
- The alert is hidden while its chat is the one in focus.
- A failed turn is announced as Failed, never as Finished.

## Not in this version

Resend from the phone or for a remote computer's chat. The phone shows the Failed notification only.

## Try by hand

1. Send a long prompt (80+ lines) and one with a pasted image path in Interactive Claude.
2. Top-right alerts: reminder, provider update and approval sit below the window buttons.
3. If a send fails: Not sent, Resend left of Copy, the alert from another project, and Failed on the phone.
