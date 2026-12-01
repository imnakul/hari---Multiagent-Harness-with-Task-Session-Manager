# Review — Antigravity over `agy acp` (L-431)

- Created: 2026-12-01 09:40 IST · Branch `nakul/windows-support-upstream-0.16.0` · Base `bb8200cd`
- Tier: Medium (one provider's transport; no schema, auth or dependency change)

## Goal

agy 1.5 ships `agy acp`, an Agent Client Protocol server over stdio. Run the existing
`antigravity-cli` provider on it instead of `--input-format/--output-format stream-json`, so
chats get what the stream mode lacked. This is not the removed shared ACP runtime (L-03/L-244):
it is one `agy` process per chat, started and stopped like before.

## Name

The provider is shown as **Antigravity** (was "Antigravity CLI") everywhere a user sees it: model
picker, Settings, MCP, usage footer, Aside, errors and Hari's filter. The id stays
`antigravity-cli`, so nothing stored moves. Reasons and rejected options:
[DECISIONS.md](../DECISIONS.md).

## User story

As a MonoCode user on Antigravity, I want approvals, Plan mode, real tool rows, images,
cancel and the context meter, like the other providers, without the old ACP runtime's
slowness and disk use.

## Acceptance criteria (tests in `antigravityCliLive.test.ts`, `antigravityCliProtocol.test.ts`)

- Starts `agy acp` (`--agent <name>` for a custom agent), `initialize`, then `session/new`.
- Resume: `session/load` with the saved UUID (old stream-json chats included); the replayed
  history is hidden. A missing conversation starts a new one with a notice; any other load
  failure fails the turn and replaces nothing.
- Modes: Ask → `default`, Auto-accept edits → `accept-edits`, Auto and Full access → `auto`,
  Plan → `plan`. A rejected mode change fails the turn before the prompt.
- Full access also auto-allows every permission request. Plan allows reads/searches only.
- Approvals in the middle of a turn appear as approval cards; the chosen option goes back to agy.
- agy questions (`interaction_…` permission requests) appear as question cards.
- Cancel sends `session/cancel`, denies open approvals, keeps the process and context.
- A process crash fails the turn (`session.ended`), never a silent success.
- Named model → `session/set_model` with the Reasoning variant slug; a slug agy no longer lists
  shows one notice. Default model + Reasoning → `thought_level` config option.
- Per-turn usage from the prompt result; context meter from `usage_update`.
- Images go as ACP image blocks; other files as saved paths (L-209).
- Model variants (`-low`, `-medium`, `-high`, `-xhigh`) are one model; Reasoning picks the level
  (XHigh shows as "Extra High").
- Tool rows show real commands, paths (`/C:/…` → `C:/…`), output and failed exit codes.
- Slash commands agy lists (compact, goal, plan, …) appear in the composer; `/usage`, `/credits`
  and `/models` stay read-only CLI reports.
- AI helpers (titles, summaries, Continue, metadata, whiteboard, notes, prompt improve) keep
  using one short process in the helper folder and fail on any tool, approval or question.
- The Rust binary probe requires `agy acp --help` ("Agent Client Protocol", `--agent`).

## States

Turn: starting · streaming · waiting for approval/question · cancelled · failed (auth,
crash, refusal, stale model) · completed. Settings row: checking · ready · model discovery failed.

## Out of scope

- Steering a running turn (agy has no mid-turn input; queue as before).
- Native fork (agy lists no fork capability).
- Passing MonoCode MCP servers through `session/new` (agy keeps reading its own MCP config).

## Files

- `src/integrations/harness/providers/antigravity-cli/antigravityCli.ts` — rewritten (ACP live client).
- `…/antigravityCliProtocol.ts` — ACP helpers; stream-json helpers removed.
- `…/antigravityCliAdapter.ts` — approvals, questions, cancel, compact, live commands.
- `…/antigravityCliHelper.ts` — fails on ACP tool/approval/question events.
- `src/features/sessions/model/session.ts` — all four modes; "CLI policy" label removed.
- `src/features/settings/ui/SettingsView.tsx` — provider description.
- `src-tauri/src/harness.rs` — `probe_provider_binary` markers + unix test; provider error text.
- Label "Antigravity": `session.ts` (`HARNESS_TITLE`), `settings/model/mcp.ts`, `UsageFooter.tsx`,
  `availability.ts`, `helperIsolation.ts`, `McpSettings.tsx`, `AsideLinkSettings.tsx`, provider error
  text, `src-tauri/src/antigravity_cli.rs`, Hari `SessionFilterMenu.tsx`; tests that check the label.

## Manual checks (desktop, not for an in-app agent)

See the L-431 changelog entry.
