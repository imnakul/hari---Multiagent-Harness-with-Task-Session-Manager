# Review — Project logo found automatically, on desktop and Hari (L-428)

- Tier: standard · Snapshot: ea8b3083, 2026-11-28

## Goal and user story
As a user, I want each project to show its own logo (the one its app or site uses) without picking a file, on the desktop and on the phone.

## Acceptance criteria
- AC-1: A local project with no logo picked gets one found in its folder: named logos (`logo.svg/png` in root, `public/`, `assets/`, `src/assets/`, `static/`, `docs/`, `.github/`), then app icons (Next `app/icon`, Expo `assets/icon.png`, Tauri `src-tauri/icons/`, Electron `build/` and `resources/`), then favicons; also under `apps/web|desktop|mobile/`, `web/`, `frontend/`, `client/`, `mobile/`. Empty files and files over 2 MB are skipped. Formats: png, jpg, gif, webp, svg, ico.
- AC-2: Scans run 4 s after launch and when a project is added, once per project per run. Remote projects are never scanned.
- AC-3: A logo the user picked is never replaced. Removing a logo marks it off, and no scan brings one back. With no logo, the project menu's Search button looks again.
- AC-4: A found logo whose file changes is refreshed; one whose file is gone is removed.
- AC-5: The phone shows a project's logo (desktop-picked or found) in its icon wherever the mascot showed (arc, Recent, project lists, drawer, sidebar, picker). Order: icon picked on the phone, then logo, then mascot. The mascot shows while the logo loads or if it fails.
- AC-6: The phone asks by project ID only (`project.logo`); the desktop answers with that project's logo drawn as a PNG, 128 px on its longest edge, keeping transparency.

## Design
- Desktop: `src-tauri/src/project_logo.rs` (`find_project_logo`, `detect_project_logo`); `src/features/projects/model/projectLogos.ts` (`detectProjectLogos`, `findProjectLogo`); source per project in `monocode:tab-group:logo-sources` (`found` / `off` / none); `useProjectLogoDetection` in `App.tsx`; Search button in `TabGroupMenu.tsx`.
- Phone link: `mobileCatalog` sends `logo` (hash of the file path + display revision) per project; `mobileProjectLogo.ts` rasterizes through `<img>` + canvas; `project.logo` is routed like `project.changes` in `mobile_access.rs`.
- Hari: `mobile/src/features/workspace/projectLogos.ts` (cache by ID + token, validated reply), `ProjectIcon.tsx`.

## Out of scope
Remote projects; Mono avatars; uploading a logo from the phone.

## Manual checks
See the L-428 changelog entry and the task report.
