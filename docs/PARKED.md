# Parked ideas

Ideas we have looked into and decided to come back to later. Each section says what we
are trying to do, what is already done, and what each parked idea needs before it can be
built. When an idea is picked up, move it into a spec (`docs/specs/`) and delete it here.

## Instant AI helpers (warm helper lane)

**Goal.** AI helpers (Improve prompt, Reframe, Sharpen, chat titles, commit messages and
the planned reply suggestions) should answer as fast as the model allows. Most of the
wait today is the provider's CLI starting (Node or Bun boot, config, sign-in, MCP
servers), not the model. Reply suggestions need this most: they should be ready while
the user is still reading the reply.

**Already warm** (checked 2026-12-16 on `nakul/windows-support-upstream-0.16.0`):

- OpenCode: helpers run on a long-lived `opencode serve` (`opencodeText.ts`, `ensureLive`).
- Claude: one live `stream-json` process is reused while its settings match (`claudeText.ts`).
- Codex: the long-lived `codex app-server`.
- Antigravity: done in L-542. One warm `agy acp` gives each helper call a fresh session.

**Parked, in order of expected payoff:**

### 1. Command Code: launch early, send the prompt later

- **Context.** Command Code has no server or ACP mode. Its headless mode (`cmd -p`) runs
  one query and exits, so every helper call pays the full start-up time
  (`commandCodeHelper.ts`). Docs: <https://commandcode.ai/docs/core-concepts/headless>.
- **Idea.** Command Code reads piped stdin when no query argument is given. Start
  `cmd -p` early (for suggestions, when the reply starts streaming) with stdin left open,
  so its start-up runs while the user is reading. Write the prompt and close stdin when it
  is needed. Keep one spare process ready and replace it after each use.
- **Unknowns to test first.** Does `cmd -p` do its start-up work before stdin closes, or
  only after it has read the whole input? (If it waits, there is no gain.) How long does a
  spare process stay usable (sign-in expiry)? What does an unused spare cost in memory?
- **Test.** Time `cmd -p` with the prompt as an argument against a process launched
  10 s earlier and fed through stdin. Ship it only if the saving is clear; otherwise keep
  the one-off call.

### 2. A separate Claude process for helpers

- **Context.** `claudeText.ts` keeps a single live process (`let live`). Its settings key
  includes `helperOnly` and `webTools`. Switching between helper calls (tools off) and
  other text jobs (titles, commit messages, side questions), or between Reframe with web
  and without, restarts that process, so helpers often start cold.
- **Idea.** Keep one live process per settings key, at most two or three, each with its
  own idle timeout (like L-542's 10 minutes). Helpers then stop evicting other text jobs.
- **Watch.** Memory per extra Claude process. Interactive Claude (L-82) has its own owner
  and must stay untouched. Account switching (`providerAccountId`) must still start a
  matching process.
- **Test.** Unit tests in the style of `claudeText` for two keys living side by side, plus
  timing logs comparing helper calls before and after.

### 3. Faster first word

- **Context.** Even with a warm process, a helper waits for the model's first token.
- **Ideas.**
  - Put the fixed instructions first and the changing text (draft, reply) last in every
    helper prompt, so the provider's prompt cache can reuse the shared start.
  - Use the smallest non-reasoning model the helper allows, with thinking off.
  - Cap output (for suggestions, about 150 tokens).
  - Stream the output and show each suggestion chip as soon as its line is complete.
- **Watch.** Which providers actually cache through their CLI is unknown; measure before
  and after. Prompt-order changes touch `promptImprove.ts` and `promptModes.ts`, so their
  tests must still pass and the reply format must not change.
- **Test.** Use the debug inspector's helper traces to compare time to first token per
  provider, on the same prompt, before and after.

## Interactive Claude as an orchestration lead

**Goal.** Lead an orchestration run from an Interactive Claude chat (the real `claude`
CLI in a terminal), as Structured Claude can today. Checked 2026-12-16; Interactive
refuses with "An orchestration lead can't run Interactive yet" (L-543).

**Why it is refused, and what each part needs:**

1. **Control key.** A lead runs the `control` CLI with `MONOCODE_CONTROL_TOKEN`, which
   `configure_child` (`control.rs`) adds only when Hari spawns the provider. Interactive
   Claude starts in a terminal (`claude_interactive.rs`), which strips `CONTROL_ENV` and
   adds only the app key (`app_env`, L-467). Fix: a `control_env` like `app_env`, and
   restart the terminal with `--resume` when a run starts (model changes already resume
   the same native session), or give the terminal a standing control key that is usable
   only while its run is active (the L-467 pattern).
2. **Run instructions.** Each lead turn gets a long `<monocode_orchestration>` block
   appended (`orchestration.ts`, about 2,500 characters). In a terminal it would be typed
   into every message. Fix: pass it once at launch with `--append-system-prompt-file`,
   which Claude Code's CLI reference lists without a print-only note (verify on the
   installed version).
3. **Hidden worker-result turns.** Worker results reach the lead as internal app turns
   (`block.internal`). Interactive's transcript is rebuilt from Claude's own JSONL, where
   they would look like the user's messages. Fix: mark them internal when the L-82
   submission ledger matches the sent turn to its native copy.

**Not fixable:** private (ephemeral) chats. Claude Code saves every interactive
conversation to disk; `--no-session-persistence` works only with `-p`, and
`cleanupPeriodDays: 0` would also break Interactive's own transcript reading.

**Size.** Large (Rust + harness + transcript). Spec before building; desktop check by the
user (signed-in Windows, a run with two workers, worker results hidden, Stop and Resume).
