<p align="center">
  <img src="public/hari.png" alt="Hari" width="88" />
</p>

<h1 align="center">Hari</h1>

<p align="center">
  <strong>One workspace for all your coding agents: chats, tasks, sessions, notes, a browser, a whiteboard and your phone.</strong>
</p>

<p align="center">
  <a href="https://github.com/imnakul/hari/releases/latest">Download</a> ·
  <a href="#features">Features</a> ·
  <a href="docs/building.md">Build from source</a> ·
  <a href="docs/LOCAL-FEATURES.md">Full feature register</a>
</p>

Hari is a desktop app (Windows first, also builds on Linux and macOS) and an Android companion app.
It drives the coding-agent CLIs you already use with your own subscriptions: **Claude Code, Codex,
Cursor, Grok Build, OpenCode, Antigravity, Cline, Pi, omp, fx, Hermes Agent, Devin and Command Code**.
If a CLI is installed and logged in, Hari can run it. Hari does not sell tokens and has no account of its own.

Around those chats sits a full workspace: a Task Manager and Session Manager, Notes, Sakhas (agents that
work across projects), Automations, an Inbox for GitHub/GitLab/Jira/Linear/ClickUp/Azure DevOps, a
built-in Browser, a Whiteboard, an Activity log, MCP and Skills managers, and a phone app that shares,
controls and continues everything from your pocket.

## Install

