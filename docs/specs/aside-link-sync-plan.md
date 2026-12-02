# Review — Aside link: one conversation, visible steps, lighter prompts (L-449)

- Branch: `nakul/windows-support-upstream-0.16.0`, on top of the uncommitted L-445–L-448 work.
- Tier: Medium. Builds on [aside-link-plan.md](aside-link-plan.md) (L-274, L-283).
- Desktop checks are manual (see Checklist); the implementing agent must not drive the Tauri window or Aside.

## Problem

1. Hari models in Aside's side chat show only the end result. Steps went out as `reasoning_content`,
   which Aside folds into a "Thinking…" row that expands to nothing.
2. A message typed in Hari for a chat Aside started never reaches Aside's side chat.
3. Every Hari turn repeated the side-panel instructions and an old page note (`<aside_page>`), even
   when the page had not changed; a stale attachment note could replace the page.
4. Hari found its session by hashing all user texts, so any gap in the history started a new session
   and resent up to 20,000 characters of old chat.
5. Pictures attached in Aside were lost: Aside names them as `./attachments/…` paths relative to its
   own session folder, which Hari's CLIs cannot read.
6. Nothing told the user when Aside could not take a message.

## Decisions (locked with the user, 2026-12-02)

| # | Decision | Built on |
|---|---|---|
| 1 | Steps go out as short list lines in the reply text (`- Ran npm test`); a tool is reported once its label is complete; the same step twice in a row is shown once. | Normal reply text |
| 2 | In a linked chat, a message sent from Hari (desktop composer or phone) goes through `aside session resume <chat> <text>` (`queue` while a turn runs), so it comes back through the link and both apps show one conversation. | Aside's documented CLI |
| 3 | The page note is sent only when it changed; the side-panel instructions only to a new session. The user bubble in Hari shows the page as a small chip instead of the raw note. | Our code |
| 4 | The session is found by Aside's chat ID (`x-session-affinity`) and model when the text key misses; only the exchanges Hari has not seen go along as history. | Header Aside already sends |
| 5 | Attachment notes are resolved to the files in Aside's session folder (`~/.aside/u/<n>/sessions/*_<chat>/attachments/`) and attached to the Hari message as real attachments; inline `image_url` data parts are attached too. Models stay `input: ["text"]` so Aside keeps sending the file note. | Aside's session folder (medium stability) |
| 6 | When Aside cannot take the message, the linked chat shows "Open Aside to continue this chat" with **Open Aside** and **Retry** (keeps the text). No fallback to a Hari-only send. | Our code, `aside://` link |

Rejected: the tool-call relay (native step rows, live tab preview, screenshots) — depends on Aside
internals and could break with any Aside update.

## Design

- `asideRequest.ts`: `classifyAsideRequest` returns `text`, `page` (newest page note, without the
  side-panel guide), `guide`, `pageChanged`, `files` (attachment paths in this turn), `images` (data URLs
  in this turn) and `exchanges` (earlier user/assistant texts). `asidePrompt` builds the prompt;
  `splitAsidePrompt` takes the `<aside_page>` / `<aside_history>` parts out for display.
- `asideConversations.ts`: also stores `{ chat, model, sessionId, seen }` per Aside chat; `asideChatFor(sessionId)`
  is the reverse lookup used to route Hari sends. A small store (`asideSendState`) holds the link bar's error.
- `asideReply.ts`: steps become content list lines; `reasoning` stays for real reasoning blocks.
- Rust `aside_link.rs`: `aside_link_resume { chat, text, queue }` spawns the Aside CLI (no window),
  refuses when the link is off, and emits `monocode-aside-resume-exit { chat, code, error }`;
  `aside_link_attachment { chat, path }` reads one file under that chat's `attachments` folder (no `..`,
  20 MB max) as base64; `aside_link_open_app` opens `aside://`.
- `App.tsx`: `submitSession` routes a linked session's own sends to `aside_link_resume`; Aside's
  turns (`appRequestId` starting `aside:`) pass through. Images typed in Hari for a linked chat are
  refused with a hint to attach them in Aside.
- `AsideLinkBar` above the composer of a linked chat: one quiet line, or the error with the two buttons.

## Checklist (manual)

- [ ] Aside side chat with a Hari model: steps appear as list lines while the work runs.
- [ ] Same chat, send from Hari: the message and the answer appear in Aside's side chat too.
- [ ] Send twice without changing tab: the second Hari message has no page chip; switch tab → chip.
- [ ] Attach a screenshot in Aside: Hari's message shows the image and the model describes it.
- [ ] Close Aside fully, send from Hari: Aside opens by itself, or the bar shows Open Aside / Retry.
- [ ] Phone: a message to a linked chat appears in Aside.
