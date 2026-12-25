# Fork (L-429): every day-to-day command for mono-clone in one place.
# Run `just` to list them. Recipes run in Windows PowerShell (this fork is built on Windows).
#
# Settings you can override with environment variables:
#   PHONE       adb device to use (empty = the only one connected)
#   PC_IP       this PC's address on the home network (for Wi-Fi Metro)
#   METRO_PORT  port Metro listens on for Hari Dev
# In PowerShell: `$env:PHONE = "192.168.1.11:40121"; just phone-open`.

set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

phone := env("PHONE", "")
pc_ip := env("PC_IP", "192.168.1.7")
metro_port := env("METRO_PORT", "8082")

adb := if phone == "" { "adb" } else { "adb -s " + phone }
dev_package := "com.hardbeat920.monocodemobile.dev"
release_package := "com.hardbeat920.monocodemobile"
fork_remote := "nakul-fork"
fork_repo := "imnakul/hari---Multiagent-Harness-with-Task-Session-Manager"

# List every command
default:
    @just --list --unsorted

# ─── Setup ───────────────────────────────────────────────────────────

# Install desktop and Hari dependencies
[group('setup')]
install:
    npm install
    npm install --prefix mobile

# ─── Desktop (MonoCode / Hari for Windows) ──────────────────────────

# Run the desktop app with hot reload (data shared with the installed app)
[group('desktop')]
app:
    npm run tauri dev

# Run the desktop app as "MonoCode Dev" with its own data, beside the installed one
[group('desktop')]
app-dev:
    npm run tauri:dev-profile

# Run the desktop app without file watching (stable channel config)
[group('desktop')]
app-stable:
    npm run tauri:stable

# Only the web UI in a browser (Vite), no Tauri
[group('desktop')]
web:
    npm run dev

# Build the Windows installer (NSIS, Hari branding) locally
[group('desktop')]
build-windows:
    npm run build:windows

# Build the web UI only (tsc + vite)
[group('desktop')]
build-web:
    npm run build

# Build the remote host bundle
[group('desktop')]
host-build:
    npm run host:build

# ─── Desktop checks ──────────────────────────────────────────────────

# Typecheck the desktop app
[group('desktop checks')]
typecheck:
    npx tsc --noEmit

# Run all desktop tests, or only the given files/folders
[group('desktop checks')]
test *paths:
    npx vitest run {{paths}}

# Desktop tests in watch mode
[group('desktop checks')]
test-watch *paths:
    npx vitest {{paths}}

# Rust: cargo check (fast compile check)
[group('desktop checks')]
rust-check:
    cargo check

# Rust tests, optionally filtered by name (e.g. `just rust-test project_logo`)
[group('desktop checks')]
rust-test filter="":
    cargo test {{filter}}

# Rust format check, clippy and tests (slow)
[group('desktop checks')]
rust-strict:
    npm run check:rust

# Required after every upstream merge (Tauri window types, L-218)
[group('desktop checks')]
window-args:
    npx vitest run src/platform/tauri/windowArgs.test.ts

# Typecheck plus desktop tests
[group('desktop checks')]
check: typecheck test

# ─── Hari on the phone: Metro and builds ────────────────────────────

# Start Metro for Hari Dev (port METRO_PORT, dev variant)
[group('hari')]
[working-directory("mobile")]
metro:
    $env:APP_VARIANT = "dev"; npx expo start --dev-client --port {{metro_port}}

# Start Metro with a cleared cache (after config or dependency changes)
[group('hari')]
[working-directory("mobile")]
metro-clear:
    $env:APP_VARIANT = "dev"; npx expo start --dev-client --port {{metro_port}} --clear

