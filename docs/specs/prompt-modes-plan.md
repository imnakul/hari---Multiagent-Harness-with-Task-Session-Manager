# Review — Reframe, Sharpen and autocomplete in the composer (L-498, L-499)

Branch: `feature/prompt-modes` · Base: `nakul/windows-support-upstream-0.16.0` at `bdf66df` ·
Started 2026-12-15 IST.

## Idea

Improve prompt (L-252) rewrites a rough draft into a clear prompt. Nakul wants two more
rewrites from Cursor's pstack skills (MIT, Lauren Tan) and inline suggestions while typing:

- **Reframe** (pstack `/reframe`): teach the expert words for what the draft describes, then
  rewrite the draft with them.
- **Sharpen** (pstack `/sharpen`): say what a top professional would do, the raw material,
  the methods and what proves it right, then rewrite the prompt to ask for that.
- **Autocomplete**: grey ghost text and a short suggestion list, from what Hari already knows.

They run like Improve: a separate one-shot helper, outside the chat's context. The rewrite
lands in place, and a lesson card shows what changed and why, so the owner learns the terms.

## Decisions (locked with Nakul, 2026-12-15)

- One split ✨ button: click = Improve as today; the arrow opens a menu with Reframe, Sharpen
  and an Autocomplete switch. Shortcuts: Mod+Alt+I / Mod+Alt+R / Mod+Alt+S, rebindable.
- Reframe verifies its links on the web. Only Claude helpers get web tools (`WebSearch`,
  `WebFetch`; no files, shell or edits). Any other helper writes look-up links marked
  **not verified** instead of failing.
- Autocomplete is local only: project glossary (incl. saved Reframe terms), saved prompts,
  this chat's sent prompts and the last 200 prompts sent from this computer.
- The lesson card floats above the composer until send; each Reframe term has
  **Save to glossary**, which also feeds autocomplete. No separate grammar checker.
- Visual direction from Nakul's mockups (lesson card, progress card, mode menu, suggestion
  list), rebuilt with the existing glass surfaces, Popover, Toggle and icons.

## Plan

1. `model/promptModes.ts` (pure): modes, default instructions (pstack, adapted), prompt
   builder, reply parser with `<lesson>` and `<choices>` blocks, look-up links.
2. `model/promptImproveStore.ts`: per-mode instructions, autocomplete switch, prompt history
   (own key, newest 200), `addGlossaryTerm`.
3. `model/autocomplete.ts` (pure): ranked suggestions + ghost text.
4. Helper: `improvePrompt({ mode })`; `HelperPromptInput.allowWeb`; Claude helper spawns
   with `--tools WebSearch,WebFetch` and fails any other tool.
5. UI: split ✨ + `PromptModeMenu`, `ModeProgressCard`, `LessonCard`, ghost text in the
   highlight layer, `AutocompleteList`; strip label per mode and a learnings pill.
6. Settings → Chat → Improve prompt: Reframe and Sharpen instructions, Autocomplete switch.

## Files

`src/features/prompt-improve/model/{promptModes,autocomplete,promptImproveStore}.ts`,
`src/features/prompt-improve/ui/{usePromptImprove,usePromptAutocomplete,PromptImproveControls,
PromptModeMenu,PromptModeCards,AutocompleteList}.ts(x)`,
`src/integrations/harness/core/{promptImproveHelper,registry}.ts`,
`src/integrations/harness/providers/claude/{claudeAdapter,claudeText}.ts`,
`src/features/sessions/ui/Composer.tsx`, `src/features/settings/{model/settings,ui/SettingsView}.ts(x)`.

## Risks

- Claude web runs take longer: per-mode timeout (Reframe with web 180 s).
- Ghost text must line up with the textarea: it is drawn in the existing highlight layer,
  only when the caret is at the end of the text.
- Tab must keep its job when nothing is suggested, and pickers (`@`, `/`, `!`, `#`) win.
- Codex, OpenCode, Command Code and Antigravity helpers keep "no tools".

## Todos

- [x] Spec and branch
- [x] Modes model + tests
- [x] Store + autocomplete model + tests
- [x] Helper web access (Claude) + tests
- [x] UI: menu, cards, ghost text, list; Composer wiring (autocomplete in the chat composer
      only; Session board's draft modal gets the menu, shortcuts and inline cards)
- [x] Settings
- [x] tsc + full vitest; records

## Desktop check (manual, not for an agent)

1. ✨ click still improves; the arrow opens Reframe / Sharpen / Autocomplete; shortcuts work.
2. Sharpen a short prompt: progress card, then rewrite in place, lesson card with the four
   points, learnings pill toggles it, Original/Restore still work.
3. Reframe with a Claude helper: terms with verified links; Save to glossary; with another
   helper, links say "not verified".
4. Reframe a vague draft: "Did you mean" chips rerun it with that reading.
5. Type a prompt you sent before: ghost text appears, Tab accepts, Esc hides; `@`, `/`, `!`
   and `#` pickers still own Tab; the list shows after a pause.
6. Settings → Chat → Improve prompt: Reframe / Sharpen instructions with Reset; Autocomplete
   switch matches the menu switch.

## Issues and fixes

- Loading saved prompts on mount for autocomplete called the Tauri `invoke` in every
  composer and broke `Composer.pasteImage.test.ts` (it asserts no clipboard `invoke`). Saved
  prompts now load only once the draft has 3+ characters, like the `!` menu.
- `SettingsView.test.ts` "renders every indexed setting on the 'appearance' page" fails on the
  base commit too (pre-existing, not touched).

## Learnings

- Claude Code's `--tools WebSearch,WebFetch` plus `--allowedTools` limits an isolated helper
  to web tools; the helper still fails on any other `tool_use` (`helperMayUse`).
- Ghost text lives in the composer's existing highlight layer, so it shares the textarea's
  font, padding and wrapping without measuring the caret.
- Not built: the landing-site changelog entry (`hari-landing` is not in this session).

## Done
