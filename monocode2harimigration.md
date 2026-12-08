# MonoCode → Hari migration record

This file records the move from the upstream app, **MonoCode**, to **Hari**: every name that changed,
every file that moved, the one-time data import, the new release setup, and how to keep taking
upstream changes. It is one of the few files allowed to name the former app (list in §7.3).

- Date: 2026-12-07, merged with the old line through `0.16.0-local95` on 2026-12-08 (Hari 0.16.96). Feature IDs: L-489 (data import), L-490 (versions and releases),
  L-491 (rename). Changelog: `docs/changelog/CHANGELOG-06.md`.
- Starting point: branch `nakul/windows-support-upstream-0.16.0` of
  `imnakul/hari---Multiagent-Harness-with-Task-Session-Manager` at `0.16.0-local92` (later merged through `0.16.0-local95`), which was a
  GitHub fork of upstream. Hari is a separate repo, `imnakul/hari`, with the full git history and two
  branches (`main`, `feature-development-local16`).

## 1. Upstream

| | |
| --- | --- |
| Upstream app | MonoCode, by Nick (GitHub `hardbeat920`) |
| Upstream repo | `https://github.com/hardbeat920/monocode` (`<UPSTREAM>` = `hardbeat920/monocode` in `docs/NOTES.md`) |
| Upstream site and downloads | `https://usemono.dev`, `https://dl.usemono.dev/` |
| License | MIT (`LICENSE`), Copyright (c) 2026 Nick |
| Last upstream release merged | `v0.16.0` |

Add it as a read-only remote once per clone:

```bash
git remote add upstream https://github.com/hardbeat920/monocode.git
git remote set-url --push upstream DISABLED   # never push there
```

## 2. What the license asks of us

MonoCode is MIT-licensed. MIT asks one thing: **keep the copyright notice and the permission notice in
all copies or substantial portions of the software.** It does not ask us to keep the product name,
logo or links, and it gives no trademark rights, so renaming everything is allowed and is the cleaner
choice (the Hari name keeps us from suggesting we are the upstream product).

What we did:

- `LICENSE` keeps `Copyright (c) 2026 Nick` and the full MIT text, unchanged, and adds
  `Copyright (c) 2026 Nakul Srivastava` for Hari's own work.
- `NOTICE` says Hari is based on Nick's MIT project and that its notice is kept in `LICENSE`.
  It keeps upstream's trademark lines for the provider names.
- `README.md` → Credits says the same in one line. The git history (with every upstream author) is
  kept.
- `mobile/LICENSE` is the Expo template's MIT notice (650 Industries) and stays as it is.
- Vendored code keeps its own license (`vendor/portable-pty`, MIT).
- Root `CHANGELOG.md` is upstream's release history (with contributor credits such as `@hardbeat920`)
  and is kept; only the product name in it changed.

## 3. Names

### 3.1 Rules

| Old | New | Where |
| --- | --- | --- |
| `MonoCode` / `Monocode` / `monocode` / `MONOCODE` | `Hari` / `Hari` / `hari` / `HARI` | Everywhere (brand). `MonoCodex` is not the brand (Mono + Codex) and became `SakhaCodex`. |
| `Mono` / `Monos` / `mono` / `monos` / `MONO` / `MONOS` (the cross-project agents feature) | `Sakha` / `Sakhas` / `sakha` / `sakhas` / `SAKHA` / `SAKHAS` | UI text, code identifiers, files, folders, routes, commands, events, DB tables and columns, CSS classes and variables. Only on identifier-segment boundaries (`monoId` → `sakhaId`, `MonoRailSection` → `SakhaRailSection`, `mono_blocks` → `sakha_blocks`). |
| Words that only contain "mono" | unchanged | `monospace`, `monochrome`, `monotonic`, `monorepo`, font names (`font-mono`, `system-mono`, `sf-mono`, `Geist Mono`, `JetBrains Mono`, …), `MonoIcon` (monochrome icon). |
| "upstream MonoCode", "MonoCode upstream", "fork of MonoCode" | "upstream", "fork of the upstream app" | Docs. |

### 3.2 Identifiers

