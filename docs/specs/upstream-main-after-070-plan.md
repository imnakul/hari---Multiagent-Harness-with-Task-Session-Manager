# Review — Upstream main after 0.7.0

Created: 2026-10-03 (IST). Large task: upstream intake.
Branch: `nakul/windows-support-upstream-0.7.0-latest-2026-10-03`
Worktree: `/workspace/hari-windows-upstream-0.7.0-latest`
Base branch: `origin/nakul/windows-support-upstream-0.7.0`
Base commit: `670568689a027c26cefeb2cc1e4b40389339593c`
Previously included upstream: `6bd432cada0f492f076cc93f7ccb3027f4ff7102`
Incoming main: `00d68d342eff3adf23a320fa5e2be97d5e212683` (version 0.7.0)
Source merge: `1f399abecb6fc6529b0a39532ddd0322785c0c92`
Follow-up base: `97143c157dee74dd6d112c5c48407364a86dc705`
Incoming local branch: `9effbed3c2fc2e5945d98bb33dce0655e0bfcc3c`
Combined source merge: `68c1edb8b657c9d8a1194b82c90dc8bdeaf048a8`
Push target: `origin` = `https://github.com/imnakul/hari.git` only.

## Idea

Create a separate remote branch from the latest 0.7.0 integration branch and
include every newer upstream commit and file. Preserve Windows support and
all local behavior, including the recent Task Manager, unified composer,
Drafts group, MCP toggles and per-chat MCP-server approvals.

User authorization: create and push the new fork branch, integrate all main
changes, and use one Luna 6 Max implementation agent. User requires a spec
before implementation and a question before resolving any merge conflict.
The old integration branch remains the baseline; upstream is read-only.

## Research

Fetched the fork baseline and upstream main on 2026-10-03. Local baseline
equals the remote baseline. Their common ancestor is the previously included
upstream commit above. Upstream has seven absent commits, affecting 28 files
(2,378 additions / 523 deletions) and adding six files. No dependencies, Rust,
host, package-version or database files changed in this incoming range.

| Commit | Incoming behavior |
|---|---|
| `929c45b` | Particle animation when a session title updates |
| `f4868d4` | Sidebar animation for newly inserted sessions |
| `3ab724d` | Live remaining-usage display in provider chip |
| `ce656ba` | Slide/reveal animations for linked work-item panel |
| `dcaba3d` | Permissions move to a dedicated picker modal |
| `45c9a22` | Pane entry animation from the split edge |
| `00d68d3` | PR/issue activity timeline with interleaved commits |

Read AGENTS.md and WORKING-AGREEMENT.md; intake decisions in NOTES §0 stay
decided. Read the local-feature index and relevant rows, specs/changelog
indexes, and Windows index. Incoming overlaps include App, Sidebar, quick
composer/pickers, PaneTree, usage accounting, Inbox and shared styles.

Preservation priorities: L-01–L-29 (send/Stop, providers, queues, lazy
terminals, hover, usage, approvals and Windows behavior); L-41–L-46
(Tasks, Session Manager, drafts and Windows composer); L-51–L-59
(reply layout, hover/performance, speed/model selection, recent task/composer
features and MCP controls). Audit all L-01–L-59 after integration.

The original worktree contains two unrelated untracked old sync documents;
they stay there untouched. The new worktree starts from the exact base.

## Plan

1. Save this spec and its index row before any source edits.
2. Use read-only merge analysis to list every conflict. One existing Luna
   6 Max agent may audit overlap without edits or conflict resolution.
3. Explain each conflict in simple language: incoming behavior, our behavior,
   consequence and recommended combination. Obtain the user's decisions
   before resolving any conflict, including mechanical conflicts.
4. Record approved decisions in
   `docs/notes/archive/upstream-merge-2026-10-03-after-070.md`.
5. Merge the pinned incoming commit, weave only approved conflicts, include
   all newly added files and audit clean merges for lost local behavior.
