# Decisions

Real tradeoffs we discussed and settled, newest first. Obvious choices are not recorded here.
Each entry names what was chosen, why, and what was rejected. Link an entry from the
changelog (`Decision:` line) when a change follows from it.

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
