# Decisions

Real tradeoffs we discussed and settled, newest first. Obvious choices are not recorded here.
Each entry names what was chosen, why, and what was rejected. Link an entry from the
changelog (`Decision:` line) when a change follows from it.

## 2026-12-27 — Resources sync through Convex; git becomes an optional backup

Built as L-578, and the list on the phone as L-579. Replaces the sync half of "Resources live in plain files and sync with git"
(2026-12-15, L-529, L-531); the plain files stay.

- Chose: Convex is the main sync between the computer and the phone, encrypted on the device with
  the recovery code. Learn's connection became one shared connection in Settings → Connections that
  features plug into, each with its own switch; there is no second sync. The files on the computer stay the main copy. GitHub
  stays as a backup that can be switched on.
- Why: the phone needs Resources while the computer is off, and Learn already set Convex up. Git
  still gives version history, which Convex would not.
- Rejected: Convex only (no history), git only (the phone would need the computer on), and a sync
  of its own for Resources (two set-ups and two codes to keep).
- Trade-off: Convex's Free plan has 1 GB of file storage and 1 GB of file bandwidth a month
  ([limits](https://docs.convex.dev/production/state/limits)), so files over 25 MB stayed on the
  computer at first. Changed the same day (L-579), as referrals raised this project's limits: files up to
  1 GB each go online, small ones first. When the storage is full, text keeps syncing.
  Resources needs the Convex functions deployed once more.

## 2026-12-27 — A saved post, blog or video keeps its content, not only its link

Posts and blogs built as L-580, videos as L-581 (off until the owner turns them on, since it downloads
three programs and uses much space).

- Chose: save the full text and pictures, and the video file where it can be downloaded. The Chrome
  extension reads the open page; a link shared from the phone uses the site's official data.
- Why: today only the title, description and a picture are kept, so a saved post can't be read
  later or found by its words.
- Rejected: text only; no video files; unofficial X services (they would see every saved link).
- Trade-off: videos take much space, downloads break when sites change, and some sites restrict
  them in their terms. When a download fails, the link, thumbnail and any transcript are kept.

## 2026-12-27 — Resources on the phone opens from the More menu

Built as L-579.

- Chose: More, beside Notes, Tasks and Learn, as a list with previews.
- Rejected: a bottom tab of its own (one tap less, but it crowds the bar on small phones).

## 2026-12-25 — Learn also syncs through the user's own Convex project, encrypted (L-565)

- Chose: each device talks to Convex directly and encrypts every record first, with keys made
  from one recovery code. The first device to turn sync on claims the project. The direct phone
  link stays, and both can run at once.
- Why: the phone and the computer stay the same while the other is off, and there is a backup.
  Convex can't read anything, and no sign-in is needed.
- Rejected:
  - The computer passing changes on: the phone would still need it to be on.
  - A Convex sign-in: more to set up, and the data would be readable online.
  - A button only: easy to forget, so devices drift apart. "Sync now" is there as well.
- Trade-off: a lost recovery code can't be reset, and each person deploys `cloud/sync` to a
  Convex project of their own. This updates "Rejected for now" in the entry below.

## 2026-12-25 — The phone keeps its own Learn data and syncs with the computer directly (L-565)

- Chose: the phone holds a full copy and trades changes with the computer over the existing
  encrypted phone link. The newer copy of a record wins.
- Why: practice works anywhere, with no account to set up. AI replies need the computer anyway.
- Rejected for now: Convex between the two. It would only add a backup and syncing while the
  computer is off, and needs a sign-in. It can still be added later.
- Trade-off: with several paired computers, the phone shares one set of Learn data with all.

## 2026-12-25 — Learn is its own page, stored on this computer first (L-565)

- Chose: a Learn page with its own local table. Sync comes later as an option, through each
  person's own Convex project, encrypted before it leaves the computer.
- Why: flashcards, scores, history and use on the phone without the computer need their own
  data. Local first means it works with no account, and nobody's answers sit on a shared server.
- Rejected:
  - Monos: they are chats and need the computer; no cards, scores or schedule.
  - A hosted-only database: no offline use, and everyone would need an account.
  - A separate website: AI feedback would need a paid API key.

## 2026-12-24 — Files Claude commits stay on the changed-files card (L-562)

- Chose: files committed during a turn stay on the card, marked "Committed", without Undo and
  Commit. Only commits made in the turn count, not files from a pull or branch switch.
- Why: Claude often commits its own work, and those turns then showed no card at all.
- Rejected: dropping committed files from the card (upstream's behaviour).

## 2026-12-16 — Suggested replies: reply chips first, one stateless helper call (L-544)

- Chose: after a reply finishes, show chips read from the reply itself at once (questions
  with option pills, "go with your picks", a quoted reply, yes / not yet, next steps), then
  3–4 messages from one helper call that sees only the last user message and the reply.
  Picking fills the composer, several picks add up ("1A 2B" on one line, messages below),
  and nothing is sent until Enter.
- Why: the reply's own options cost nothing and are ready instantly; one short stateless
  call is simpler than a running thread, and a thread would not be faster because starting
  the CLI is the slow part (L-542 warms Antigravity and OpenCode instead).
- Rejected:
  - A small running thread per chat: grows, needs cleanup, no speed gain.
  - Sending a chip at once: a misclick would send a message the owner didn't mean.
  - AI-only chips: every chip would wait for the helper.
- Still open: the phone (Hari) and faster Claude helpers (docs/PARKED.md).

## 2026-12-16 — One warm `agy acp` for AI helpers, a fresh session per call (L-542)

- Chose: one long-lived `agy acp` in the empty helper folder for every helper call, each
  call in its own session that is closed afterwards; stopped after 10 idle minutes.
- Why: helper calls spent most of their time starting the CLI. This is not the shared
  runtime removed in L-244: chats still get their own process, every helper session is
  closed, no MCP servers start, and all sessions share one empty folder, so agy's known
  workspace leak across sessions (antigravity-cli#2302) has nothing to leak.
- Rejected: keeping one process per call (slow); one shared process for chats too (the
  L-244 problems).

## 2026-12-15 — Resources live in plain files and sync with git (L-529, L-531)

- Chose: one folder per item (`items/<id>/item.json`, `notes.md`, media) in a folder the owner
  picks, committed on every change and pushed to a private GitHub repo at up to three daily
  times, plus Sync now. Git uses the computer's own sign-in; Hari stores no token.
- Why: readable and portable anywhere, no lock-in, a free backup, and a ready seed if the
  library becomes its own product. One file per item keeps sync clashes rare.
- Rejected: a SQLite table with an export (hard to diff or reuse), and a cloud backend now
  (login, cost and a vendor before the idea is proven).

## 2026-12-15 — The AI sees only the Resources you attach (L-530)

- Chose: attach from the composer (`~word` list, + menu → Resources panel); notes and comments
  go along as text wrapped as data. No agent search, no MCP server.
- Why: nothing in the library leaves the computer unless the owner attaches or syncs it, and
  it works the same for every provider.
- Rejected: a Hari MCP server with `search_resources` (more work, and agents could read the
  library on their own), and letting agents grep the folder (per-provider folder access).

## 2026-12-01 — Antigravity keeps the id `antigravity-cli`, shown as "Antigravity"

- Chose: rename only the visible label ("Antigravity CLI" → "Antigravity") in the model
  picker, Settings, MCP, usage footer, Aside, errors and Hari's filter. The provider id stays
  `antigravity-cli`, along with file names and storage keys.
- Why: saved chats, settings, automations, Hari, usage rows, MCP switches and model ids
  (`antigravity-cli:<model>`) all store that id. A label change is free; nothing on disk moves.
  The old ACP provider (`antigravity`) was removed in L-244, so the name is no longer taken.
- Rejected: renaming the id to `antigravity`. It needs a migration of every stored chat,
  setting and automation, risks colliding with records left over from the removed L-03
  provider, and changes nothing the user sees beyond the label.
- Kept: the activity tracker's "Antigravity CLI (agy)" wording, because it talks about the
  `agy` program itself, not the chat provider.

## 2026-12-01 — Antigravity chats run on `agy acp`, one process per chat (L-431)

- Chose: start `agy acp` (agy 1.5's built-in Agent Client Protocol server) per chat, the
  same way Devin and Cline run, and stop it when the chat stops. AI helpers start one short
  process in the helper folder and stop it after the reply.
- Why: ACP gives what the stream-json mode lacked: approvals and questions mid-turn, Plan
  mode, every permission mode, cancel without killing the process, images as images, the
  thinking level, real tool rows and context usage. One process per chat avoids the old
  runtime's problems, and old stream-json conversation ids resume as-is with `session/load`.
- Rejected:
  - Staying on stream-json: no approvals, Plan, cancel or images; tool rows without detail.
  - The shared ACP runtime (`agy_acp_server`, removed in L-244): one long-lived server for
    every chat, sessions never closed, MCP servers started per session; slow and filled disk.
  - Calling Antigravity's backend directly: no public API for it, and it would bypass the
    signed-in agy account and its terms.
- Still open: steering a running turn and native fork (agy offers neither). The `-xhigh`
  variant joined the Reasoning choice as "Extra High" the same day.