| Platform | Download |
| --- | --- |
| Windows, x86_64 | [Installer (`Hari_<version>_x64-setup.exe`)](https://github.com/imnakul/hari/releases/latest) |
| Android | [APK (`Hari_<version>_android.apk`)](https://github.com/imnakul/hari/releases/latest) |
| Linux / macOS | [Build from source](docs/building.md) ([Linux dependencies](docs/install.md)) |

Install and sign in to at least one supported agent CLI first ([provider setup](docs/providers.md)).
On Windows, run the installer; the app updates itself from the releases on this repo. On Android,
install the APK, then pair it from the desktop (**Settings → Mobile → Pair device**).

Coming from the earlier build of this app? Hari copies your chats, tasks, notes, settings, saved
sign-ins and app storage on its first launch. Nothing old is changed or deleted.
See [the migration record](monocode2harimigration.md#5-your-data-the-one-time-importer).

## Features

The list below groups everything Hari has. Each `L-` number is a row in
[`docs/LOCAL-FEATURES.md`](docs/LOCAL-FEATURES.md), which records how it works, its tests and its
history (L-01 to L-491).

### Agents and providers

- Thirteen agent CLIs in one app, each with its own model list, effort and permission modes:
  Claude Code, Codex, Cursor, Grok Build, OpenCode, Antigravity (`agy acp`, L-431), Cline (L-04),
  Pi, omp, fx, Hermes Agent, Devin and Command Code (headless, every CLI model, plan locks and
  Free pills, usage, L-255, L-258, L-259, L-296).
- **Interactive Claude**: run Claude Code's real terminal UI under Hari, with prompt delivery
  checks, native dialogs answered from the app, auto-compaction status, background tasks, PDF and
  image attachments, the task list, reasoning display and Tasks/Operator (L-82, L-104–L-115, L-265,
  L-266, L-270, L-365, L-441, L-467).
- Local, Remote and Cloud modes for new chats; Claude Remote Control as a one-icon toggle
  (L-62, L-63, L-67, L-68).
- **Several accounts per provider** (Claude, Codex, Devin): pick the account in the model picker,
  continue a chat on another account, and see every account's usage at once (L-85, L-92, L-96, L-102,
  L-196, L-368). A starred **Default account** is used for new chats and model lists, and **Sign in
  again** replaces an account's login (L-481).
- Model picker: free and locked models, one-click provider switch, the newest model always listed,
  live catalogs (L-33, L-205, L-211, L-263, L-455).
- Real reasons when a provider is missing or a model list fails, with a retry hint; a light provider
  check at start-up (L-18, L-32, L-73).
- Import existing CLI history (Claude, Codex, OpenCode, Z Code, Antigravity, Cline) and resume it
  (L-16, L-61, L-64, L-71, L-81). A chat whose history the provider deleted can still be continued
  (L-484).
- Per-chat "Allow for this chat" approvals that never fire on their own in Plan mode or after Stop
  (L-20, L-21); model and permission changes apply to a running Claude chat (L-22).
- Codex MCP forms with validation (L-23); Codex `code-mode-host` handled on Windows.

### Chats

- **Queue and Steer**: while a chat is busy, Stop stays visible and Send becomes Queue or Steer;
  queued messages and attachments survive a restart; held queues never send by themselves
  (L-01, L-05, L-06, L-29, L-50, L-120).
- **Sidechat**: a side conversation that carries the chat's context; **Branch/Fork** with the
  provider's own fork; **Second opinion** and **Handoff** to another model; linked chats nest under
  their parent (L-25, L-26, L-76, L-79, L-88, L-165, L-173, L-188, L-200).
- **Session overview** panel per chat: AI summary, Notes and Tasks tabs, labels and metadata
  (L-181, L-190–L-193, L-219, L-232, L-436–L-438, L-446, L-456, L-457, L-459).
- **Tasks mode, Send as task and Go on**: turn a chat into a task list the agent works through
  (L-437, L-439, L-440, L-451, L-466).
- **Visual answers**: cards, tables, charts, checklists, tabs, API endpoints, trees and timelines drawn
  from the agent's OpenUI blocks (L-478).
- Bookmarked blocks and a pinned strip above the composer (L-442, L-453, L-460).
- Attachments: paste, drag a sent chip onto any composer, placeholder chips while files load, image
  viewer, kept file names, storage page (L-134, L-260, L-261, L-273, L-375, L-435).
- Saved prompts with pinning and a `#` picker; Improve prompt with a helper-model chain; prompt recall
  per chat (L-60, L-180, L-231, L-262, L-269).
- Context meter with the provider's own numbers; token and cost figures per turn and per chat;
  output speed pill (L-11, L-12, L-24, L-54).
- Markdown: table actions (Add to Note, Add Draft to Sessions, Copy), code wrap toggle, copy a single
  block, link cards and hover previews, local media paths rendered inline (L-47, L-78, L-87, L-118,
  L-119, L-197, L-212, L-217, L-224, L-228, L-229, L-401).
- Markdown edit gestures in the composer (L-182); chat terminal button (L-233); embedded chats stay
  open (L-404).
- **Chats** without a project: a lazy scratch folder deleted with the chat (L-469, L-471, L-472).

### Workspace and layout

- Projects with Git worktrees, split panes, a tab strip that fades at hidden edges, and a repository
  switcher with colours for multi-repo folders (L-35, L-370, L-372, L-377, L-385).
- **Focus mode**: chats as resizable bordered panes, drag cards in from the sidebar, group tabs by
  project with status, reorder and close tabs (L-123, L-128, L-141–L-147, L-151–L-153, L-158,
  L-159, L-176, L-177).
- **Zen mode**: a calm full-window chat with its own Settings button and a Phone tab (L-230, L-256,
  L-264, L-432).
- Inset layout with project slots, a Views list (Settings, Session Manager, more), foldable sidebar
  sections, list/grid views and a Working dock with run status (L-131, L-132, L-148, L-150, L-378,
  L-454, L-470–L-472).
- **Working row and panel**: one sidebar row as soon as an agent works, opening a panel with
  Working, Done and Completed columns (L-482, L-485).
- Minimal mode (L-318); rounded window corners (L-434); Windows menu bar with Toggle Menu Bar (L-02).
- Files and sessions open in the current tab or a new one, your choice (L-45); files outside the
  project open from related projects (L-369).

### Task Manager, Session Manager and Notes

- **Task Manager**: Personal and project tasks with five statuses, List/Table/Board views, Focus day,
  week strip, carry-over, archive, subtasks, timeline (L-41, L-42, L-56, L-70, L-243, L-373).
- **Session Manager**: run cards that survive restarts in Draft / In progress / Needs attention /
  Done, and drafts you prepare before sending (L-43, L-44, L-58, L-465).
- **Quick Composer**: a global shortcut (Ctrl+Shift+Space) opens one composer for a Task or a
  Session from anywhere (L-46, L-57, L-110, L-198).
- **Notes** with pasted images and the shared editor (L-89, L-90, L-94, L-193).

### Sakhas and Automations

- **Sakhas**: agents that work across your projects, keep a memory, run scheduled habits, and keep
  your to-dos in Tasks; interactive Sakha sessions, Stop / Send now and an always-visible reply bar
  (L-72, L-201, L-210, L-379, L-382, L-386).
- **Automations**: time triggers with an Advanced cron editor, Operator mode per automation,
  resizable list (L-65, L-66, L-86, L-331).
- `/operator`: let an agent open sessions and manage worktrees and notes ([agent access](docs/agent-access.md)).

### Integrations

- **Inbox**: GitHub (issues, PRs, checks, CI repair), GitLab, Jira Cloud, Linear and Azure DevOps,
  in a sidebar tab (L-380).
- **ClickUp**: a page, sidebar, pinned List, attachments, continue a task in a chat, and agent
  actions (L-381, L-387–L-389, L-395).
- **MCP manager**: enable/disable, add, test and preset servers for Claude Code, Codex, OpenCode and
  Antigravity, per project; Claude tools off until switched on per project (L-59, L-111, L-272,
  L-362, L-473).
- **Skills manager**: cards, steps, turn off by moving, home sync (provider folders link to the home
  copy), Fix duplicates (L-17, L-474).
- **Aside link**: Aside's side-panel chats are answered by Hari's CLIs, one conversation per chat
  (L-274, L-283, L-449).

### Built-in tools

- **Browser** inside the app: tabs, sizes, bookmarks, a context menu that never freezes, Interactive
  Claude picks and copy, links from chats and terminals open there (L-203, L-207, L-214–L-216,
  L-220, L-225–L-227, L-410).
- **Whiteboard** (Excalidraw) with an Agent that is a real chat and drawings that land in your
  messages (L-194, L-199, L-221–L-223, L-271, L-391–L-394, L-403).
- **Terminal**: Windows ConPTY, dormant until opened, optional GPU rendering, Claude's terminal on the
  phone (L-08, L-14, L-99, L-304, L-329).
- **Source Control**: click a row for its diff, deleted files diff too, CRLF kept, commit and PR text
  from a chosen model (L-19, L-27, L-31).
- **Activity**: a local log of prompts and finished turns, ActivityWatch context, hourly AI notes,
  Ask, phone screen time (L-240, L-282, L-396–L-399).
- **Process monitor** (CPU, RAM, GPU per chat and terminal, with Stop), **Performance overlay**
  (Ctrl+Alt+Shift+P) and a read-only **Debug Inspector** (L-53, L-80, L-84, L-101, L-103, L-125,
  L-161, L-225, L-477).

### Look and feel

- Glass everywhere: Windows acrylic with adjustable strength, sidebar opacity, a frosted hover peek
  (L-37, L-126, L-131, L-154, L-157).
- Wallpapers: single, slideshow with cross-fade and live video, with None / Dither / ASCII / Halftone /
  Scanlines / Haze effects and window blur (L-09, L-48, L-445, L-448, L-463, L-464).
- Themes and accent, light-mode brightness, selected text in the accent, interface and terminal fonts
  (L-139, L-142, L-245, L-400).
- **Glass by area or by screen**: set the glass strength per part of the window or per screen
  (L-483).
- One gliding highlight across menus, lists, cards and the model picker; Spotlight while writing;
  accent hover experiment (L-10, L-36, L-52, L-55, L-129, L-447, L-458, L-462).
- Focused-pane styles and an idle cover (L-137, L-184, L-185).

### Desktop extras

- **Share panel** between desktop and phone: text, links, clipboard and files, pins, history,
  search, a share bar and Send To in menus and Explorer (L-279, L-287, L-290, L-291, L-302, L-303,
  L-306, L-320, L-332, L-336–L-338, L-355–L-358, L-376, L-402, L-430).
- Notifications bell with cards, mirrored to the phone, with Approve / Deny / Answer / Reply
  (L-91, L-275, L-278, L-383).
- **Hibernate when idle** with a countdown overlay (L-292, L-468); **Launch on startup** (L-314).
- Experimentation page: detailed context inspector, compact model labels, look experiments (L-30,
  L-49, L-443).

### Windows support

- Native Windows build with an NSIS installer, "Share with Hari" in Explorer's Send To, no console
  windows flashing, `.cmd`/`.bat` CLI launchers, Job Objects cleanup, WebView2 crash recovery
  (L-13, L-15, L-38, L-39, L-160, L-213).
- Sessions and Git work off the UI thread so clicks never wait (L-163, L-166–L-172, L-178, L-179).
- Details: [`docs/WINDOWS-CHANGES.md`](docs/WINDOWS-CHANGES.md).

### Hari for Android

- **Always-open link** to the desktop over QUIC with mutually authenticated TLS, outboxes so nothing
  is lost (L-277, L-310).
- Chats, Sakhas, projects and a read-only Session overview; chat labels, bookmarks and the pinned strip;
  Tabs layout with a Recent tab grouped by Needs attention / Running / Done / Others, grouped projects,
  an aligned header pill, and reply and Share footers with Copy last (L-412–L-427, L-450, L-452, L-453,
  L-479, L-486–L-488).
- **Several computers**: stay paired with a PC and a laptop and switch between them in
  Settings → Computers (L-480).
- **Share**: send anything to the desktop, from the Control Center tile, app shortcuts, a screenshot,
  or the share sheet (L-279, L-316, L-317, L-330, L-366, L-406–L-409, L-411, L-414, L-418).
- **Computer hub**: stats and control of the desktop, Wake-on-LAN and a Quick Settings tile, sound and
  media, camera privacy, Bluetooth, restart and shut down, files both ways, Downloads/Hari
  (L-280, L-288, L-293–L-295, L-297, L-307, L-319, L-349, L-363, L-444, L-475).
- **Tasks and Notes offline**, phone notifications as banners, usage time left, haptics, camera
  attachments, select text (L-281, L-285, L-305, L-308, L-325, L-351, L-384).
- Updates from this repo's releases (and a GitHub Pages mirror), Hibernate countdown card
  (L-235, L-239, L-315, L-322, L-342, L-468).
- Details: [`mobile/README.md`](mobile/README.md).

### Remote sessions (experimental)

- Run sessions on another machine over SSH with the Hari host ([remote access](docs/remote-access.md)).

## Versions and releases

Versions are `MAJOR.MINOR.BUILD` (Hari started at **0.16.96**). Every push to `main` raises BUILD and
publishes a Windows installer and an Android APK. Put `#minor` or `#major` in a commit message, or pick
it when running the workflow by hand, for a bigger step. Details in
[the migration record](monocode2harimigration.md#9-versions-and-releases).

| Branch | Use |
| --- | --- |
| `main` | Release line. Every push builds and publishes a release. |
| `feature-development-local16` | Development line. Features and upstream merges land here first. |

## Build from source

You need Node.js 20+ and a stable Rust toolchain ([build setup](docs/building.md)).

```bash
npm install
npm run tauri dev
```

The phone app is a separate Expo project in [`mobile/`](mobile/README.md). On Windows, run `just` at
the repo root to list every command (desktop, phone over adb, checks, release).

## Docs

- [Working agreement](docs/WORKING-AGREEMENT.md) and [AGENTS.md](AGENTS.md): rules for people and agents
- [Feature register](docs/LOCAL-FEATURES.md), [changelog](docs/changelog/CHANGELOG.md), [specs](docs/specs/SPECS.md), [roadmap](docs/PLANNED.md)
- [Provider setup](docs/providers.md), [Linux installation](docs/install.md), [agent access](docs/agent-access.md), [remote sessions](docs/remote-access.md)
- [Upstream intake runbook](docs/NOTES.md) and the [migration record](monocode2harimigration.md)

## Credits and license

Hari is built by [Nakul Srivastava](https://github.com/imnakul). It started from an open-source MIT
project by Nick and keeps taking its improvements in; the history of both is kept in this repository.

[MIT](LICENSE). Provider names and logos are trademarks of their owners. See [NOTICE](NOTICE).
