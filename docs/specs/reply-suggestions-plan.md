# Review — Suggested replies after an agent reply (L-544)

Created 2026-12-16 IST. Built on `feature/reply-suggestions`; desktop check pending.

## Goal

When an agent reply finishes, the empty composer offers what the owner might send next,
so it is ready while they read: answers to the questions the reply asked, a go-ahead, a
cross-question. Picking fills the composer; nothing is sent until Enter.

## Locked decisions (discussed 2026-12-16)

- Two sources in one card. **From the reply** (no AI, instant): numbered questions with
  lettered options as pills, "Go with your picks", a quoted reply ("Reply with 'ship it'"),
  "Yes, go ahead" / "Not yet" for a closing want-me-to question, and offered next steps.
  **AI**: one helper call writes 3–4 messages; duplicates of reply chips are dropped.
- The helper sees only the last user message and the reply (its start and its last
  3,500 characters). No running thread.
- Picking adds to the composer. Several picks add up: option picks share one line in
  question order ("1A 2B"), messages go on new lines. A second option on the same question
  replaces the first; clicking the chosen pill again takes it back. Ctrl+Z takes back the
  last pick. A picked message row dissolves (opacity, blur, scale; 200 ms) and leaves.
- Settings → Chat → Improve prompt: **Suggested replies** (on by default) and its model
  (Same as Improve prompt, or a chosen model).
- Reuse the L-528 Suggestions card: same glass card, gliding hover, Tab chip and keys.

## Behaviour

- Shown while the box is empty, or holds only what was picked from the card. Typing hides
  it; clearing the box brings it back; sending (the next turn starting) discards it.
- Hidden while the agent's own question or form card is open, while a picker, menu or
  rewrite is active, and in remote chats. Esc hides it for that reply.
- The AI call runs only when a reply finishes while that chat's composer is on screen;
  an old chat opened later shows the reply chips only. A newer reply cancels a running
  call. Results are kept per chat, so switching tabs keeps them.
- When a reply starts, the helper's process is warmed if it reuses one (Antigravity,
  L-542; OpenCode). Claude's warm-up would start a different process, so it is skipped.
- The prompt puts the fixed instructions first and the turn last (prompt caching), asks
  for lines under 120 characters, treats the turn as data and forbids tools. Effort low.
- Failures are quiet: no chips from the AI, a `[reply-suggestions]` warning in the log.

## Files

- `src/features/prompt-improve/model/replySuggestions.ts` — reply chips, turn, prompt,
  parsing, picks.
- `src/integrations/harness/core/replySuggestHelper.ts` — targets, warm-up, the call.
- `src/features/prompt-improve/ui/useReplySuggestions.ts` — per-composer state.
- `src/features/prompt-improve/ui/ReplySuggestionList.tsx` — the card.
- `src/features/prompt-improve/ui/SuggestionsCard.tsx` — card shell shared with
  `AutocompleteList.tsx`.
- `Composer.tsx`, `promptImproveStore.ts`, `SettingsView.tsx`, `settings.ts`.

## Checks

- Automated: model, helper and hook tests (`replySuggestions.test.ts`,
  `replySuggestHelper.test.ts`, `useReplySuggestions.test.ts`), settings parse test.
- Desktop (owner): a reply with lettered questions shows pills at once and AI rows a few
  seconds later; picking two pills and a message gives "1A 2B" then the message; the
  picked row dissolves; typing hides the card and clearing brings it back; Ctrl+Z; Esc;
  the agent's own question card hides it; Settings toggle and model choice; the timing
  with Antigravity or OpenCode (Hy4 flash) against Claude.

## Not in this version

- The phone (Hari).
- Faster Claude helpers and Command Code pre-launch (`docs/PARKED.md`).