# Is Metro running and reachable over Wi-Fi?
[group('hari')]
[script("powershell.exe", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File")]
[extension(".ps1")]
metro-status:
    $local = curl.exe -s -m 3 http://localhost:{{metro_port}}/status
    if ($local -eq "packager-status:running") { "Metro is running on {{metro_port}}" } else { "Metro is not running on {{metro_port}} (start it with: just metro)" }
    $lan = curl.exe -s -m 3 http://{{pc_ip}}:{{metro_port}}/status
    if ($lan -eq "packager-status:running") { "Phone can use Wi-Fi: http://{{pc_ip}}:{{metro_port}}" } else { "Not reachable at {{pc_ip}}:{{metro_port}} (Metro off, firewall, or wrong PC_IP)" }

# Build and install Hari Dev on the phone (after native, plugin or app.config.js changes)
[group('hari')]
[working-directory("mobile")]
hari-dev-build *args:
    npm run android:dev -- {{args}}

# Build the Rust library Hari links (Android)
[group('hari')]
[working-directory("mobile")]
hari-native:
    npm run native:android

# ─── Hari checks ─────────────────────────────────────────────────────

# Typecheck Hari
[group('hari checks')]
[working-directory("mobile")]
m-typecheck:
    npx tsc --noEmit

# Lint Hari
[group('hari checks')]
[working-directory("mobile")]
m-lint:
    npm run lint

# Run Hari tests, or only the given files
[group('hari checks')]
[working-directory("mobile")]
m-test *paths:
    npx vitest run {{paths}}

# Typecheck, lint and test Hari
[group('hari checks')]
m-check: m-typecheck m-lint m-test

# Check Hari's Expo dependencies and config
[group('hari checks')]
[working-directory("mobile")]
m-doctor:
    npx expo-doctor

# ─── Phone over adb ──────────────────────────────────────────────────

# List connected phones
[group('phone')]
phone-devices:
    adb devices -l

# Pair over Wi-Fi once (Developer options → Wireless debugging → Pair with code)
[group('phone')]
phone-pair host_port code:
    adb pair {{host_port}} {{code}}

# Connect over Wi-Fi (the IP:port shown under Wireless debugging; it changes)
[group('phone')]
phone-connect host_port:
    adb connect {{host_port}}

# Find phones advertising Wireless debugging on the network
[group('phone')]
phone-find:
    adb mdns services

# Forward Metro to the phone (needed again whenever adb reconnects)
[group('phone')]
phone-reverse:
    {{adb}} reverse tcp:8081 tcp:{{metro_port}}
    {{adb}} reverse tcp:{{metro_port}} tcp:{{metro_port}}
    {{adb}} reverse --list

# Open Hari Dev straight into Metro over adb
[group('phone')]
phone-open:
    {{adb}} shell am start -a android.intent.action.VIEW -d "'exp+monocode-mobile://expo-development-client/?url=http%3A%2F%2Flocalhost%3A{{metro_port}}'" {{dev_package}}

# Open Hari Dev into Metro over Wi-Fi (no adb reverse needed)
[group('phone')]
phone-open-wifi:
    {{adb}} shell am start -a android.intent.action.VIEW -d "'exp+monocode-mobile://expo-development-client/?url=http%3A%2F%2F{{pc_ip}}%3A{{metro_port}}'" {{dev_package}}

# Fix a blank Hari Dev: forward Metro, close the app, open it again
[group('phone')]
phone-fix: metro-status phone-reverse phone-stop phone-open

# Close Hari Dev
[group('phone')]
phone-stop:
    {{adb}} shell am force-stop {{dev_package}}

# Close the release Hari app
[group('phone')]
phone-stop-hari:
    {{adb}} shell am force-stop {{release_package}}

# Show the React Native dev menu in Hari Dev
[group('phone')]
phone-menu:
    {{adb}} shell input keyevent 82

# Follow Hari Dev's JavaScript logs
[group('phone')]
phone-logs:
    {{adb}} logcat -v time -s ReactNativeJS:V ReactNative:V

# Follow crashes and errors only
[group('phone')]
phone-crashes:
    {{adb}} logcat -v time '*:E' AndroidRuntime:E ReactNativeJS:V

# Clear the phone's log buffer
[group('phone')]
phone-logs-clear:
    {{adb}} logcat -c

# Save a phone screenshot to the given file
[group('phone')]
phone-screenshot file="phone.png":
    {{adb}} shell screencap -p /sdcard/hari-screenshot.png
    {{adb}} pull /sdcard/hari-screenshot.png {{file}}
    {{adb}} shell rm /sdcard/hari-screenshot.png

# Install an APK on the phone (keeps the app's data)
[group('phone')]
phone-install apk:
    {{adb}} install -r {{apk}}

# Remove Hari Dev and its data from the phone
[group('phone')]
[confirm('Remove Hari Dev and its data from the phone?')]
phone-uninstall-dev:
    {{adb}} uninstall {{dev_package}}

# Versions of Hari and Hari Dev installed on the phone
[group('phone')]
phone-versions:
    @"Hari:     " + (({{adb}} shell dumpsys package {{release_package}} | Select-String versionName | Select-Object -First 1) -replace '\s+', ' ')
    @"Hari Dev: " + (({{adb}} shell dumpsys package {{dev_package}} | Select-String versionName | Select-Object -First 1) -replace '\s+', ' ')

# ─── Code search ─────────────────────────────────────────────────────

# Re-index GitNexus code search now (keeps concept search when the index has it; 0 = no node limit, this repo is over 50,000)
[group('code search')]
index:
    @$extra = @(); if ((Get-Content .gitnexus/meta.json -Raw) -match '"embeddings"\s*:\s*[1-9]') { $extra = @('--embeddings', '0') }; node .gitnexus/run.cjs analyze --index-only @extra; if ($LASTEXITCODE) { throw "Indexing failed." }

# ─── Release ─────────────────────────────────────────────────────────

# Show the current app version
[group('release')]
version:
    @node -p "require('./package.json').version"

# Set the version in all five version files (e.g. `just bump 0.16.2-local11`); local runs 10 to 99
[group('release')]
[script("node")]
[extension(".mjs")]
bump new:
    import { readFileSync, writeFileSync } from "node:fs";
    const next = "{{new}}";
    if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(next)) throw new Error(`Not a version: ${next}`);
    const old = JSON.parse(readFileSync("package.json", "utf8")).version;
    // Fork: both updaters must see the new version as newer. The desktop updater
    // follows SemVer, where "local100" sorts before "local99" (letters compare as
    // text), and the phone's build number only fits local0 to local99.
    const { createRequire } = await import("node:module");
    const { versionCode } = createRequire(`${process.cwd()}/package.json`)("./mobile/app.config.js");
    const parts = (v) => {
      const [core, pre] = v.split(/-(.*)/s);
      return { core: core.split(".").map(Number), pre: pre ? pre.split(".") : [] };
    };
    const ident = (a, b) => {
      const na = /^\d+$/.test(a), nb = /^\d+$/.test(b);
      if (na && nb) return Number(a) - Number(b);
      if (na !== nb) return na ? -1 : 1;
      return a < b ? -1 : a > b ? 1 : 0;
    };
    const semverCompare = (a, b) => {
      const x = parts(a), y = parts(b);
      for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
      if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
      for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
        const c = ident(x.pre[i], y.pre[i]);
        if (c) return c;
      }
      return x.pre.length - y.pre.length;
    };
    if (semverCompare(next, old) <= 0)
      throw new Error(`${next} is not newer than ${old} for the desktop updater (SemVer). Raise the patch and start at local10, e.g. 0.16.2-local10.`);
    const oldCode = (() => { try { return versionCode(old); } catch { return 0; } })();
    if (versionCode(next) <= oldCode)
      throw new Error(`${next} doesn't raise the phone build number above ${old}.`);
    for (const file of ["package.json", "package-lock.json", "Cargo.toml", "Cargo.lock", "src-tauri/tauri.conf.json"]) {
      const text = readFileSync(file, "utf8");
      if (!text.includes(old)) throw new Error(`${old} not found in ${file}`);
      writeFileSync(file, text.split(old).join(next));
    }
    console.log(`${old} -> ${next}. Add a changelog entry, commit, then: just release`);

