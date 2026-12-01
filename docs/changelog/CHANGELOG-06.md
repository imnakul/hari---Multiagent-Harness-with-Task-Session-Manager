# Changelog 06 — MonoCode Windows fork

## 2026-12-01 19:01 IST — Release 0.16.0-local81
- Type: chore
- Why: user asked to push and release.
- What: version 0.16.0-local81, carrying L-432 (Zen Phone tab), L-433 (Share text selects on computer and phone), L-434 (rounded window corners on Windows 11) and the L-431 fix that makes XHigh a Reasoning level for Antigravity.
- Files: version files (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`)
- Commit: release commit after e13e9ce6
- Verified: desktop tsc ✅; full vitest 8489 ✅; cargo check ✅ | Hari tsc/lint not run (mobile node_modules missing here) | manual: the L-432–L-434 checklist in the entry below

## 2026-12-01 17:00 IST — Zen: Phone is a tab; Share text selects; rounded window corners (L-432, L-433, L-434)
- Type: feature
- What: In Zen, Share with the phone is now a Phone tab next to Chat, Tasks, Notes and Automations. It fills the panel like those tools instead of opening a pop-up over it, and its title-bar button is gone in Zen. Anything that opened Share (shortcut, arrival toast, phone banner) now picks the tab. The tab shows a dot when the phone has sent something unseen. Share messages on the computer can now be selected and copied in part. On the phone, a message's hold menu has "Select text", which opens the same select page as a chat reply. The window has rounded corners on Windows 11 while it is not maximized or snapped.
- Why: user asked for Phone to sit with the Zen tools and open natively, for rounded corners on a floating window, and to copy part of a Share message on both devices.
- Files: [zenPanes.ts](../../src/features/zen/model/zenPanes.ts) (`ZenTool` "phone"), [ZenView.tsx](../../src/features/zen/ui/ZenView.tsx) (`TOOLS`, tab dot, `WindowControls share={false}`), [ZenView.test.ts](../../src/features/zen/ui/ZenView.test.ts), [WindowControls.tsx](../../src/app/shell/WindowControls.tsx) (`share` prop), [ShareButton.tsx](../../src/features/mobile/ui/ShareButton.tsx) (`useShareUnseen`), [SharePanel.tsx](../../src/features/mobile/ui/SharePanel.tsx) (`ShareTab`), [App.tsx](../../src/app/App.tsx) (Zen routes Share to the tab; no overlay in Zen), [ShareBubble.tsx](../../src/features/mobile/ui/ShareBubble.tsx) (`select-text`), Hari [SharePanel.tsx](../../mobile/src/features/share/SharePanel.tsx) (Select text item), [SelectTextSheet.tsx](../../mobile/src/features/sessions/SelectTextSheet.tsx) (`blockId` optional), [window.rs](../../src-tauri/src/window.rs) (`round_windows_corners`)
- Commit: e13e9ce6
- Verified: tsc ✅; full vitest 8489 ✅ (a first run had 1 flaky failure; its unhandled Tauri `listen` errors from ShareButton in app-view tests exist before this change too); cargo check ✅; rustfmt --check window.rs ✅; Hari tsc not run (no mobile node_modules) | manual: Zen Phone tab, toast/banner opens the tab, partial copy on desktop and phone, corners floating vs maximized

## 2026-12-01 13:07 IST — Antigravity: XHigh is a Reasoning level, not a second model (L-431)
- Type: fix
- What: The Antigravity model list showed "Gemini 4 Hydrogen" and "Gemini 4 Hydrogen (XHigh)" as two models. agy now offers only Gemini 4 Hydrogen, in four thinking levels (Low, Medium, High, XHigh); Gemini 3.8 Flash is no longer in agy's own list (`agy models` and `agy acp` both return only Hydrogen). The four levels are now one model with a Reasoning choice of Low, Medium, High or Extra High. A chat saved on the old XHigh entry keeps running XHigh.
- Why: user saw two models where the CLI listed four and asked where the rest went.
- Files: [antigravityCliProtocol.ts](../../src/integrations/harness/providers/antigravity-cli/antigravityCliProtocol.ts) (`EFFORTS`, `VARIANT`, `EFFORT_LABEL`), [antigravityCliProtocol.test.ts](../../src/integrations/harness/providers/antigravity-cli/antigravityCliProtocol.test.ts) (agy 1.5.21 list)
- Commit: bedb09d1
- Verified: tsc ✅; antigravity-cli + sessions + app/shell tests 2384 ✅ | manual: the picker shows one Gemini 4 Hydrogen with Extra High under Reasoning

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
