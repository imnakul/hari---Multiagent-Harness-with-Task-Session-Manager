import {
  keybindingPressed,
  matchCustomKeybinding,
  type ShortcutEvent,
} from "./settings";

type AppShortcutEvent = ShortcutEvent & {
  key: string;
  isComposing: boolean;
};

/** command, key, and whether Shift must be held. */
const APP_SHORTCUTS: [string, string, boolean][] = [
  ["App: New Window", "n", true],
  ["App: Open Project", "o", false],
  ["App: Toggle Sidebar", "b", false],
  ["App: Toggle Session Sidebar", "b", true],
  ["App: Toggle Sakha", "i", false],
  ["App: Toggle Focus", "e", true],
  ["App: Toggle Session Panel", "o", true],
  // Fork (L-207): the Browser side panel beside the chat.
  ["App: Toggle Browser Panel", "u", true],
  ["App: Go to File", "p", false],
  ["App: Command Palette", "p", true],
  ["View: Reload", "r", true],
  ["App: Search", "k", false],
  ["App: Settings", ",", false],
  ["App: Find in Files", "f", true],
];

/**
 * Fork (L-230): Mod+Alt chords, matched by physical key since Alt (Option)
 * changes the typed character on macOS.
 */
const ALT_SHORTCUTS: [string, string][] = [["App: Zen Mode", "KeyZ"]];

const APP_COMMANDS = new Set([
  ...APP_SHORTCUTS.map(([command]) => command),
  ...ALT_SHORTCUTS.map(([command]) => command),
]);

/**
 * Which app command a key press should run, or null. Ignores the event during
 * IME composition so a chord cannot interrupt a composition, and honours a
 * rebound or disabled shortcut through `keybindingPressed`.
 */
export function resolveAppShortcut(event: AppShortcutEvent): string | null {
  if (event.isComposing) return null;
  // A rebound chord is resolved before the default table, otherwise recording
  // a new combination could never fire, and it may legitimately be Alt-only.
  const custom = matchCustomKeybinding(event);
  if (custom && APP_COMMANDS.has(custom))
    return keybindingPressed(custom, event, false) ? custom : null;
  if (!event.metaKey && !event.ctrlKey) return null;
  if (event.altKey) {
    if (event.shiftKey) return null;
    for (const [command, code] of ALT_SHORTCUTS) {
      if (event.code !== code) continue;
      return keybindingPressed(command, event, true) ? command : null;
    }
    return null;
  }
  const key = event.key.toLowerCase();
  for (const [command, expected, shift] of APP_SHORTCUTS) {
    if (key !== expected || event.shiftKey !== shift) continue;
    return keybindingPressed(command, event, true) ? command : null;
  }
  return null;
}
