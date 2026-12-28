# Replies you can click, visuals the agent chooses, and their cost — spec (L-572 to L-577)

- Tier: Medium · Snapshot: 54e48281, 2026-12-26

## In plain words
When a reply asks "1. … A or B?", you click the answer and it lands in the message box as "1A 2B"; you still press send.
"Recommended", *Research*, *Common practice*, *My take* and "One decision for you" stand out in colour, and checklists can be
ticked. None of this costs tokens: the app styles what the agent already writes. Separately, new chats let the agent add a small
card, table or chart when it reads quicker than text (Visuals: Auto). Settings shows what those visuals added over time.
All of it works on the phone too. Interactive Claude chats no longer lock when a background task ends at the same moment as a reply.

## Plan
- **Lock fix (L-572).** Claude sends itself a note when a background task ends. If the reply ended just before, the app took the
  note for a different message and locked the chat. The note is now recognised whether or not the task is still listed, and a
  message waiting behind it keeps waiting. Real "different input" before our message is accepted still stops the chat.
- **Clickable options (L-573).** Only in the latest finished reply, for any list lettered from A, whatever the line above it
  says. Each option has a checkbox. The message box's text is the only record of what is picked, so editing it updates the
  reply. Once answered, the boxes stay, greyed out, ticked for what your next message picked ("1A 2B", "1-A", "Option A", or
  "A" for a single question); an unclear answer ticks nothing. The same choices left the Suggestions card.
- **Styling (L-574).** Fixed words only, matched at the start of a line or as a short heading. Ticks are saved on that device.
- **Visuals (L-575).** Auto, On or Off per chat, next to the message box in a new chat and in the + menu. New chats start on
  Auto; Settings › Chat changes that. The guide is sent once per native session, then one line when the mode changes.
- **Cost (L-576).** Settings › Chat › Visuals cost: 7, 30, 90 days or all. Counted per day from the visuals written, the guide,
  and re-reading both. Estimates at API prices; text a visual replaced is not subtracted.
- **Phone (L-577).** Same options, labels and ticks, and `openui` blocks drawn with the phone's own components.

## Files
See the L-572 to L-577 rows in [LOCAL-FEATURES.md](../LOCAL-FEATURES.md).
`replyChoices.ts` has an identical copy in `mobile/src/features/sessions/shared/`; a test compares them.

## Risks
- Options written in an unusual shape (each under its own heading, or a paragraph between them) stay plain text; nothing is
  lost, they just can't be clicked. Of two lists with no number, only one can be clicked: the one whose line asks.
- The cost is an estimate from text length. Chats on a provider that reports no cost show no share.
- Ticks made on the phone and the computer are separate.

## Manual checks
1. Ask an agent for two questions with A/B options: click one in each. The box reads "1A 2B"; click again to undo; delete the
   text and the ticks go away. Send it: both stay ticked, greyed out. A list under "Your options:" works the same.
2. The Suggestions card no longer lists those options.
3. "Recommended", the three labels and "One decision for you" are coloured and readable in light, dark and over a wallpaper.
4. New chat: "Visuals Auto / On / Off" shows by the message box, also in a narrow pane. It is gone after the first message;
   the + menu still changes it.
5. On Auto, ask for a comparison (expect one small visual) and a one-line question (expect none).
6. Settings › Chat: change what new chats start with; after a few replies "Visuals cost" shows figures.
7. Interactive Claude: start a background command that ends as a reply finishes. The chat stays open.
8. Phone: repeat 1, 3 and 5 in a paired chat.