6. Run targeted tests/tsc, then the complete upstream `npm run check` gate
   and production build. Attribute failures before repairs. Do not weaken
   tests or silently fix unrelated pre-existing problems.
7. Update this spec, changelog and preservation evidence. Register changed
   local behavior if any; otherwise record that existing rows remain active.
8. Commit and push this new branch to the fork. Verify ancestry and the
   remote commit. Hand over native desktop checks separately; no installer
   or automated desktop inspection is requested.

## Todos

- [x] Fetch and pin the fork baseline and upstream main.
- [x] Inventory all seven incoming commits, changed paths and new files.
- [x] Create the separate branch/worktree from the exact base.
- [x] Write the spec and add its specs-index row before code.
- [x] Inspect all eight conflict paths; the single Luna read-only audit of
      affected behavior and clean quick-picker merges is complete.
- [x] Receive and record all required conflict decisions: user approved the
      recommended combinations and existing compact quota setting/wording.
- [x] Merge the pinned upstream commit and resolve only approved conflicts.
- [x] Check all six new files and incoming behaviors are retained, with the
      approved compact quota setting/wording divergence.
- [x] Audit the local feature register and add meaningful regression coverage
      for merge-touched behavior where needed.
- [x] Affected regressions pass as part of the full suite; TypeScript passes.
- [x] Full `npm run check` passes (web + fmt/Clippy/Rust tests).
- [x] Production build and diff checks pass.
- [x] Records updated; source merge contains the exact tested source.
- [x] Push the new fork branch and verify both parents are ancestors.
- [x] Hand over the manual desktop checklist; mark Review until verified.
- [x] User approved including all four newer original-branch commits and
      keeping both sides of the two new conflicts before this merge.
- [x] Merge `9effbed`, retaining saved prompts, Task/MCP polish, Focus/hover
      and the Remote Control draft alongside the upstream improvements.
- [x] Resolve composer imports by retaining permissions and saved prompts;
      retain both sets of changelog records.
- [x] Verify saved-prompt and permission controls coexist with Task/Session,
      Draft/Start, Windows and embedded behavior.
- [x] Run affected tests/tsc, full `npm run check`, `cargo check`, and build
      on the combined source; record new results rather than reuse prior gates.
- [x] Commit and verify both original `9effbed` and upstream `00d68d3`
      are ancestors; original branch has zero absent commits.
- [x] Verify combined source publication on the fork; record final handoff.

## Issues and fixes

Current checkpoint: user replied "Yes do it" after the seven improvements
and preservation choices were explained. All eight resolutions are approved.
Remote source merge is verified at `1f399ab`; its parents are the original
baseline and pinned upstream main. All seven incoming commits are contained.
Read-only preview and approved choices are recorded in
[`upstream-merge-2026-10-03-after-070.md`](../notes/archive/upstream-merge-2026-10-03-after-070.md).
Next action: manual desktop checks from the checklist below. The fork remote
was verified at combined source merge `68c1edb`; the original branch remains
at `9effbed`. The final handoff changes documentation only.
Combined merge `68c1edb` contains both complete original/upstream histories;
zero commits from either pinned parent line are absent. Both approved conflicts are
resolved. 107 focused tests and explicit
`cargo check --locked` pass. All newer MCP/Tasks/prompts code matches `9effbed`;
the upstream animations, usage, timeline, metadata and pane wiring stay intact.
The combined regression saves both a picked prompt and permission mode into
one draft. Prior upstream results remain recorded as phase 1.
Conflict decisions: approved before source merge on 2026-10-03.
Validation: `npm run check` passed in this new worktree: 5,286 web tests in
483 files, TypeScript clean, fmt/Clippy clean, 596 Rust tests passed / 2
ignored. Production build passed (43.47s) with the existing CSS optimizer
and chunk-size warnings. Diff/unresolved-file checks are clean. Logs:
`/workspace/hari-validation/upstream-after-070-check.log` and
`/workspace/hari-validation/upstream-after-070-build.log`.

