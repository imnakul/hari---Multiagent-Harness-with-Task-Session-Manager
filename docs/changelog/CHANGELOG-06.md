# Changelog 06 — MonoCode Windows fork

## 2026-12-01 10:06 IST — Release 0.16.0-local80
- Type: chore
- Why: user asked to release.
- What: version 0.16.0-local80, carrying L-431 (Antigravity chats run on `agy acp`: approvals, questions, Plan, every permission mode, cancel, images, real tool rows, context meter; the provider is now shown as "Antigravity"), L-430 (Share panel pops in and out) and L-429 (justfile with every repo command and backups). New `docs/DECISIONS.md`.
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after 02d0813d
- Verified: desktop tsc ✅; vitest src 7952 passed, 1 failed under load (iconCatalog, passes alone) ✅; src/shared 257 ✅; cargo check ✅; cargo test harness 33 ✅ | Hari: one label string, tsc/lint not run (mobile node_modules missing here) | manual: the L-431 desktop checklist in CHANGELOG-05

## 2026-12-01 10:04 IST — The Antigravity provider is shown as "Antigravity" (L-431)
- Type: change
- What: The provider that runs Google's agy is now called "Antigravity" instead of "Antigravity CLI" everywhere you see it: the model picker tab, Settings → Providers, MCP settings, the usage footer, Aside's model list, error messages and Hari's session filter. Nothing stored changes: its id stays `antigravity-cli`, so chats, settings, automations and usage keep working. The activity tracker still says "Antigravity CLI (agy)", because it means the agy program itself.
- Why: user asked; since L-431 the provider runs agy's ACP mode, and "CLI" read like the old limited mode.
- Files: [session.ts](../../src/features/sessions/model/session.ts) (`HARNESS_TITLE`), [mcp.ts](../../src/features/settings/model/mcp.ts), [UsageFooter.tsx](../../src/app/shell/UsageFooter.tsx), [availability.ts](../../src/integrations/harness/core/availability.ts), [helperIsolation.ts](../../src/integrations/harness/core/helperIsolation.ts), [McpSettings.tsx](../../src/features/settings/ui/McpSettings.tsx), [AsideLinkSettings.tsx](../../src/features/aside-link/ui/AsideLinkSettings.tsx), [SettingsView.tsx](../../src/features/settings/ui/SettingsView.tsx), provider messages in `antigravity-cli/*.ts`, `antigravityCliAgents.ts`, `antigravityCliUsage.ts`, [harness.rs](../../src-tauri/src/harness.rs), [antigravity_cli.rs](../../src-tauri/src/antigravity_cli.rs), Hari [SessionFilterMenu.tsx](../../mobile/src/features/sessions/SessionFilterMenu.tsx); label checks in 4 test files
- Decision: [DECISIONS.md — Antigravity keeps the id](../DECISIONS.md#2026-12-01--antigravity-keeps-the-id-antigravity-cli-shown-as-antigravity); also records why L-431 runs on `agy acp`. New `docs/DECISIONS.md`, with a Records rule in `WORKING-AGREEMENT.md`.
- Commit: 02d0813d
- Verified: desktop tsc ✅; vitest src 7952 passed, 1 failed under load (iconCatalog timeout, passes alone 5/5) ✅; Hari tsc/lint not run here (mobile `node_modules` missing on this machine; one string changed); manual: the label in the picker, Settings and Hari