| What | Old | New |
| --- | --- | --- |
| Desktop product name | MonoCode (Hari in the fork's release config) | Hari |
| Desktop identifier (app data folder, WebView profile) | `com.monocode.desktop` (`.dev` for dev) | `com.nakulsrivastava.hari.desktop` (`.dev` for dev) |
| Desktop binary | `monocode.exe` | `hari.exe` |
| Rust crate / lib | `monocode` / `monocode_lib` | `hari` / `hari_lib` |
| Rust crate (phone link) | `monocode-mobile-link` | `hari-mobile-link` |
| npm packages | `monocode-desktop`, `monocode-mobile` | `hari-desktop`, `hari-mobile` |
| Main database | `monocode.db` | `hari.db` |
| Home folders | `~/.monocode`, `~/.monocode-host` | `~/.hari`, `~/.hari-host` |
| Keyring services | `com.monocode.clickup`, `com.monocode.mobile` | `com.nakulsrivastava.hari.clickup`, `com.nakulsrivastava.hari.mobile` |
| Phone link scheme | `monocode://` | `hari://` (`hari-dev://` for Hari Dev) |
| Phone app id (Android package) | `com.hardbeat920.monocodemobile` | `com.nakulsrivastava.hari.phone` (`com.nakulsrivastava.hari.phone.dev` for Hari Dev) |
| Phone app id (iOS bundle) | `com.hardbeat920.monocode-mobile` | `com.nakulsrivastava.hari.phone` |
| Phone app slug | `monocode-mobile` | `hari-mobile` |
| Phone link handshake | ALPN `monocode-mobile/1`, enrollment message `monocode-mobile-enroll/v1`, certificate name `monocode.local` | `hari-mobile/1`, `hari-mobile-enroll/v1`, `hari.local` (`crates/mobile-link/src/lib.rs`; the test fixture's proof was re-signed, the keys are unchanged) |
| Phone native module | `mobile/modules/monocode-link`, Kotlin `expo.modules.monocodelink.MonocodeLinkModule` | `mobile/modules/hari-link`, `expo.modules.harilink.HariLinkModule` |
| Environment variables | `MONOCODE_*` (for example `MONOCODE_HOST`, `MONOCODE_APP_TOKEN`, `MONOCODE_CONTROL_ENDPOINT`, `MONOCODE_PLATFORM`, test variables) | `HARI_*` |
| Storage keys (localStorage, settings JSON) | `monocode.*`, `mono*` keys (for example `monocode.wallpaperPath`, `monocode.quickComposerShortcut`) | `hari.*`, `sakha*` |
| Database tables | `mono_transcripts`, `mono_turns`, `mono_blocks`, `codex_mono_*`, … and every `mono_id` column | `sakha_transcripts`, `sakha_turns`, `sakha_blocks`, `codex_sakha_*`, … `sakha_id` |
| Tauri commands and events | `mono_*`, `*_mono_*` (for example `mono_session_upsert`, `mono_save`) | `sakha_*` |
| CSS | `--mono-*` variables, `monoartifact` | `--sakha-*`, `sakhaartifact` |
| Aside provider keys | `monocode-*` | `hari-*` (old keys are replaced on the next "Add models to Aside") |
| Repo and links | `hardbeat920/monocode`, `imnakul/monocode-clone`, `imnakul/hari---Multiagent-Harness-with-Task-Session-Manager`, `usemono.dev` | `imnakul/hari`, `https://github.com/imnakul/hari` |
| Updater feed | old repo's `releases/latest/download/latest.json` | `https://github.com/imnakul/hari/releases/latest/download/latest.json` (`src-tauri/tauri.hari.conf.json`) |
| Release tags | `hari-v0.16.0-localN` | `hari-v<MAJOR.MINOR.BUILD>` |

Why `com.nakulsrivastava.hari`: these ids are a domain written backwards, and
`nakulsrivastava.com` (with Hari's landing page on `hari.nakulsrivastava.com`) is the domain Nakul
owns, so no other app can rightly claim the prefix. Shorter forms such as `com.hari.*` would point at
`hari.com`, which we do not own: the Play Store or another Windows app could already use them. The
phone id is permanent once released (Android only updates an app signed with the same key under the
same package), and the desktop id names the data folder, so neither should change again.

### 3.3 Logo and pictures

The Hari feather replaces the upstream mark everywhere.

- `public/monocode.png` → `public/hari.png` (the feather mark; used by the README and the app).
- `src-tauri/icons/*` regenerated with `npx tauri icon` from the feather (1024 px).
- `src-tauri/icons/installer-sidebar.bmp` redrawn (164×314): dark, feather, "H A R I".
- `src-tauri/macos/AppIcon.icon/Assets/icon.png` and `mobile/assets/app.icon/Assets/icon.png` → the
  Hari app icon.
- Phone: `mobile/app.json` uses `hari-icon.png`, `hari-android-foreground/background/monochrome.png`
  and `hari-splash.png` (already in `mobile/assets/images`). Deleted the upstream pictures
  `monocode-mark.png`, `monocode-mark-black.png`, `monocode-mark-inverse.png`, `icon.png`,
  `splash-icon.png`, `android-icon-*.png`. `favicon.png` redrawn from the feather.
- `src-tauri/macos/Assets.car` (compiled macOS icon) is unchanged: it holds no former name, but it
  still draws the old icon on macOS. Regenerate it on a Mac with `actool` from
  `src-tauri/macos/AppIcon.icon` before shipping a macOS build.

## 4. Files and folders

148 paths were renamed (full list in the appendix). The main ones:

| Old | New |
| --- | --- |
| `src/features/monos/` | `src/features/sakhas/` |
| `src-tauri/src/mono.rs`, `mono_chat.rs`, `mono_chat/`, `mono_transcript.rs`, `codex_mono_store.rs` | `sakha.rs`, `sakha_chat.rs`, `sakha_chat/`, `sakha_transcript.rs`, `codex_sakha_store.rs` |
| `mono-chat.html` | `sakha-chat.html` |
| `mobile/src/app/mono/`, `mono-new.tsx`, `mono-profile/[monoId]/`, `(tabs)/monos.tsx` | `sakha/`, `sakha-new.tsx`, `sakha-profile/[sakhaId]/`, `(tabs)/sakhas.tsx` |
| `mobile/modules/monocode-link/` | `mobile/modules/hari-link/` |
| `src/features/sessions/model/monocodeToolCall.ts` | `hariToolCall.ts` |
| `src/features/sessions/ui/MonocodeSparkles.tsx` | `HariSparkles.tsx` |
| `src-tauri/windows/hari-installer-hooks.nsh` | same name, rewritten: only "Share with Hari" and the Send To shortcut remain (the old MonoCode → Hari install move is gone) |
| `.github/workflows/release.yml` (upstream's macOS/Linux/R2 release) | deleted; `.github/workflows/hari-release.yml` is the release |

Content changed in about 1,090 files: `src/` 670, `src-tauri/` 128, `mobile/` 185, `docs/` 190,
`host/` 30, `scripts/` 8, `crates/` 5, `.github/` 7, plus `tests/`, HTML entry pages and configs. To see
every line: `git show --stat <rename commit>` and `git show <rename commit> -- <path>`.

## 5. Your data: the one-time importer

Hari uses new ids everywhere, so on its own it would start empty. One isolated module copies the old
data on the first launch (**L-489**):

- `src-tauri/src/legacy_import.rs`, called at the top of `run()` in `src-tauri/src/lib.rs`, before any
  window exists (the WebView profile with localStorage lives in the app data folder).
- `src/platform/legacy/legacyNames.ts` and `src/platform/legacy/importLegacyStorage.ts`, imported first
  by every web entry point (`src/main.tsx`, quick composer, share bar, hibernate countdown, floating
  Sakha), rename localStorage keys and values once (marker `hari:legacy-storage-imported`).

What it does, once:

1. Skips if Hari already has data (`.legacy-import.json` marker or `hari.db`) or no old folder exists.
2. Copies `com.monocode.desktop` (roaming, local and config folders) to `com.nakulsrivastava.hari.desktop`,
   renaming files and folders that carry the old names. Browser profiles (`EBWebView`, `WebKit`,
   `webkitgtk`) are copied byte for byte.
3. Copies each SQLite database with `VACUUM INTO` (a consistent snapshot even while the old app runs),
   then renames tables, columns, indexes, triggers and views, and stored ids and names (rows whose
   value contains `mono`, renamed by the same word rules as §3.1).
4. Rewrites JSON and JSONL: object keys, single-token values, and paths that point into the old
   folders.
5. Merges `~/.monocode` into `~/.hari` and `~/.monocode-host` into `~/.hari-host`.
6. Copies the ClickUp token and the phone-link identity in the OS keyring (only when Hari has none).
7. Writes `.legacy-import.json` with any errors. Nothing here can stop the app from starting.

What it leaves alone: free text (chat messages, notes, Sakha memory files), every path outside the old
folders (project folders keep their real names), and the old folders themselves, which are never
changed or deleted. Remove them by hand once Hari looks right.

Tests: `cargo test -p hari legacy_import` (7) and `npx vitest run src/platform/legacy` (24).

## 6. Releases moved to the new repo

See §9 for the version rules. Old installs do not find Hari's releases on their own:

- **Desktop**: the old build's updater reads the old repo's feed. Install `Hari_<version>_x64-setup.exe`
  from `imnakul/hari` once; it installs beside the old app (new identifier), and the importer copies
  the data. Uninstall the old app afterwards.
- **Phone**: the Android package changed (`com.hardbeat920.monocodemobile` → `com.nakulsrivastava.hari.phone`), so
  Android treats Hari as a new app, and the link handshake changed (§3.2), so an old phone
  app cannot talk to the new desktop. Install the APK, pair again from the desktop
  (**Settings → Mobile → Pair device**), then uninstall the old app. Phone-only data (offline Tasks and
  Notes cache, phone settings) does not carry over; the desktop data does.

## 7. Taking upstream changes (the rename tool)

### 7.1 The tool

`scripts/rebrand.mjs` holds every rule of §3.1 (literals first, then phrases, the brand rule and the
feature rule with its exclusions). It is idempotent: on this tree it reports
`0 files would change, 0 paths would be renamed`.

```bash
node scripts/rebrand.mjs                  # dry run
node scripts/rebrand.mjs --report r.txt   # dry run, listing every file
node scripts/rebrand.mjs --apply          # rewrite files, git mv renamed paths
```

### 7.2 Upstream merge, step by step

Follow `docs/NOTES.md` (the intake runbook). The Hari-specific part:

1. `git fetch upstream --tags`, then on `feature-development-local16`: `git merge v<NEXT>`.
2. Resolve conflicts as the runbook says. Upstream files will say `monocode`/`mono` again; take their
   change, keep our names.
3. `node scripts/rebrand.mjs --apply`, then `git status`: new upstream files are renamed, new names in
   them follow the rules.
4. Check the new hits of the "mono" word rule by hand: a new monospace or monochrome identifier needs
   an entry in `FILE_EXCLUDES` (then revert that file and re-run).
5. A new persisted name (database table, settings key, keyring service, folder) also needs the
   importer to know it only if old data could hold it, which is not the case for anything added after
   this move.
6. Gates (§10), `npx vitest run src/platform/tauri/windowArgs.test.ts`, and
   `git grep -niI monocode` (only the files in §7.3 may match).

### 7.3 Files allowed to hold the former names

- `monocode2harimigration.md` (this file)
- `scripts/rebrand.mjs` (has to match them)
- `src-tauri/src/legacy_import.rs`, `src/platform/legacy/` (have to read the old data)
- `LICENSE`, `mobile/LICENSE` (copyright lines)
- Root `CHANGELOG.md` contributor handles (`@hardbeat920`) and `docs/` history files mention them where
  they describe past work.

### 7.4 Manual edits the tool does not make

Done once in this move; repeat only if upstream brings the same thing back.

- Monospace and monochrome false positives kept as `MONO`/`mono` (listed in `FILE_EXCLUDES`):
  `HarnessIcon.tsx` (`MonoIcon`); phone `AsciiField.tsx`, `ChangesView.tsx`, `diffTheme.ts`,
  `CodeView.tsx`, `Markdown.tsx`, `SelectTextSheet.tsx` (`MONO` font); `VisualTree.tsx`, `charts.tsx`,
  `TranscriptPresentation.swift`, `TranscriptVisual.swift` (`mono` text style);
  `mobile/scripts/hari-icons.mjs` (`mono`, `monoLayer` icon layer).
- `src-tauri/src/aside_link.rs`: the old-prefix check (`monocode-` keys) moved into
  `legacy_import::is_legacy_aside_provider`, because the rename made the old and new prefixes equal.
- `mobile/app.json`, `mobile/tests/fixtures/appConfig.release.json`: removed upstream's Expo `owner`,
  `extra.eas.projectId` and `updates.url` (they belong to upstream's Expo account).
- `src-tauri/src/fs.rs`, `githubTasks.test.ts`: example owner `hardbeat920` → `imnakul`.
- Two tests whose query text matched the old name: `quickComposer.test.ts` (`"sakha"` → `"har"`),
  `FilePicker.test.ts` (`"> rmc"` → `"> rlh"`).
- `justfile`: `fork_remote := "origin"`, `fork_repo := "imnakul/hari"`, phone packages
  `com.nakulsrivastava.hari.phone(.dev)`, `release` pushes `main`.
- `docs/NOTES.md`, `docs/WORKING-AGREEMENT.md`, `AGENTS.md`, `docs/building.md`: remotes are
  `origin` (Hari) and `upstream`; branches are `main` and `feature-development-local16`.
- `README.md` rewritten (every feature), `LICENSE`, `NOTICE`, `src-tauri/Cargo.toml` authors.

## 8. GitHub setup for `imnakul/hari`

Branches: `main` (release line; every push releases) and `feature-development-local16` (development
line). CI (`ci.yml`) runs on pushes to both and on pull requests.

Secrets (Settings → Secrets and variables → Actions), copied from the old repo:

| Secret | Used for |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Signs the desktop update (`latest.json`). Must be the key that matches the `pubkey` in `src-tauri/tauri.hari.conf.json`. |
| `HARI_KEYSTORE_BASE64`, `HARI_KEYSTORE_PASSWORD`, `HARI_KEY_ALIAS`, `HARI_KEY_PASSWORD` | Signs the Android APK. Keep the same keystore: Android refuses an update signed with another key. |
| `RELEASE_TOKEN` (optional) | A token that may push to `main`. Needed only if `main` gets branch protection; otherwise the workflow's own token pushes the version commit and tag. |

Other settings:

- **Actions → General → Workflow permissions: Read and write** (the version job pushes a commit and a tag).
- **Pages → Source: GitHub Actions**, and the `github-pages` environment must allow `main`.
- **Updates need a public repo.** The desktop updater and the phone download release files without
  signing in; on a private repo those requests fail. Either make `imnakul/hari` public, or keep it
  private and rely on the Pages mirror (on a free plan Pages needs a public repo too).

## 9. Versions and releases

**L-490.** Versions are `MAJOR.MINOR.BUILD`; Hari starts at **0.16.96** (the old line ended at
`0.16.0-local95`, so the build number simply continues).

- Every push to `main` raises BUILD: `0.16.96` → `0.16.97`.
- `#minor` anywhere in a pushed commit message raises MINOR and resets BUILD: `0.16.94` → `0.17.0`.
- `#major` raises MAJOR: `0.17.3` → `1.0.0`.
- Run the workflow by hand (Actions → Hari release → Run workflow) to pick `build`, `minor`, `major` or
  `none` (rebuild the current version), with optional release notes.
- `[skip release]` in the head commit message skips the release. Pushes that change only `docs/**` or
  `*.md` do not release.

Why not `0.16.0-93`: in semver a `-93` suffix is a pre-release and sorts *below* `0.16.0`, so the
desktop updater would treat newer builds as older, and each build would need a manual bump.

Android's `versionCode` must always grow: `MAJOR*1,000,000 + MINOR*10,000 + BUILD` (0.16.96 →
160096, above the last old build's 160095). Limits: MINOR ≤ 99, BUILD ≤ 9999
(`mobile/app.config.js`, tests in `mobile/tests/appConfig.test.ts`).

What the workflow (`.github/workflows/hari-release.yml`) does:

1. **version**: works out the level, runs `node scripts/bump-version.mjs --bump <level>` (updates
   `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `Cargo.lock`, `tauri.conf.json`),
   commits `chore(release): Hari <version> [skip ci]` as github-actions[bot], tags `hari-v<version>`
   and pushes (with a rebase retry if `main` moved).
2. **windows** and **android**: build that exact commit (signed NSIS installer + updater signature;
   signed APK `Hari_<version>_android.apk`).
3. **release**: GitHub release `hari-v<version>` with both files and `latest.json`, plus the Pages
   mirror.

Locally: `just next-version [build|minor|major]` prints the next version; `just bump <version>` sets
one; `just release` pushes `main`.

## 10. Known limitations

- Old installs must install Hari once by hand (§6); the phone must be paired again.
- The old `monocode.exe` folder and old data folders stay until removed by hand.
- Entries the old app wrote into other programs' config files are not Hari's files and keep the old
  name. Aside's `monocode-*` model keys are replaced on the next "Add models to Aside"; anything else
  can be removed in that program's settings.
- Remote host: `src-tauri/src/remote_ssh.rs` downloads the host from
  `github.com/imnakul/hari/releases/download/v<version>`. Hari's release workflow does not publish host
  archives yet, so remote sessions need the host built and installed by hand
  ([remote access](docs/remote-access.md#release-packaging)).
- macOS `Assets.car` still holds the old icon (§3.3). macOS and Linux are built from source only.
- Root `CHANGELOG.md` compare links point at upstream's tags, which `imnakul/hari` does not have.
- Chat messages, notes and memory files that mention the old name keep it (free text is never
  rewritten).

## 11. Verification (2026-12-07)

- `npx tsc --noEmit`: clean.
- `npx vitest run`: see `docs/changelog/CHANGELOG-06.md` entry for the numbers.
- `cargo check --workspace --all-targets`, `cargo test` for `legacy_import`: pass.
- `node --test scripts/bump-version.test.mjs scripts/release-channel.test.cjs`: pass.
- `node scripts/rebrand.mjs`: 0 files, 0 paths.
- `git grep -niI monocode`: only the files in §7.3.
- No tracked binary file contains `monocode`.

## Appendix: every renamed path

Renamed (git detected the move):

```text
docs/notes/monocode-post-power-loss-2026-10-02.md -> docs/notes/hari-post-power-loss-2026-10-02.md
docs/specs/mono-bar-inbox-clickup-interactive-plan.md -> docs/specs/sakha-bar-inbox-clickup-interactive-plan.md
mobile/modules/monocode-link/android/build.gradle -> mobile/modules/hari-link/android/build.gradle
mobile/modules/monocode-link/android/src/main/AndroidManifest.xml -> mobile/modules/hari-link/android/src/main/AndroidManifest.xml
mobile/modules/monocode-link/android/src/main/java/expo/modules/monocodelink/MonocodeLinkModule.kt -> mobile/modules/hari-link/android/src/main/java/expo/modules/harilink/HariLinkModule.kt
mobile/modules/monocode-link/ios/MonocodeLink.h -> mobile/modules/hari-link/ios/HariLink.h
mobile/modules/monocode-link/ios/MonocodeLink.podspec -> mobile/modules/hari-link/ios/HariLink.podspec
mobile/modules/monocode-link/ios/MonocodeLinkModule.swift -> mobile/modules/hari-link/ios/HariLinkModule.swift
mobile/modules/monocode-link/ios/NativeTranscriptView.swift -> mobile/modules/hari-link/ios/NativeTranscriptView.swift
mobile/modules/monocode-link/ios/Resources/transcript-artwork.json -> mobile/modules/hari-link/ios/Resources/transcript-artwork.json
mobile/modules/monocode-link/ios/ScrollEdgeEffects.swift -> mobile/modules/hari-link/ios/ScrollEdgeEffects.swift
mobile/modules/monocode-link/ios/TranscriptArtwork.swift -> mobile/modules/hari-link/ios/TranscriptArtwork.swift
mobile/modules/monocode-link/ios/TranscriptLayout.swift -> mobile/modules/hari-link/ios/TranscriptLayout.swift
mobile/modules/monocode-link/ios/TranscriptPresentation.swift -> mobile/modules/hari-link/ios/TranscriptPresentation.swift
mobile/modules/monocode-link/ios/TranscriptRowView.swift -> mobile/modules/hari-link/ios/TranscriptRowView.swift
mobile/modules/monocode-link/ios/TranscriptSession.swift -> mobile/modules/hari-link/ios/TranscriptSession.swift
mobile/modules/monocode-link/ios/TranscriptVisual.swift -> mobile/modules/hari-link/ios/TranscriptVisual.swift
mobile/modules/monocode-link/ios/TypingPostureView.swift -> mobile/modules/hari-link/ios/TypingPostureView.swift
mobile/src/app/(tabs)/monos.tsx -> mobile/src/app/(tabs)/sakhas.tsx
mobile/src/app/mono-new.tsx -> mobile/src/app/sakha-new.tsx
mobile/src/app/mono-profile/[monoId]/_layout.tsx -> mobile/src/app/sakha-profile/[sakhaId]/_layout.tsx
mobile/src/app/mono-profile/[monoId]/document.tsx -> mobile/src/app/sakha-profile/[sakhaId]/document.tsx
mobile/src/app/mono-profile/[monoId]/documents.tsx -> mobile/src/app/sakha-profile/[sakhaId]/documents.tsx
mobile/src/app/mono-profile/[monoId]/edit.tsx -> mobile/src/app/sakha-profile/[sakhaId]/edit.tsx
mobile/src/app/mono-profile/[monoId]/file.tsx -> mobile/src/app/sakha-profile/[sakhaId]/file.tsx
mobile/src/app/mono-profile/[monoId]/habit.tsx -> mobile/src/app/sakha-profile/[sakhaId]/habit.tsx
mobile/src/app/mono-profile/[monoId]/index.tsx -> mobile/src/app/sakha-profile/[sakhaId]/index.tsx
mobile/src/app/mono-profile/[monoId]/model.tsx -> mobile/src/app/sakha-profile/[sakhaId]/model.tsx
mobile/src/app/mono-profile/[monoId]/projects.tsx -> mobile/src/app/sakha-profile/[sakhaId]/projects.tsx
mobile/src/app/mono-profile/[monoId]/subsessions.tsx -> mobile/src/app/sakha-profile/[sakhaId]/subsessions.tsx
mobile/src/app/mono/[monoId].tsx -> mobile/src/app/sakha/[sakhaId].tsx
mobile/src/features/models/useMonoModel.ts -> mobile/src/features/models/useSakhaModel.ts
mobile/src/features/models/useMonoSubsessions.ts -> mobile/src/features/models/useSakhaSubsessions.ts
mobile/src/features/sessions/MonoCards.tsx -> mobile/src/features/sessions/SakhaCards.tsx
mobile/src/features/sessions/MonoMenu.tsx -> mobile/src/features/sessions/SakhaMenu.tsx
mobile/src/features/settings/monoOnly.ts -> mobile/src/features/settings/sakhaOnly.ts
mobile/src/features/workspace/MonoDocuments.tsx -> mobile/src/features/workspace/SakhaDocuments.tsx
mobile/src/features/workspace/MonoHome.tsx -> mobile/src/features/workspace/SakhaHome.tsx
mobile/src/features/workspace/monoLook.ts -> mobile/src/features/workspace/sakhaLook.ts
mobile/src/features/workspace/monoProfile.ts -> mobile/src/features/workspace/sakhaProfile.ts
public/monocode.png -> public/hari.png
mono-chat.html -> sakha-chat.html
src-tauri/src/codex_mono_store.rs -> src-tauri/src/codex_sakha_store.rs
src-tauri/src/mono.rs -> src-tauri/src/sakha.rs
src-tauri/src/mono_chat.rs -> src-tauri/src/sakha_chat.rs
src-tauri/src/mono_chat/menu_bar.rs -> src-tauri/src/sakha_chat/menu_bar.rs
src-tauri/src/mono_transcript.rs -> src-tauri/src/sakha_transcript.rs
src/app/hooks/useFloatingMono.test.ts -> src/app/hooks/useFloatingSakha.test.ts
src/app/hooks/useFloatingMono.ts -> src/app/hooks/useFloatingSakha.ts
src/app/hooks/useMonoHabits.test.ts -> src/app/hooks/useSakhaHabits.test.ts
src/app/hooks/useMonoHabits.ts -> src/app/hooks/useSakhaHabits.ts
src/app/shell/MonoRailSection.test.ts -> src/app/shell/SakhaRailSection.test.ts
src/app/shell/MonoRailSection.tsx -> src/app/shell/SakhaRailSection.tsx
src/debugMonoScroll.ts -> src/debugSakhaScroll.ts
src/features/projects/ui/SearchableProjectPickerMonos.test.ts -> src/features/projects/ui/SearchableProjectPickerSakhas.test.ts
src/features/monos/floatingMain.test.ts -> src/features/sakhas/floatingMain.test.ts
src/features/monos/floatingMain.tsx -> src/features/sakhas/floatingMain.tsx
src/features/monos/hooks/useMonoTranscript.test.ts -> src/features/sakhas/hooks/useSakhaTranscript.test.ts
src/features/monos/hooks/useMonoTranscript.ts -> src/features/sakhas/hooks/useSakhaTranscript.ts
src/features/monos/model/floatingMono.test.ts -> src/features/sakhas/model/floatingSakha.test.ts
src/features/monos/model/floatingMono.ts -> src/features/sakhas/model/floatingSakha.ts
src/features/monos/model/mono.test.ts -> src/features/sakhas/model/sakha.test.ts
src/features/monos/model/mono.ts -> src/features/sakhas/model/sakha.ts
src/features/monos/model/monoActivity.test.ts -> src/features/sakhas/model/sakhaActivity.test.ts
src/features/monos/model/monoActivity.ts -> src/features/sakhas/model/sakhaActivity.ts
src/features/monos/model/monoBackground.test.ts -> src/features/sakhas/model/sakhaBackground.test.ts
src/features/monos/model/monoBackground.ts -> src/features/sakhas/model/sakhaBackground.ts
src/features/monos/model/monoCards.ts -> src/features/sakhas/model/sakhaCards.ts
src/features/monos/model/monoCompletionBatches.test.ts -> src/features/sakhas/model/sakhaCompletionBatches.test.ts
src/features/monos/model/monoConversation.test.ts -> src/features/sakhas/model/sakhaConversation.test.ts
src/features/monos/model/monoConversation.ts -> src/features/sakhas/model/sakhaConversation.ts
src/features/monos/model/monoFiles.test.ts -> src/features/sakhas/model/sakhaFiles.test.ts
src/features/monos/model/monoFiles.ts -> src/features/sakhas/model/sakhaFiles.ts
src/features/monos/model/monoHabits.test.ts -> src/features/sakhas/model/sakhaHabits.test.ts
src/features/monos/model/monoHabits.ts -> src/features/sakhas/model/sakhaHabits.ts
src/features/monos/model/monoMemory.test.ts -> src/features/sakhas/model/sakhaMemory.test.ts
src/features/monos/model/monoMemory.ts -> src/features/sakhas/model/sakhaMemory.ts
src/features/monos/model/monoMessaging.test.ts -> src/features/sakhas/model/sakhaMessaging.test.ts
src/features/monos/model/monoMessaging.ts -> src/features/sakhas/model/sakhaMessaging.ts
src/features/monos/model/monoReaction.test.ts -> src/features/sakhas/model/sakhaReaction.test.ts
src/features/monos/model/monoReaction.ts -> src/features/sakhas/model/sakhaReaction.ts
src/features/monos/model/monoRotation.test.ts -> src/features/sakhas/model/sakhaRotation.test.ts
src/features/monos/model/monoRotation.ts -> src/features/sakhas/model/sakhaRotation.ts
src/features/monos/model/monoSessionCompletion.test.ts -> src/features/sakhas/model/sakhaSessionCompletion.test.ts
src/features/monos/model/monoSessionCompletion.ts -> src/features/sakhas/model/sakhaSessionCompletion.ts
src/features/monos/model/monoSpawnedSessions.test.ts -> src/features/sakhas/model/sakhaSpawnedSessions.test.ts
src/features/monos/model/monoSpawnedSessions.ts -> src/features/sakhas/model/sakhaSpawnedSessions.ts
src/features/monos/model/monoUsageLimit.test.ts -> src/features/sakhas/model/sakhaUsageLimit.test.ts
src/features/monos/model/monoUsageLimit.ts -> src/features/sakhas/model/sakhaUsageLimit.ts
src/features/monos/model/monoWorkspace.test.ts -> src/features/sakhas/model/sakhaWorkspace.test.ts
src/features/monos/model/monoWorkspace.ts -> src/features/sakhas/model/sakhaWorkspace.ts
src/features/monos/ui/ConfirmReset.tsx -> src/features/sakhas/ui/ConfirmReset.tsx
src/features/monos/ui/FloatingMonoChat.motion.test.ts -> src/features/sakhas/ui/FloatingSakhaChat.motion.test.ts
src/features/monos/ui/FloatingMonoChat.test.ts -> src/features/sakhas/ui/FloatingSakhaChat.test.ts
src/features/monos/ui/FloatingMonoChat.tsx -> src/features/sakhas/ui/FloatingSakhaChat.tsx
src/features/monos/ui/HabitPage.tsx -> src/features/sakhas/ui/HabitPage.tsx
src/features/monos/ui/HabitRow.test.ts -> src/features/sakhas/ui/HabitRow.test.ts
src/features/monos/ui/HabitsList.test.ts -> src/features/sakhas/ui/HabitsList.test.ts
src/features/monos/ui/LaunchedSessionCard.tsx -> src/features/sakhas/ui/LaunchedSessionCard.tsx
src/features/monos/ui/NewHabitPage.tsx -> src/features/sakhas/ui/NewHabitPage.tsx
src/features/monos/ui/PanelStack.test.ts -> src/features/sakhas/ui/PanelStack.test.ts
src/features/monos/ui/PanelStack.tsx -> src/features/sakhas/ui/PanelStack.tsx
src/features/monos/ui/MonoActivityView.test.ts -> src/features/sakhas/ui/SakhaActivityView.test.ts
src/features/monos/ui/MonoActivityView.tsx -> src/features/sakhas/ui/SakhaActivityView.tsx
src/features/monos/ui/MonoChangesView.test.ts -> src/features/sakhas/ui/SakhaChangesView.test.ts
src/features/monos/ui/MonoChangesView.tsx -> src/features/sakhas/ui/SakhaChangesView.tsx
src/features/monos/ui/MonoComposer.ime.test.ts -> src/features/sakhas/ui/SakhaComposer.ime.test.ts
src/features/monos/ui/MonoComposer.test.ts -> src/features/sakhas/ui/SakhaComposer.test.ts
src/features/monos/ui/MonoComposer.tsx -> src/features/sakhas/ui/SakhaComposer.tsx
src/features/monos/ui/MonoComposerFileDrop.test.ts -> src/features/sakhas/ui/SakhaComposerFileDrop.test.ts
src/features/monos/ui/MonoFilePages.test.ts -> src/features/sakhas/ui/SakhaFilePages.test.ts
src/features/monos/ui/MonoFilePages.tsx -> src/features/sakhas/ui/SakhaFilePages.tsx
src/features/monos/ui/MonoHabits.tsx -> src/features/sakhas/ui/SakhaHabits.tsx
src/features/monos/ui/MonoHeader.tsx -> src/features/sakhas/ui/SakhaHeader.tsx
src/features/monos/ui/MonoIntro.test.ts -> src/features/sakhas/ui/SakhaIntro.test.ts
src/features/monos/ui/MonoIntro.tsx -> src/features/sakhas/ui/SakhaIntro.tsx
src/features/monos/ui/MonoMemoryPage.test.ts -> src/features/sakhas/ui/SakhaMemoryPage.test.ts
src/features/monos/ui/MonoOverview.test.ts -> src/features/sakhas/ui/SakhaOverview.test.ts
src/features/monos/ui/MonoOverview.tsx -> src/features/sakhas/ui/SakhaOverview.tsx
src/features/monos/ui/MonoProjectCommit.tsx -> src/features/sakhas/ui/SakhaProjectCommit.tsx
src/features/monos/ui/MonoProjects.tsx -> src/features/sakhas/ui/SakhaProjects.tsx
src/features/monos/ui/MonoRailMascot.tsx -> src/features/sakhas/ui/SakhaRailMascot.tsx
src/features/monos/ui/MonoSessionList.test.ts -> src/features/sakhas/ui/SakhaSessionList.test.ts
src/features/monos/ui/MonoSessionList.tsx -> src/features/sakhas/ui/SakhaSessionList.tsx
src/features/monos/ui/MonoSettingsDialog.test.ts -> src/features/sakhas/ui/SakhaSettingsDialog.test.ts
src/features/monos/ui/MonoSettingsDialog.tsx -> src/features/sakhas/ui/SakhaSettingsDialog.tsx
src/features/monos/ui/MonoSidebar.test.ts -> src/features/sakhas/ui/SakhaSidebar.test.ts
src/features/monos/ui/MonoSidebar.tsx -> src/features/sakhas/ui/SakhaSidebar.tsx
src/features/monos/ui/MonoStatus.tsx -> src/features/sakhas/ui/SakhaStatus.tsx
src/features/monos/ui/MonoUsageLimitNotice.test.ts -> src/features/sakhas/ui/SakhaUsageLimitNotice.test.ts
src/features/monos/ui/MonoUsageLimitNotice.tsx -> src/features/sakhas/ui/SakhaUsageLimitNotice.tsx
src/features/monos/ui/monoPanelParts.tsx -> src/features/sakhas/ui/sakhaPanelParts.tsx
src/features/sessions/data/monoSessionStore.test.ts -> src/features/sessions/data/sakhaSessionStore.test.ts
src/features/sessions/model/monocodeToolCall.ts -> src/features/sessions/model/hariToolCall.ts
src/features/sessions/model/monoWorkStatus.test.ts -> src/features/sessions/model/sakhaWorkStatus.test.ts
src/features/sessions/model/monoWorkStatus.ts -> src/features/sessions/model/sakhaWorkStatus.ts
src/features/sessions/ui/MonocodeSparkles.tsx -> src/features/sessions/ui/HariSparkles.tsx
src/features/sessions/ui/MonoWorkTicker.test.ts -> src/features/sessions/ui/SakhaWorkTicker.test.ts
src/features/sessions/ui/MonoWorkTicker.tsx -> src/features/sessions/ui/SakhaWorkTicker.tsx
src/features/zen/ui/ZenMonos.tsx -> src/features/zen/ui/ZenSakhas.tsx
```

Moved and changed enough that git shows a delete and an add:

```text
mobile/modules/monocode-link/expo-module.config.json -> mobile/modules/hari-link/expo-module.config.json
mobile/src/app/mono-profile/[monoId]/model-options.tsx -> mobile/src/app/sakha-profile/[sakhaId]/model-options.tsx
mobile/src/features/workspace/monoAccent.ts -> mobile/src/features/workspace/sakhaAccent.ts
mobile/src/features/workspace/monoSeen.ts -> mobile/src/features/workspace/sakhaSeen.ts
mobile/src/features/workspace/newMono.ts -> mobile/src/features/workspace/newSakha.ts
src/features/monos/model/monoMigration.test.ts -> src/features/sakhas/model/sakhaMigration.test.ts
src/features/monos/model/monoRoster.test.ts -> src/features/sakhas/model/sakhaRoster.test.ts
src/features/sessions/model/monocodeToolCall.test.ts -> src/features/sessions/model/hariToolCall.test.ts
```

Deleted: `.github/workflows/release.yml` and the upstream phone pictures listed in §3.3.
New: `scripts/rebrand.mjs`, `scripts/bump-version.test.mjs`, `src-tauri/src/legacy_import.rs`,
`src/platform/legacy/legacyNames.ts`, `legacyNames.test.ts`, `importLegacyStorage.ts`, this file.
