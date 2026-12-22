import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { revealPath } from "../../../platform/tauri/fs";
import { Toggle } from "../../../shared/ui/Toggle";
import { FolderOpen, LoaderCircle } from "../../../shared/ui/icons";
import { Group, Row } from "../../settings/ui/SettingsView";

const BUTTON =
  "flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-content/15 px-2.5 text-[12px] text-content/80 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:opacity-40";

type LinkStatus = {
  enabled: boolean;
  listening: boolean;
  status: string;
  port: number;
  paired: { name: string; at: number }[];
  code: { code: string; seconds: number } | null;
  folder: string;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function left(until: number, now: number): string {
  const seconds = Math.max(0, Math.round((until - now) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Settings → Resources → Chrome extension (fork, L-547): load the unpacked
 * extension, pair it with a one-time code, and turn the local link on or off.
 */
export function BrowserExtensionSettings(): ReactNode {
  const [status, setStatus] = useState<LinkStatus | null>(null);
  const [codeUntil, setCodeUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<"load" | "code" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const take = useCallback((next: LinkStatus): void => {
    setStatus(next);
    setCodeUntil(next.code ? Date.now() + next.code.seconds * 1000 : 0);
  }, []);

  const refresh = useCallback((): void => {
    void invoke<LinkStatus>("browser_link_status")
      .then(take)
      .catch(() => setStatus(null));
  }, [take]);

  useEffect(() => {
    refresh();
    // Without live updates the panel still loads and refreshes on its own actions.
    const unlisten = listen("monocode-browser-link-changed", refresh).catch(
      () => undefined,
    );
    return () => void unlisten.then((stop) => stop?.());
  }, [refresh]);

  // The code's countdown; it disappears when it runs out or is used.
  const code = status?.code && codeUntil > now ? status.code.code : null;
  useEffect(() => {
    if (!codeUntil) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= codeUntil) refresh();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [codeUntil, refresh]);

  const loadExtension = async (): Promise<void> => {
    setBusy("load");
    setMessage(null);
    try {
      const folder = await invoke<string>("browser_link_install_extension");
      await navigator.clipboard.writeText(folder).catch(() => undefined);
      void revealPath(folder);
      await invoke("browser_link_open_extensions_page").catch((error: unknown) => {
        setMessage(errorText(error));
      });
      setMessage(
        (current) =>
          current ??
          "In Chrome: turn on Developer mode (top right), click Load unpacked, and paste the folder path (copied).",
      );
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const newCode = async (): Promise<void> => {
    setBusy("code");
    try {
      take(await invoke<LinkStatus>("browser_link_pair_code"));
      setNow(Date.now());
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const paired = status?.paired.length ?? 0;
  const pairDescription = code
    ? `Type this code in the extension (click its icon in Chrome). Works once; ${left(codeUntil, now)} left.`
    : paired
      ? `Paired with ${paired === 1 ? "1 browser" : `${paired} browsers`}.`
      : "Not paired yet. Get a code, then type it in the extension.";

  return (
    <Group
      id="resources-extension"
      title="Chrome extension"
      description="Right-click a picture, video, selected text, link or page in Chrome and choose Save to Hari. Chrome doesn't let apps add extensions, so you load it once yourself."
    >
      <Row
        label="Install"
        description={
          message ??
          "Opens Chrome's extensions page and shows the extension's folder, with its path copied."
        }
      >
        <button
          type="button"
          className={BUTTON}
          disabled={busy === "load"}
          onClick={() => void loadExtension()}
        >
          {busy === "load" ? (
            <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
          ) : null}
          Load extension
        </button>
        {status?.folder ? (
          <button
            type="button"
            aria-label="Show the extension's folder"
            title="Show the extension's folder"
            className={BUTTON}
            onClick={() =>
              void invoke<string>("browser_link_install_extension")
                .then((folder) => revealPath(folder))
                .catch((error: unknown) => setMessage(errorText(error)))
            }
          >
            <FolderOpen aria-hidden className="size-3.5" />
          </button>
        ) : null}
      </Row>
      <Row label="Pair" description={pairDescription}>
        {code ? (
          <span
            aria-live="polite"
            className="select-all font-mono text-[15px] tracking-[0.2em] text-content tabular-nums"
          >
            {code}
          </span>
        ) : null}
        <button
          type="button"
          className={BUTTON}
          disabled={busy === "code"}
          onClick={() => void newCode()}
        >
          {busy === "code" ? (
            <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
          ) : null}
          {code ? "New code" : "Get a code"}
        </button>
        {paired && !code ? (
          <button
            type="button"
            className={`${BUTTON} text-red-400 hover:bg-red-400/10 hover:text-red-400`}
            onClick={() =>
              void invoke<LinkStatus>("browser_link_unpair")
                .then(take)
                .catch((error: unknown) => setMessage(errorText(error)))
            }
          >
            Unpair
          </button>
        ) : null}
      </Row>
      <Row
        label="Allow saves from Chrome"
        description={
          status
            ? status.enabled
              ? status.status
              : "Off. The extension says Hari isn't reachable."
            : "Loading…"
        }
      >
        <Toggle
          label="Allow saves from Chrome"
          on={status?.enabled ?? false}
          onChange={(enabled) =>
            void invoke<LinkStatus>("browser_link_configure", { enabled })
              .then(take)
              .catch((error: unknown) => setMessage(errorText(error)))
          }
        />
      </Row>
    </Group>
  );
}
