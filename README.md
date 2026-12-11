<p align="center">
  <img src="https://raw.githubusercontent.com/imnakul/imnakul/main/assets/hari.png" alt="Hari: agents, tasks, browser, phone. One window." width="820" />
</p>

<h1 align="center">Hari</h1>

<p align="center">
  <strong>A multi-agent harness with a task and session manager.</strong><br/>
  Your coding agents, tasks, notes, browser, whiteboard, activity and phone in one window.
</p>

<p align="center">
  <a href="https://hari.nakulsrivastava.com">Website</a> ·
  <a href="https://github.com/imnakul/hari---Multiagent-Harness-with-Task-Session-Manager/releases/latest">Download</a> ·
  <a href="LICENSE">MIT License</a>
</p>

Hari runs the coding agents you already pay for: Claude Code, Codex CLI, Cursor, Grok Build, OpenCode, Antigravity CLI, Command Code, Cline, Pi, omp, fx, Hermes Agent and Devin. If an agent is installed and signed in, Hari can run it. Hari does not sell tokens, and your sessions stay on your machine in a local SQLite database.

## Features

- **Many agents at once:** run up to 8 agents side by side in Focus, or dock 4 into Zen on the edge of your screen.
- **Browser built in:** inspect the DOM, network payloads and screenshots, and send them straight into your prompt.
- **AI whiteboard:** sketch flows with an AI partner and rewrite rough prompts in place.
- **Tasks and sessions:** your ClickUp lists, local tasks and a Kanban session manager under one roof.
- **Activity and history:** pick up a 200-turn chat where it left off, and see where your week went.
- **Developer tools:** GPU WebGL terminals, a process monitor, a debug inspector and detailed settings.
- **Android app:** Hari also ships for Android phones as an arm64 APK.

## Install

Install and sign in to at least one supported agent first. See [provider setup](docs/providers.md).

| Platform | Download |
| --- | --- |
| Windows, x64 | [Installer (.exe)](https://github.com/imnakul/hari---Multiagent-Harness-with-Task-Session-Manager/releases/latest) |
| Android, arm64 | [APK](https://github.com/imnakul/hari---Multiagent-Harness-with-Task-Session-Manager/releases/latest) |
| macOS, Linux | Build from source (below). See [Linux setup](docs/install.md) for dependencies. |

## Guides

- [Provider setup](docs/providers.md)
- [Agent access with /operator](docs/agent-access.md)
- [Remote sessions, experimental](docs/remote-access.md)

## Build from source

You’ll need Node.js 20+ and a stable Rust toolchain. See [build setup](docs/building.md) for platform dependencies and packaging.

The mobile app is a separate Expo project in [`mobile/`](mobile/README.md). Run it with `cd mobile && npm install && npm start`.

```bash
npm install
npm run tauri dev
```

Small, focused contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Built on MonoCode

Hari is a fork of [MonoCode](https://github.com/hardbeat920/monocode) by Nick, extended with Windows and Android support and the features above. Thanks to everyone who contributes to MonoCode!

[![MonoCode contributors](https://contrib.rocks/image?repo=hardbeat920/monocode)](https://github.com/hardbeat920/monocode/graphs/contributors)

Contributor image by [contrib.rocks](https://contrib.rocks).

## License

[MIT](LICENSE). Provider names and logos are trademarks of their owners. See [NOTICE](NOTICE).
