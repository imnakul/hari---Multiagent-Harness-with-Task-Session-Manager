import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  insertSavedPrompt,
  promptTokenAt,
  type PromptToken,
} from "../../prompts/model/savedPrompts";
import { searchResources, type Resource } from "../model/resourceModel";
import { allResources, useResources } from "../model/resourceStore";
import { ALT, MOD } from "../../../platform/tauri/platform";
import {
  keybindingPressed,
  keybindingShortcutLabel,
  RESOURCES_ATTACH_COMMAND,
  type ShortcutEvent,
} from "../../settings/model/settings";

/** Mod+Alt+E (L-536) opens the Resources picker, by physical key. */
export function isAttachResourceShortcut(event: ShortcutEvent): boolean {
  return keybindingPressed(
    RESOURCES_ATTACH_COMMAND,
    event,
    (event.metaKey || event.ctrlKey) &&
      event.altKey &&
      !event.shiftKey &&
      event.code === "KeyE",
  );
}

/** The picker's shortcut for menus, or null when turned off. */
export function attachResourceShortcutLabel(): string | null {
  return keybindingShortcutLabel(RESOURCES_ATTACH_COMMAND, `${MOD}${ALT}E`);
}

/** `~` opens the quick Resources list (fork, L-530). */
export const RESOURCE_TRIGGER = "~";
const LIMIT = 8;

/**
 * `~word` lists matching resources: only after a space or at the start, and
 * only once a letter or digit follows, so `~/projects` and `~` alone stay
 * text. Enter or Tab attaches the highlighted one and removes `~word`.
 */
export function resourceTokenAt(
  text: string,
  cursor: number,
): PromptToken | null {
  const token = promptTokenAt(text, cursor, RESOURCE_TRIGGER);
  if (!token || !/^[\p{L}\p{N}]/u.test(token.query)) return null;
  return token;
}

export type ResourceTokenMenuState = {
  open: boolean;
  query: string;
  matches: Resource[];
  active: number;
  setActive: (index: number) => void;
  pick: (resource: Resource) => void;
};

/**
 * The `~` list for a textarea composer. Same contract as the `#` task
 * picker: call `sync` after input, clicks and caret moves; route keys
 * through `onKeyDown` first; render `<ResourceTokenMenu state={menu} />`.
 */
export function useResourceTokenMenu({
  apply,
  onAttach,
  onBrowse,
}: {
  apply: (text: string, cursor: number) => void;
  onAttach: (resources: Resource[]) => void;
  /** "Browse all" in the list: opens the Resources panel. */
  onBrowse?: () => void;
}): ResourceTokenMenuState & {
  sync: (field: HTMLTextAreaElement) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  close: () => void;
  browse: () => void;
} {
  const [wanted, setWanted] = useState(false);
  const library = useResources(wanted);
  const [token, setToken] = useState<PromptToken | null>(null);
  const tokenRef = useRef<PromptToken | null>(null);
  const [active, setActive] = useState(0);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const dismissedAt = useRef<number | null>(null);

  const matches = useMemo(
    () =>
      token
        ? searchResources(allResources(library), token.query, "all").slice(
            0,
            LIMIT,
          )
        : [],
    [library, token],
  );
  const open =
    token !== null && library.status === "ready" && matches.length > 0;

  const sync = useCallback((element: HTMLTextAreaElement) => {
    field.current = element;
    const next =
      element.selectionStart === element.selectionEnd
        ? resourceTokenAt(element.value, element.selectionStart ?? 0)
        : null;
    if (next?.start !== dismissedAt.current) dismissedAt.current = null;
    const shown = next && dismissedAt.current === null ? next : null;
    if (shown) setWanted(true);
    const current = tokenRef.current;
    if (current?.query !== shown?.query || current?.start !== shown?.start)
      setActive(0);
    tokenRef.current = shown;
    setToken(shown);
  }, []);

  const close = useCallback(() => {
    tokenRef.current = null;
    setToken(null);
  }, []);

  /** Removes `~word` from the text. */
  const removeToken = useCallback((): void => {
    const element = field.current;
    const current = tokenRef.current;
    if (!element || !current) return;
    const result = insertSavedPrompt(element.value, current, "");
    tokenRef.current = null;
    setToken(null);
    apply(result.text.replace(/ {2,}/g, " "), result.cursor);
  }, [apply]);

  const pick = useCallback(
    (resource: Resource) => {
      removeToken();
      onAttach([resource]);
    },
    [onAttach, removeToken],
  );

  const browse = useCallback(() => {
    removeToken();
    onBrowse?.();
  }, [onBrowse, removeToken]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open || event.nativeEvent.isComposing) return false;
    const count = matches.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + step + count) % count);
      return true;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismissedAt.current = token?.start ?? null;
      close();
      return true;
    }
    if (
      (event.key === "Enter" || event.key === "Tab") &&
      !event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      pick(matches[Math.min(active, count - 1)]!);
      return true;
    }
    return false;
  };

  return {
    open,
    query: token?.query ?? "",
    matches,
    active,
    setActive,
    pick,
    sync,
    onKeyDown,
    close,
    browse,
  };
}
