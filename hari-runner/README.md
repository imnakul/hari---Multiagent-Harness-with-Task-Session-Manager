# hari-runner

Run AI writing jobs from any app, using the Claude, Codex or Antigravity plan you already pay for. No API key needed.

hari-runner is a small program on your computer. Your app sends it a prompt, now or on a schedule. It runs the provider's own official tool, signed in as you, and hands back text or JSON. If your computer was asleep, your plan hit its limit, or you were signed out, it waits and tries again.

```
your app  →  hari-runner (your computer)  →  Claude Code / Codex / Antigravity  →  your plan
```

## Set up

You need [Node.js](https://nodejs.org) 22.13 or newer, and a paid plan with at least one provider.

```bash
git clone https://github.com/imnakul/hari---Multiagent-Harness-with-Task-Session-Manager.git
cd hari---Multiagent-Harness-with-Task-Session-Manager/hari-runner
npm install
npm run build
npm link
```

`npm link` makes the `hari-runner` command work everywhere. hari-runner is not on npm yet, so `npx hari-runner` will not work.

Then sign in to the providers you want:

| Provider | Install | Sign in |
| --- | --- | --- |
| Claude | [Claude Code](https://claude.com/product/claude-code) | `hari-runner login claude` |
| Codex | Comes with `npm install` (about 420 MB) | `hari-runner login codex` |
| Antigravity | [Antigravity CLI](https://antigravity.google) 1.6 or newer | `hari-runner login antigravity` |

Not using Codex? `npm install --omit=optional` skips its download.

Check it, then start it:

```bash
hari-runner setup           # creates your settings and shows what is ready
hari-runner doctor --test   # sends one short prompt to each ready provider
hari-runner start           # keep this window open
```

In a second window:

```bash
hari-runner ask "Write a caption about masala chai"
```

## Or let your Claude set it up

Paste this into Claude Code, or any other coding agent, on your own computer:

```text
Set up hari-runner on this computer for me. It lets my apps use my own AI plan without API keys.

1. Clone https://github.com/imnakul/hari---Multiagent-Harness-with-Task-Session-Manager
   unless I already have it. The project is in its hari-runner folder.
2. Read hari-runner/docs/AI_SETUP.md and follow it step by step.
3. I will do every sign-in myself. Never ask me for a password, token or API key,
   and never open a provider's login files.
4. Finish by showing me one real answer from hari-runner, and tell me in plain words
   what works and what does not.

If I ask you to connect it to my app, use the "Connect an app" part of the same file.
```

## Use it from your app

Every request needs your token. `hari-runner token` prints it. Keep it on your computer: put it in a `.env` file, never in web page code or git.

### Any language (HTTP)

```bash
curl http://127.0.0.1:4777/v1/generate \
  -H "Authorization: Bearer $HARI_RUNNER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Write a caption about masala chai"}'
```

### TypeScript

Add it to your app with `npm install /path/to/hari-runner`, then:

```ts
import { createClient } from "hari-runner/client";

const ai = createClient({ token: process.env.HARI_RUNNER_TOKEN ?? "" });

// Get an answer now.
const { text } = await ai.generate({ prompt: "Write a caption about masala chai" });

// Get data in a fixed shape.
const post = await ai.generate({
  prompt: "Write an Instagram post about masala chai",
  schema: {
    type: "object",
    properties: { caption: { type: "string" }, hashtags: { type: "array", items: { type: "string" } } },
    required: ["caption", "hashtags"],
  },
});
console.log(post.json);

// Run once, later. Read the result whenever you like.
const job = await ai.createJob({
  prompt: "Write tomorrow's morning post",
  runAt: "2027-01-15T09:00:00+05:30",
  usefulForMinutes: 120,
  fallback: ["codex"],
});
const { status, result } = await ai.getJob(job.id);

// Run every weekday at 9:00.
await ai.createSchedule({
  name: "Morning post",
  cron: "0 9 * * 1-5",
  timezone: "Asia/Kolkata",
  usefulForMinutes: 120,
  request: { prompt: "Write today's morning post" },
});
```

All endpoints, fields and error codes are in [docs/API.md](docs/API.md).

## What happens when something goes wrong

| Situation | What hari-runner does |
| --- | --- |
| Your computer was off or asleep | Runs the job on wake if it is still useful. Otherwise marks it `missed`. |
| It was off for days | Runs only the newest run of each schedule, not all of them. |
| Your plan reached its limit | Waits for the reset time. Switches provider only if you listed a `fallback`. |
| You were signed out | Holds the jobs. They continue after `hari-runner login`. |
| An API key is also set on your computer | Ignores it and uses your plan. If a provider would still bill a key, the job is stopped. |
| The provider had a temporary error | Tries up to 3 times, then the fallback if you allowed one. |
| The JSON does not match your schema | Asks again. You never get JSON that does not match. |
| The AI declined the request | The job fails. It is not sent to another provider. |
| The runner crashed or was closed | Unfinished jobs continue at the next start. |
| Your app sent the same job twice | Runs it once, if you gave it an `idempotencyKey`. |

`usefulForMinutes` decides what "still useful" means. The default is 24 hours.

`generate` is different: your app is waiting, so it fails straight away on a limit or a missing sign-in and tells you when to try again.

## Settings

`~/.hari-runner/config.json` holds your settings. Restart hari-runner after a change.

| Setting | Default | Meaning |
| --- | --- | --- |
| `port` | `4777` | Where it listens |
| `defaultProvider` | `"claude"` | Used when a request names none |
| `fallback` | `[]` | Providers it may switch to when a request lists none |
| `allowedOrigins` | `[]` | Web pages that may call it, such as `["http://localhost:3000"]` |
| `maxConcurrent` | `2` | Jobs at once. Each provider runs one at a time |
| `keepJobsForDays` | `30` | When finished jobs are deleted |
| `providers.<id>.enabled` | `true` | Turn a provider off |
| `providers.<id>.model` | not set | Its default model |
| `providers.<id>.path` | not set | Full path to its program, if it is not found |
| `providers.<id>.auth` | `"plan"` | `"api-key"` uses a paid key from `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY` |

## Is it safe?

- It listens only on your own computer, and every request needs your token.
- It never reads, stores or sends your login. Each provider's own tool handles that.
- Jobs can only write text. The AI cannot open your files, run commands or browse the web. If it tries to use any tool, the job is stopped.
- Your settings, token, prompts and answers stay in `~/.hari-runner`, readable only by your user account on macOS and Linux.

The tool lock differs a little by provider:

- **Claude:** every tool is switched off, and the job stops if any appears.
- **Codex:** shell, web and image tools are off. Newer models still see a file-edit tool, but Codex's read-only sandbox blocks it. Our tests check this with the real Codex.
- **Antigravity:** it has no switch to turn tools off. hari-runner denies every permission request, uses its sandbox, and stops the job at the first tool call it reports. For prompts that contain text from strangers, prefer Claude or Codex.

## Good to know

- **It must be running.** Jobs run only while `hari-runner start` is open. It does not start with your computer yet.
- **It is for your own plan.** Plans are meant for normal personal use, so each provider runs one job at a time and schedules run at most every 5 minutes. Never share one login between people.
- **Check the rules before you launch a product on it.** Each customer would run it on their own computer with their own plan. You may not collect their logins or run it for them on your server. Read the current terms of [Anthropic](https://code.claude.com/docs/en/legal-and-compliance), OpenAI and Google first. They change.
- **Antigravity may keep prompts in its own history.** Claude and Codex are asked not to.

## Problems

| You see | Do this |
| --- | --- |
| `hari-runner is not running` | Run `hari-runner start` and keep it open |
| `not installed`, but you have it | Put its full path in `providers.<id>.path` |
| `not signed in` | `hari-runner login <provider>` |
| `Port 4777 is already in use` | Change `port` in the settings |
| `Another hari-runner is already using this folder` | It is already running in another window |
| `403 forbidden` from a web page | Add the page's address to `allowedOrigins` |

## Work on it

```bash
npm run check   # types, lint and tests
```

The tests need no account and use none of your plan. To add a provider, implement `Provider` in [src/providers/types.ts](src/providers/types.ts).

## Licence

MIT. The Claude part is based on [MonoCode](https://github.com/hardbeat920/monocode). See [LICENSE](LICENSE) and [NOTICE](NOTICE). hari-runner is not made or endorsed by Anthropic, OpenAI or Google.
