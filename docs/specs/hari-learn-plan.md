# Review — Learn: practise Product and Design Engineering inside Hari (L-565)

Branch: `nakul/windows-support-upstream-0.16.0`
Base: `f20b2bd6`
Created: 2026-12-25 03:31 (IST)
Tier: Large (new feature area, new table)
Status: Desktop and phone built, with optional encrypted Convex sync, waiting for the try-out.

## Idea

A page to practise design, product and technical words a little at a time, with no session
length. The goal is to talk about this work in the right terms, answer interview questions, and
back every point with a fact or an example from real work.

## Decided with Nakul

- Three tabs: **Design**, **Product**, **Terminology** (every technical term, with topic filters).
- Two modes in Design and Product: **Interactive** (type an answer) and **Read** (flashcard, answer on click).
  Terminology is picture cards since L-570, one at a time since L-571: [learn-picture-cards.md](learn-picture-cards.md).
- Read cards end with **Knew it** or **Not yet**; missed cards come back sooner.
- An answer is either **Saved for later** or sent with **Get feedback now**. Saved answers wait in
  one list and can be sent together.
- Feedback: score 0 to 3, what was good, what was missing, a stronger answer, one term to
  remember. A full score needs the idea, the correct term and a fact or example.
- Discussion sits under the question; no separate chat. The learner can ask before answering and
  gets help without being told the answer.
- One fixed teaching prompt plus an **About you** text each person writes for themselves.
- **History** keeps every answer, feedback and discussion, and shows weak topics. A better answer
  is a new attempt.
- **Make more** writes new questions on demand, from a stored prompt the user can edit.
- **My examples**: short stories from real work that feedback suggests as backing.
- **Saved**: keep any question, term, feedback or reply.
- Off by default, turned on in Settings, available to everyone.
- Claude (Interactive), Codex and Antigravity, with account, effort and speed where offered.
- Starter facts carry a source link. AI-written ones say **Unverified**.
- Unanswered questions and new flashcards come in random order, steady while the app runs. The weekly
  exercise is first when due; answered questions are last, lowest score first.
- A weekly "review one of your own screens" exercise.
- Sync is optional, through each person's own Convex project, encrypted before it leaves the
  computer. The phone works without the computer; only AI replies need it.

## Research

- Self-testing and spaced practice are the two best-rated study methods:
  <https://www.aft.org/ae/fall2013/dunlosky>.
- Spaced beats massed retrieval practice, g = 0.74 over 29 studies:
  <https://link.springer.com/10.1007/s10648-020-09572-8>.
- Why not Monos: they are chats and need the computer. No cards, scores, history or schedule.
  Learn reuses their provider layer, not the chat.

## Plan

### Storage — `src-tauri/src/learn.rs`

One table, so step 2 can sync it as encrypted last-write-wins rows:
`learn_records(kind, id, json, updated_at, deleted, PRIMARY KEY(kind, id))`.
Kinds: `question` (made by AI), `attempt`, `card`, `talk`, `saved`, `example`, `setting`.
Deleting clears the text and keeps the row as a marker. Commands: `learn_list`, `learn_put`
(many at once, one transaction), `learn_delete`, `learn_folder` (an empty app folder helpers run
in, so no project's files or rules are read and only that folder is trusted).

### Model — `src/features/learn/model/`

- `types.ts`, `starter/*.ts` (question bank with sources and checklists), `starter/deeper/*.ts` (how
  and why questions, examples inline), `bank.ts`. 424 questions in all
- `schedule.ts` (boxes: 10 min, 1, 3, 7, 16, 35, 90 days), `stats.ts` (weak topics)
- `prompts.ts` (teaching prompt, feedback, discussion, make more) and `replies.ts` (parsers)
- `records.ts` (load, put, delete), `learnStore.ts` (state and actions), `learnJobs.ts` (AI work
  outside React, so leaving the page does not stop it), `prefs.ts`, `importFile.ts`

### AI — `src/integrations/harness/core/learnHelper.ts`

Same shape as the Whiteboard helper. Up to five waiting answers go in one call to save usage.

### UI — `src/features/learn/ui/`

`LearnView` (header, tabs), practice, card, feedback, discussion, history, saved, examples, make
more. Shared parts: `SegmentedSwitch`, `ModelPicker`, `ModelControlPills`, `RevealHeight`,
`Popover`, `Modal`, `AgentMarkdown`.
Motion: transform and opacity, under 300 ms; none for keyboard use of the cards.

### Phone — `mobile/src/features/learn/`, `mobile/src/app/learn/`

- `learnDb.ts`: every record in the phone's own SQLite database, plus how far each paired
  computer and the phone have read each other. `learnStore.ts` is what the screens read.
- `syncLearn.ts` / `LearnSync.tsx`: `learn.sync` when the link comes up, after a change here, and
  when the computer signals `learn.changed`. Newer `updatedAt` wins; the computer wins a tie.
- `learnJobs.ts`: `learn.job` asks the computer for feedback, a reply or new questions.
- `shared/`: copies of the desktop's `model/` files, because the phone doesn't import desktop
  code. `tests/mobile/sharedCopies.test.ts` fails when they differ.

### Online copy — `cloud/sync/`, optional

Since L-578 this is the shared connection: [convex-connection-plan.md](convex-connection-plan.md).

- `cloud/sync/convex`: one owner per project, by a hash of the access token; records are locked
  text with a time and a counter. Its README has the set-up steps.
- `cloud_sync/` on the computer, `mobile/src/features/cloud/` on the phone. Both lock a
  record to the same text; `src-tauri/testdata/cloud_sync.json` tests that.
- Locked with Nakul: syncs by itself plus "Sync now"; the phone reaches Convex directly and is linked
  once by scanning a code; one recovery code, kept in each device's secure storage. Later: an easier
  set-up for other people's own Convex projects.

### Personal data

The first two tests, the profile and the work examples are imported from a file kept outside the
repo. Nothing personal is committed.

## Todos

- [x] Rust table, commands, tests
- [x] Question bank, sources checked
- [x] Schedule, stats, prompts, parsers, store, jobs, tests
- [x] Helper and tests
- [x] UI and tests
- [x] Settings switch and app wiring
- [x] Full gates (clippy stops on older errors in files outside this change)
- [x] Import file (outside the repo)
- [x] Desktop try-out by Nakul (first round; fixes below)
- [x] Phone app and direct sync, tests
- [ ] Phone try-out by Nakul
- [x] Optional: encrypted Convex sync, deployed to Nakul's project, tests
- [ ] Sync try-out by Nakul

## Issues and fixes

- 2026-12-25: with one account, the model picker hides its account list, so Learn showed neither the account nor that Claude runs Interactive. Fixed with an account menu of its own (`AccountChoice.tsx`). The dev copy keeps a separate account list from the installed app (L-83), so an account added in one is missing in the other.
- 2026-12-25: "Improve my answer" did not say what it does; now "Rewrite for a new score".

- 2026-12-25: the feedback buttons and "Model answer" were in separate rows; now one row, "Model answer" on the left.

## Learnings

None yet.

## Done

Not yet.
