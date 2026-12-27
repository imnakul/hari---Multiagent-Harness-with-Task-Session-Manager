# Setup guide for AI agents

You are setting up hari-runner on the user's own computer. It is a local program that lets their apps use their own Claude, Codex or Antigravity plan without API keys. Background is in [../README.md](../README.md).

## Rules

- The user does every sign-in. Never ask for, type, read or print a password, login token or API key.
- Never open a provider's login files, such as `~/.claude/.credentials.json`, `~/.codex/auth.json` or anything in `~/.gemini`.
- Do not set `auth` to `"api-key"` unless the user asks for it. It costs extra money.
- Do not put hari-runner on a server or open its port to a network. It must stay on this computer.
- Do not print the hari-runner token in the chat. Write it straight into the app's `.env` file.
- If a step fails, show the user the exact message. Do not work around it.

## Steps

Run these in the `hari-runner` folder.

1. **Check Node.js.** `node --version` must be 22.13 or newer. If it is not, ask the user before you change it.

2. **Ask which providers they pay for:** Claude, Codex (ChatGPT), Antigravity (Google AI).

3. **Install.** Without Codex, use `npm install --omit=optional`, which saves about 420 MB.
   ```bash
   npm install
   npm run build
   npm link
   ```
   If `npm link` fails with a permission error, do not use `sudo`. Use `node <full path>/dist/cli.js` wherever this guide says `hari-runner`.

4. **Create the settings.**
   ```bash
   hari-runner setup
   ```
   It lists each provider as ready, not signed in or not installed. An exit code of 1 only means that none is ready yet.

5. **Adjust `~/.hari-runner/config.json`.** Set `enabled` to `false` for providers the user does not have, and `defaultProvider` to one they do. Leave `fallback` empty unless they say that hari-runner may switch provider.

6. **Install what is missing**, with the user's agreement: [Claude Code](https://claude.com/product/claude-code) or the [Antigravity CLI](https://antigravity.google) 1.6 or newer. Codex is already included.

7. **Sign in.** Ask the user to run this themselves in their own terminal, once for each provider. It opens the provider's own login page.
   ```bash
   hari-runner login claude
   ```

8. **Test.** This sends one very short prompt to each ready provider.
   ```bash
   hari-runner doctor --test
   ```

9. **Start.** Ask the user to run `hari-runner start` in a separate terminal and leave it open. Then show them a real answer:
   ```bash
   hari-runner ask "Write one friendly sentence about chai"
   ```

10. **Report** in plain words: which providers work, which do not and why, and that jobs run only while `hari-runner start` is open.

## Connect an app

Do this only if the user asks.

1. Read [API.md](API.md) first.
2. Add `HARI_RUNNER_TOKEN` to the app's local `.env` file, with the value from `hari-runner token`. Check that git ignores that file.
3. Call hari-runner from the app's local backend, desktop process or script. A hosted website cannot reach the user's computer.
4. For a Node.js app, run `npm install <full path to the hari-runner folder>` and import `createClient` from `hari-runner/client`. Other languages use plain HTTP.
5. Use `generate` when a person is waiting, and `jobs` or `schedules` for everything else.
6. Handle at least these cases in the app's screens:
   - hari-runner is not running (`unreachable` in the TypeScript client)
   - a job with `waitingFor: "limit"`: show when it continues, from `nextAttemptAt`
   - a job with `waitingFor: "login"`: ask the user to run `hari-runner login <provider>`
   - `failed` and `missed` jobs: show `error.message` and a "Try again" button that calls retry
7. Give each job an `idempotencyKey`, such as the ID of the post, so a double click cannot create it twice.
8. Have the app show generated text to the user before publishing it, unless they chose automatic publishing.