# Tag the current version and push the branch and tag (starts the Hari release build)
[group('release')]
[confirm('Push the branch and tag this version to start a release?')]
[script("powershell.exe", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File")]
[extension(".ps1")]
release:
    $ErrorActionPreference = "Stop"
    if (git status --porcelain) { throw "Commit your changes first." }
    $version = node -p "require('./package.json').version"
    $branch = git branch --show-current
    git tag "hari-v$version"
    if ($LASTEXITCODE -ne 0) { throw "Tag hari-v$version already exists." }
    git push {{fork_remote}} $branch "hari-v$version"
    "Started the release of $version. Follow it with: just release-status"

# Show the latest release builds and releases
[group('release')]
release-status:
    gh run list -R {{fork_repo}} -w "Hari release" -L 3
    gh release list -R {{fork_repo}} -L 3

# ─── Backups ─────────────────────────────────────────────────────────

# Safe copy of MonoCode's databases to a folder (or MONOCODE_BACKUP_DIR); keeps the newest 7
[group('backup')]
[script("node", "--no-warnings")]
[extension(".mjs")]
backup-db dest=env("MONOCODE_BACKUP_DIR", ""):
    import { DatabaseSync, backup } from "node:sqlite";
    import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
    import { join } from "node:path";
    const dest = String.raw`{{dest}}`;
    if (!dest) throw new Error("Give a folder: just backup-db D:\\Backups\\MonoCode (or set MONOCODE_BACKUP_DIR)");
    const source = join(process.env.APPDATA, "com.monocode.desktop");
    const pad = (n) => String(n).padStart(2, "0");
    const now = new Date();
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
    const folder = join(dest, stamp);
    mkdirSync(folder, { recursive: true });
    for (const name of ["monocode.db", "activity.db"]) {
      const from = join(source, name);
      if (!existsSync(from)) continue;
      // SQLite's online backup: a consistent copy even while MonoCode writes (WAL mode).
      const db = new DatabaseSync(from, { readOnly: true });
      try {
        await backup(db, join(folder, name));
      } finally {
        db.close();
      }
      console.log(`${name}: ${(statSync(join(folder, name)).size / 1048576).toFixed(1)} MB`);
    }
    const copies = readdirSync(dest).filter((n) => /^\d{4}-\d{2}-\d{2}_\d{4}$/.test(n)).sort();
    for (const old of copies.slice(0, -7)) rmSync(join(dest, old), { recursive: true, force: true });
    console.log(`Saved to ${folder} (${Math.min(copies.length, 7)} copies kept)`);

# Save MonoCode's config to the private config-backups repo (chezmoi) and push it
[group('backup')]
[confirm('Add MonoCode config changes to config-backups and push to GitHub?')]
[script("powershell.exe", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File")]
[extension(".ps1")]
backup-config:
    $ErrorActionPreference = "Stop"
    # winget tools (chezmoi) live on the user PATH, which a MonoCode terminal may not have.
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
    $base = Join-Path $env:APPDATA "com.monocode.desktop"
    $account = Get-ChildItem (Join-Path $base "provider-accounts\claude") -Directory | Select-Object -First 1
    # Sign-in files are never added: .credentials.json, .claude.json, Codex auth.json, aside-link.json, mobile-access.json.
    $paths = @(
      "CLAUDE.md", "settings.json", "settings.local.json", "memory", "session-backups" | ForEach-Object { Join-Path $account.FullName $_ }
    ) + (Get-ChildItem (Join-Path $account.FullName "skills") -Directory | Where-Object Name -ne ".trash" | ForEach-Object FullName) + (
      "monos", "share-settings.json", "phone-apps.json", "phone-minimal.json", "share-bar.json", "wallpaper", "backgrounds", "project-logos", "note-assets" | ForEach-Object { Join-Path $base $_ }
    )
    foreach ($path in $paths) { if (Test-Path $path) { chezmoi add $path } }
    $repo = chezmoi source-path
    git -C $repo add -A
    if (-not (git -C $repo status --porcelain)) { "Nothing changed."; exit 0 }
    git -C $repo commit -q -m "Update MonoCode config $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
    git -C $repo push -q origin HEAD
    "Pushed: $(git -C $repo log --oneline -1)"

# ─── Maintenance ─────────────────────────────────────────────────────

# Free disk space by deleting Rust build output (next build is slow)
[group('maintenance')]
[confirm('Delete the Rust target folder? The next build will take a while.')]
clean-rust:
    cargo clean

# Which process is using a port (default: Metro's)
[group('maintenance')]
port port=metro_port:
    @$lines = netstat -ano | Select-String ":{{port}} .*LISTENING"; if ($lines) { $lines; $owner = ($lines[0] -split '\s+')[-1]; Get-Process -Id $owner | Select-Object Id, ProcessName, Path } else { "Nothing listening on {{port}}" }
