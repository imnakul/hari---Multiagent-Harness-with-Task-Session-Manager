# Review — Hari: read-only Session overview and pinned strip (L-452, L-453)

Created 2026-12-02 13:44 IST. Standard spec.

- Goal: see a chat's Session overview on the phone without going to the computer.
- User story: As a Hari user, I want to open a chat's overview and see its pinned bookmarks so that I can catch up on a chat away from my desk.
- Acceptance criteria:
  - The session menu (both platforms) has **Overview**, opening a sheet with Summary · Timeline · Bookmarks · Files · Tasks · Notes.
  - The data comes from one desktop request, `session.overview` (allowlisted in `mobile_access.rs`, routed like `conversation.read`). It is read-only and runs no AI.
  - Image bookmarks never send their desktop file path.
  - Only this chat's tasks and notes are sent; long note bodies are cut at 1,200 characters.
  - Pinned bookmarks show as a strip above the composer, re-read each time the chat comes into focus. Tapping it opens the overview on Bookmarks.
- States:
  - Sheet: loading, error with Try again (a cached copy stays on screen when a re-read fails), empty per tab, ready, and pull to refresh.
  - Strip: hidden when nothing is pinned.
- Out of scope (phase 2):
  - Refresh or AI generation from the phone.
  - Editing the label, notes, points, bookmarks or pins.
  - Tasks mode and Go on.
  - Jumping to the bookmarked reply (Hari's transcript has no scroll-to-message).
  - Opening files from the Files tab.
- Open questions: none.
