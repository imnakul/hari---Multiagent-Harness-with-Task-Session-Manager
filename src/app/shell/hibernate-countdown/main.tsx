// Fork (Hari, L-489): first, so storage is renamed before anything reads it.
import "../../../platform/legacy/importLegacyStorage";
import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { installNativeContextMenuGuard } from "../../../shared/lib/nativeContextMenu";
import {
  applyAccentColor,
  applyThemeDarkLightness,
  applyThemeLightLightness,
  applyThemePreference,
  applyThemeTint,
  applyUiFont,
  applyUiFontSize,
  applyWindowGlassStrength,
  applyWorkspaceTheme,
  loadAccentColor,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemeLightLightness,
  loadThemePreference,
  loadThemeSaturation,
  loadUiFont,
  loadUiFontSize,
  loadWindowGlassStrength,
  loadWorkspaceTheme,
} from "../../../features/settings/model/appearance";
import { HibernateCountdown } from "./HibernateCountdown";
import "../../../styles/index.css";

/**
 * Fork (L-468): the app's theme, accent and font, as the Share bar applies
 * them (Acrylic blurs the desktop behind, so the card uses the glass tint).
 * Re-applied whenever a countdown starts, since a workspace window may have
 * changed them.
 */
function applyAppearance(): void {
  document.documentElement.classList.add("composer-native-glass");
  applyWindowGlassStrength(loadWindowGlassStrength());
  applyAccentColor(loadAccentColor());
  applyThemeTint(loadThemeHue(), loadThemeSaturation());
  applyThemeDarkLightness(loadThemeDarkLightness());
  applyThemeLightLightness(loadThemeLightLightness());
  applyWorkspaceTheme(loadWorkspaceTheme());
  applyUiFont(loadUiFont());
  applyUiFontSize(loadUiFontSize());
  const scheme = applyThemePreference(loadThemePreference());
  void getCurrentWindow()
    .setTheme(scheme)
    .catch(() => undefined);
}

applyAppearance();
installNativeContextMenuGuard();

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <HibernateCountdown onCountdown={applyAppearance} />
    </React.StrictMode>,
  );
}
