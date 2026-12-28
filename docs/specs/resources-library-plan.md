# Review — Resources library (L-529 to L-532)

Branch: `feature/prompt-modes` (same branch as L-527/L-528, at Nakul's request) ·
Started 2026-12-15 IST.

## Idea

One library for things worth keeping — websites, products, GitHub repos, screenshots,
images, video and motion, prompts, skills, MCP servers, ideas, keywords and terms — with
notes and comments on each. Saved from Hari, from any app on the PC and from the phone.
Attached to a chat from the composer with its notes. Backed up to a private GitHub repo,
in plain files, so it can grow into a product later.

## Decisions (locked with Nakul, 2026-12-15)

- **A new app tab, Resources**, beside Notes and Activity (records views). Top row: New
  resource, search and Filter on the left; tabs **All · Links · Visuals · Prompts · Skills &
  MCP · Ideas & terms** in the centre; Masonry / Grid / List on the right. Exact types are
  chips in Filter. (2026-12-28: the tabs became a dropdown beside search, as they ran under
  the buttons on the right in windows under about 1650 px.)
- **Storage: plain files** in a folder the owner chooses (default `~/.monocode/resources`):
  `items/<id>/item.json` (metadata and comments), `notes.md` (Markdown notes) and media
  files beside them. Files over 25 MB go in `items/<id>/local/`, which git ignores.
- **Sync: git.** Every change is committed automatically; pushes run at up to three daily
  times the owner sets (default 11:00, 16:00, 21:00), catching up on the next start if one
  was missed; **Sync now** pushes at once. Git uses the computer's own login; Hari stores no
  token and warns before pushing to a public repo.
- **The AI sees only what is attached.** No agent search, no MCP server.
- **Attach both ways:** type `~` (after a space, before a letter) for a keyboard list, or
  + menu → Resources for a panel joined to the composer: tabs and search in one row, items
  below (thumbnails for visuals, cards for text, prompts and terms), click to tick, then
  **Attach (N items)**. Notes and comments go along as text, wrapped as data; images as
  pictures; videos as a link and a note.
- **Saved prompts, the glossary and Browser bookmarks show in Resources** from where they
  live (read-only here, edited in their own places). Nothing copied or migrated.
- **Save from (v1):** the Resources page (New resource, paste, drop), the Browser panel's
  right-click menu, chat replies (selection bar and reply menu), **copy + Ctrl+Alt+L** from
  any app, and the phone (**Save to Resources** Quick Settings tile and Share sheet option,
  queued until the computer is connected). Browser extension: v2. Skills & MCP pages: later.

## Phases (built in one go, pushed as each lands)

1. **Library core:** Rust store (`resource_library.rs`), TS model (types, groups, search,
   classify, attach text), store hook, Resources view (cards, three layouts, filter, new
   resource, detail panel with notes and comments), app wiring (records kind, sidebar, View
   menu, title-bar tab).
2. **Save and attach:** link previews and GitHub details, `~` picker, composer Resources
   panel, Browser right-click, chat reply action, Ctrl+Alt+L capture (Rust shortcut +
   clipboard text/image/files).
3. **Sync:** git init/remote/commit/push in Rust, auto commit after changes, daily push
   times with catch-up, status and Sync now, Settings → Resources.
4. **Phone:** desktop `resources.save` tool; Hari tile and Share sheet option.

## Files

`src-tauri/src/resource_library.rs` (+ `lib.rs`, `quick_composer.rs` shortcut handler),
`src/features/resources/model/*`, `src/features/resources/ui/*`, `src/app/App.tsx`,
`src/app/shell/{Sidebar,MenuBar,TitleBar}.tsx`, `src/features/workspace/model/appViewTabs.ts`,
`src/features/sessions/ui/Composer.tsx`, Browser menu and reply actions, Settings,
`mobile/…` (tile, share, tools).

## Risks

- `App.tsx` and `Sidebar.tsx` are very large; the records-kind route (like Activity) keeps the
  wiring small.
- The asset protocol only allows `$APPDATA`; the library folder is allowed at runtime so
  images and videos stream without reading them into memory.
- Git may be missing or not signed in: the sync status says so and nothing is lost (files are
  the source of truth).
- Phone code cannot be built in this environment (no Android SDK): desk-checked only.

## Todos

- [x] Phase 1 — library core
- [x] Phase 2 — save and attach
- [x] Phase 3 — sync
- [x] Phase 4 — phone (desk-checked; Android not built here)
- [x] tsc, vitest, cargo check; records

## Desktop check (manual, not for an agent)

1. View menu / sidebar → Resources opens the tab; New resource with a link fills title,
   description and preview; a GitHub repo link shows description and stars.
2. Tabs, search, Filter chips and the three layouts; masonry with mixed heights; detail panel:
   edit title, tags, notes; add and delete comments; Delete moves to `.trash`.
3. Saved prompts, glossary terms and Browser bookmarks appear, marked as linked.
4. Drop an image and a video on the page; both show (video plays on hover); a 30 MB file is
   marked "This computer only".
5. Composer `~`: list, Enter attaches; + menu → Resources: panel, tick two, **Attach (2
   items)**, chips appear; send — the agent receives notes as text and the image as a picture.
6. Browser right-click → Save to Resources (page, link, image, selection); chat reply
   selection → Add to Resources.
7. Copy a link in Chrome, press Ctrl+Alt+L: toast, item saved. Same with a copied image and
   copied text.
8. Settings → Resources: folder, repo address, push times, Sync now; status after a push; a
   public repo warns first; missed push runs on next start.
9. Phone: tile and Share sheet → Save to Resources; item lands on the computer; offline it
   waits.

## Issues and fixes

- The global-shortcut plugin is built for Windows and macOS only, so the capture chord lives in
  `resource_library::capture` behind the same `cfg` as `quick_composer`; on Linux the setting
  says it isn't available.
- Saving a picture from the Browser needs a download: it reuses the link-preview fetch
  (`fetch_public_image`: public hosts only, every redirect checked, PNG/JPEG/GIF/WebP, 25 MB).
- Every workspace window hears the capture chord and the phone event; a short local-storage
  lease lets only one save it. Git runs behind a similar lease so two windows never commit at
  once.

## Learnings

- The records-view route (`recordKind`, like Activity) keeps a new app tab's wiring small; the
  sidebar, project rail, compact rail, View menu and title-bar tab still each need an entry.
- A phone item for Resources is an ordinary Share item with `resources: true`; the computer
  skips its Share toast and the webview files it, so no new link method was needed.

## Done

2026-12-15: built on `feature/prompt-modes`. tsc ✅ (desktop and Hari), vitest 8,828 ✅ with 1 fail pre-existing on the base (`SettingsView.test.ts` appearance page), cargo check ✅, cargo test 79 ✅ (resource_library, mobile_share, link_preview, claude). Android not built here; desktop and phone checks above are manual.
