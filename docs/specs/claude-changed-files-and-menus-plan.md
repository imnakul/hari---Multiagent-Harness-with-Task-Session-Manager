# Interactive Claude: changed files after a turn, and Claude's own menus — spec
- Tier: standard · Snapshot: 61cec47f, 2026-12-24 · Features: L-562, L-563

## In plain words
The card listing the files a turn changed often never appeared. It now shows also when Claude
committed the work itself, and when the chat's folder holds several repositories. Coming back
to an old conversation, Claude asks in its terminal how to resume; that question now shows in
the chat and on the phone, and clicking an option answers it in the terminal.

## Current behavior (root causes)
- Committed files left the card by design, so a turn that ended in a commit had no card.
- A folder that is not a repository itself was never recorded, even with repositories inside.
- Interactive Claude names the file only when Write or Edit starts; the capture at completion
  looked for it there and found nothing.
- Claude shows the resume question on its screen only. No hook reports it.

## Decisions
- Files committed during the turn stay, marked "Committed" (1A). Undo is hidden once a file is
  committed; Commit is hidden when all are.
- Only commits made here count (reflog entries `commit`, `cherry-pick`, `revert`). Files from a
  pull, merge or branch switch are not the turn's work.
- A folder of repositories: up to 16 repositories, two levels deep, recorded at the same time.
  Sending waits at most 3 s for each; a slower one is left out of that turn and finishes in the
  background, which makes it ready for the next.
- Recordings reuse one private Git index per workspace instead of reading every file again.
- Menus: options are read from the screen, never assumed. Keys go one at a time, each checked on
  screen, and Enter only on the chosen option. Skipping presses nothing and leaves the terminal
  message as before. Time spent on the question does not count as Claude not responding.

## Known limits
- Two chats running in the same folder at once: files changed only by shell commands stay off
  the card, because they cannot be attributed.
- A repository or worktree created during a turn is recorded from the next turn.
- The resume question could not be made to appear in tests against the real CLI; the reader was
  tested on screens drawn from its known wording.

## Manual checks
1. Ask Interactive Claude to edit a file: the card appears after the turn.
2. Ask it to edit and commit: the card stays, "Committed" on the file, no Undo or Commit.
3. The same in a folder holding several repositories: one card, paths start with the repository.
4. Return to a long chat after some hours and send a message: the question shows in the chat
   and on the phone; choosing an option continues the message.