Concurrent fork update discovered during preservation review: the original
base remote advanced from `6705686` to
`9effbed3c2fc2e5945d98bb33dce0655e0bfcc3c`. Four commits add saved prompts,
Task/MCP polish, Focus/prompt-picker hover, and a Claude Remote Control draft
spec. These commits are included in merge `68c1edb`. A fresh
read-only `git merge-tree` preview of `97143c1` plus `9effbed` confirms exactly
the same two conflicts. An incremental read-only preview
finds two new text conflicts: QuickComposer imports (saved prompts versus
permissions imports), and newest changelog entries. App and composer tests
weave cleanly. The user approved: "Yes bring them, and resolve those two
conflicts, we want both". Approval covers both composer import sets and
both changelog entry sets, and includes all four original-branch commits.
No additional conflict was found by the fresh preview. Both resolutions are
applied, and full combined checks/build passed. The final branch contains
the complete original branch plus the seven main updates.

Repair attributed to this merge work: the first text-combining helper used a
greedy conflict-label pattern and truncated QuickComposer/changelog. Focused
tests failed before commit/push. Both files were restored from the complete
saved merge-tree preview; only the single approved section in each was then
combined with a bounded label pattern and unchanged prefix/suffix checks.
Complete files, clean diffs and all 107 focused tests were verified afterward.
No pre-existing failure was changed to hide this error.

Combined validation completed 2026-10-04 (IST): full `npm run check` passed
(5,317 frontend tests / 487 files, TypeScript clean, fmt/Clippy clean,
599 Rust passed / 2 ignored). `cargo check --locked` and production build
(35.98s) pass. Source matches the tested staged content; diff and unresolved
checks are clean. Existing CSS optimizer/chunk-size warnings remain. Logs:
`/workspace/hari-validation/upstream-after-070-local-check.log`,
`upstream-after-070-local-build.log`, `upstream-after-070-local-targeted.log`,
and `upstream-after-070-local-cargo-check.log` in the same validation folder.

Resume by reading this spec, `git status --short --branch`, and the conflict
decision record when present. Check the exact branch/worktree before edits
or commands. Existing Rust validation helper hardcodes the old worktree;
use a task-specific helper that targets this new worktree. Reuse caches
without changing the old worktree. Keep this checkpoint current.

## Learnings

Upstream main remains 0.7.0, so the new branch uses a dated suffix instead
of implying a new release. Incoming changes are frontend-only, but the
merge still requires the complete upstream validation gate.
Conflict-label matching must stop at a line break when the expression spans
multiple lines. For a small import conflict, prefer an explicit patch; any
helper must preserve the original non-conflict prefix and suffix.

## Done

Source integration, automated verification and remote publication are complete
for all seven upstream commits, merge `1f399ab`. The follow-up local merge is
approved, resolved, fully validated, committed and published as `68c1edb`.
The fork remote was checked against the complete source commit; both original
and upstream lines are ancestors, with zero absent commits from either.
Native desktop verification
is pending, so this spec is Review rather than Done.
Manual checklist after automated gates: new permissions picker with
Task/Session + Save to Draft/Start flows; collapsed Drafts and sidebar hover
with title/insertion animations; usage chip; split pane entry; PR/issue
timeline and panel motion; Windows lazy terminals/Stop/Queue/Steer; MCP
toggles and per-chat server approvals. Run manually in a separate desktop
session or by the user, following AGENTS.md.
Follow-up desktop checks: saved prompts through `!` plus permissions in one
Session draft/start; Task mode does not offer either picker; centered Focus
and button-only burst; still-pointer hover after reflow; MCP switch updates
one row without page flash and rolls back on failure. Remote Control remains
the imported Draft spec, not an implemented feature.
