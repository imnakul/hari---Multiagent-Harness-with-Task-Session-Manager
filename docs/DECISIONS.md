# Decisions

Real tradeoffs we discussed and settled, newest first. Obvious choices are not recorded here.
Each entry names what was chosen, why, and what was rejected. Link an entry from the
changelog (`Decision:` line) when a change follows from it.

## 2026-12-07 — Hari becomes its own repo, with new ids and a one-time import (L-480–L-482)

- Chose: a separate private repo `imnakul/hari` (full history, not a GitHub fork) with two
  branches, `main` (release) and `feature-development-local16` (development). Every former
  name changes, including ids, data folders, the database, env vars and the logo; the cross-project
  agents are now called **Sakhas**. One isolated importer (`legacy_import.rs`, `src/platform/legacy/`) copies the old
  data on the first launch and is, with `scripts/rebrand.mjs` and the migration record, the
  only code that knows the former names.
- Why: the user wanted no trace of the former name in code or packages, while keeping existing
  chats, tasks and accounts. The MIT license only asks that the copyright and permission notice
  stay (`LICENSE`), so a full rename is allowed. A scripted rename keeps upstream merges cheap.
- Rejected: keeping the old ids for data compatibility (leaves the name in storage and on
  disk); a clean break with no import (users lose their data); renaming the feature to "Hari
  agents" (clashes with the product name).
- Ids: `com.nakulsrivastava.hari.desktop` and `com.nakulsrivastava.hari.phone` (dev builds add
  `.dev`), from the domain Nakul owns. Rejected `com.hari.*` (someone else's domain; Play Store and
  Windows data-folder clashes) and `com.imnakul.hari.*` (no `imnakul.com`; the phone also lacked a
  `.phone` suffix, so the two apps were not named alike).
- Versions: MAJOR.MINOR.BUILD from 0.16.93, BUILD raised on every push to `main`. Rejected
  `0.16.0-93`: semver sorts a `-93` pre-release below `0.16.0`, so the updater would see newer
  builds as older. Android `versionCode` = MAJOR·1e6 + MINOR·1e4 + BUILD stays above 160092.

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
