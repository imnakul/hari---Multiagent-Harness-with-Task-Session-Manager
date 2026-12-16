# Review — Save to Hari Chrome extension (L-547)

- Branch: `nakul/windows-support-upstream-0.16.0` · Base: `c33df6de` · 2026-12-16
- Tier: Large (new feature area, new local protocol)

## Idea

Right-click a picture, video, selected text, link or the page in Chrome → **Save to Hari**.
The item lands in Resources with the page's details; a small toast in the page lets you
change its Type and tags for a few seconds.

## Research

- Google Chrome 137+ ignores `--load-extension` in branded builds ([PSA, chromium-extensions](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/1-g8EFx2BBY)).
  External-extension registry entries and the `ExtensionInstallForcelist` policy only take
  Web Store extensions on unmanaged Windows machines. So an app cannot add an unpacked
  extension silently; the user clicks **Load unpacked** once.
- Aside's "Add models" works because it writes Aside's own `models.json`; Chrome keeps its
  extension list in signed (HMAC-checked) preferences, which an outside app cannot edit.
- Pattern reused: `src-tauri/src/aside_link.rs` (tiny_http on 127.0.0.1, Bearer key,
  request handed to the attached workspace window by event, reply by command).

## Locked decisions

1A loopback server + one-time pairing code · 2A download the file plus page details ·
3A one click saves, toast offers Type and tags · 4A unpacked install, with a **Load
extension** button that writes the folder, opens `chrome://extensions` and shows the folder.

## Plan

**Desktop (Rust, `src-tauri/src/browser_link.rs`)**
- `127.0.0.1:4519`, on by default once paired; config `browser-link.json` (enabled, tokens).
- Every request must carry `Origin: chrome-extension://…` (web pages cannot call it).
- `GET /ping` → `{ app, paired }`. `POST /pair {code, name}` → `{ token }`; the code is
  6 digits, lasts 10 minutes, is void after 5 wrong tries.
- `POST /save` (Bearer token): header `X-Hari-Meta-Length: n`; first n bytes are the JSON
  details, the rest is the file (≤ 512 MB) written to a temp file. Handed to the attached
  window (`monocode-browser-save`); reply within 120 s (`browser_link_reply`); temp removed.
- `POST /update {id, type?, tags?}` → `monocode-browser-update`.
- Commands: status, configure, pair code, unpair all, attach/detach, reply,
  install extension (writes the embedded files to app data), open extensions page.
  All take `tauri::Window` where a window is needed (L-218).

**Desktop (TS)**
- `resources/model/browserSave.ts`: pure `browserSaveTitle`, `textFragmentUrl`,
  `extensionTags`, `parseBrowserSave`; `saveFromExtension` (file → import, image URL →
  download, text → text item with `#:~:text=` link, link/page → `saveLink` with duplicate
  check) and `updateFromExtension`.
- `useBrowserLink` in `useResourcesBackground`: attach, listen, reply.
- `ResourcesSettings` → **Chrome extension** group: switch, pairing code, Load extension,
  paired count and Unpair.
- New source `extension` ("Chrome extension").

**Extension (`browser-extension/`, Manifest V3, no build step)**
- Permissions: `contextMenus`, `scripting`, `storage`, `alarms`; hosts `<all_urls>` (read
  the page and fetch media with the user's session) and `http://127.0.0.1/*`.
- Menus: image, video, selection, link, page. The page script reads og/twitter tags,
  canonical link, icon, keywords, description, video poster.
- Service worker fetches the media (cap 512 MB); `blob:` media fetched in the page
  (cap 64 MB, sent in chunks); streaming or failed media → page link + thumbnail.
- Toast in a Shadow DOM: "Saved to Hari", Type select, tags field, closes after 6 s unless
  hovered or focused.
- App closed → toast says "Open Hari to save — it's queued"; queue in `chrome.storage.local`,
  retried every minute by an alarm and from the popup.
- Popup: pairing code field, status, queue count, Retry.

## Todos

- [x] Rust server + commands + tests
- [x] TS save path + tests, bridge hook, settings group
- [x] Extension files
- [x] Records (LOCAL-FEATURES L-547, changelog)
- [ ] Desktop and Chrome check (manual, below)

## Manual checks (not for the implementing agent)

1. Settings → Resources → Chrome extension → **Load extension**: Chrome opens
   `chrome://extensions`, Explorer shows the folder, path copied. Developer mode → Load unpacked.
2. Popup → enter the pairing code → "Connected".
3. Right-click an image, a video (mp4 page), selected text, a link, and the page background.
   Each lands in Resources with title, site, icon; the toast's Type and tags change the item.
4. YouTube video → page link with thumbnail. Close Hari, save → "queued"; open Hari → it lands.

## Issues and fixes

## Learnings

## Done
