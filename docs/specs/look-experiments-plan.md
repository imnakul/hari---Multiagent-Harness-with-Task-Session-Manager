# Review — Look experiments (L-443)

Branch `nakul/windows-support-upstream-0.16.0`. Medium: many small, independent switches.

## Goal

Try a set of look-and-feel ideas without committing to any. Each one is its own switch in
Settings → Experimentation, off by default. After trying them we move the keepers to their
proper place (Appearance, Chat, …) or delete them.

## The switches

| Key | Switch | What it does |
|---|---|---|
| `wallpaperDrift` | Wallpaper drift | The wallpaper pans and zooms very slowly (Ken Burns), 90 s each way. Transform only. |
| `wallpaperSlideshow` | Wallpaper slideshow | Picks images from a folder in turn, every N minutes (default 10), with a short fade through the base colour. Replaces the chosen wallpaper while on; off restores it. No effect (dither, ascii…) on slideshow frames. |
| `chatMood` | Chat mood glow | The chat pane glows softly while the agent works, flashes green when a turn ends, red when it ends with an error. |
| `projectColour` | Project colour | The chat takes the project's sidebar colour (the one set in the project menu): a thin wash at the top and the composer's edge. |
| `workingEdge` | Working edge | While the agent runs, a slow light travels round the composer border, in the project colour (else the accent). |
| `outlineColours` | Coloured prompt ticks | The prompt ticks on the chat's right edge are coloured: red for a turn with an error, green for one that edited files. |
| `glassGrain` | Grain texture | A 3% noise texture over the app, so flat surfaces read as a material. One still image. |
| `cursorLight` | Cursor light | A soft light follows the pointer over the glass. Moved with transform, updated once per frame. |
| `wordBlur` | Words ease in | Streamed words fade in from a slight blur, not only opacity. |
| `finishMoments` | Finish moments | A ring ripples from the composer when a turn ends; a task row glows when it turns Completed; the Go on summary line shows as a small card. |
| `wallpaperAccent` | Accent from wallpaper | The app accent is taken from the wallpaper's main colour (or the slideshow's frame). Off returns to the chosen accent. |
| `spotlight` | Spotlight while writing | While you type a long prompt (over 160 characters), the sidebars dim; they come back when you send or leave the composer. |
| `classicBlur` | Classic Windows blur (removed, L-461) | Windows only. The glass uses the older blur-behind (accent policy) instead of the Windows 11 system backdrop, which stopped drawing on this PC after the 27 Nov updates. |

All motion stops under reduced motion. Nothing animates width, height or position.

## Plan

- `src/features/settings/model/lookExperiments.ts`: the flags (same store as `displayPrefs`),
  the slideshow settings, and `initLookExperiments()` which mirrors each flag as an
  `fx-<key>` class on `<html>` and starts the global pieces (cursor light, spotlight,
  wallpaper accent, slideshow).
- `src/features/settings/model/wallpaperSlideshow.ts` and `wallpaperColour.ts` (dominant colour, pure + tested).
- `src/features/sessions/model/turnMood.ts`: `turnMood(busy, blocks)` + hook; `promptOutline` gets `turnMarks`.
- CSS in `src/styles/index.css`, one block per switch, all under `html.fx-…`.
- Small hooks in `SessionPane.tsx` (mood, project colour), `Composer.tsx` (`data-composer-busy`),
  `PromptOutline.tsx` (tick colour), `AgentTranscript.tsx` (Go on card marker),
  `SessionTasksTab.tsx` / `OverviewItemRow.tsx` (completed glow), `SettingsView.tsx` (switches).
- Rust: `set_window_glass_enabled` took an optional `classicBlur` (`Effect::Blur`); removed in L-461 because it drew black on current Windows 11.

## Risks

- Cursor light and grain sit over everything: `pointer-events: none`, compositor-only.
- Slideshow reads images through `read_wallpaper_base64`; a folder with no images shows a message.
- Spotlight must never dim the composer itself or a dialog.

## Checklist (manual, desktop)

1. Each switch turns on and off live, without a restart.
2. Drift and slideshow with a wallpaper; slideshow off brings the chosen wallpaper back.
3. Mood glow, working edge and the finish ripple on a real Claude turn; red after a failed turn.
4. Coloured ticks on a long chat with edits.
5. Grain and cursor light while maximized; no stutter when scrolling a long chat.
6. Accent from wallpaper changes with the slideshow and returns when off.
7. Spotlight on a long prompt; nothing dims for a short one.
8. Classic blur: the glass blurs what is behind the window, focused and unfocused.

## Done

All 13 switches built (2026-12-02). Notes from the build:
- Slideshow frames keep the chosen wallpaper effect (not plain, as first planned).
- Working edge animates a registered angle (`@property --fx-edge-angle`) for the rotating light; everything else is transform/opacity.
- Classic blur is sent to the native side only when on, so the default glass call is unchanged.
- The mood, working edge and ripple share one `data-turn-mood` on the chat pane; Composer.tsx is untouched.
- Tests: `turnMood.test.ts`, `wallpaperColour.test.ts`.

## Update 2026-12-02 (L-463, L-464)

Keepers moved to Settings → Appearance: Wallpaper group (Single / Slideshow mode, drift, accent from wallpaper) and Effects group (working edge, prompt ticks, grain, cursor light, spotlight, accent hover). Experimentation keeps Words ease in and Finish moments. Live (video) wallpapers added.
