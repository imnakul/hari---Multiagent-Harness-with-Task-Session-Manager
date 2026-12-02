/**
 * Fork (L-449): above the composer of a chat Aside runs. A quiet line says
 * messages go through Aside; when Aside can't take one, it says so with Open
 * Aside and Retry, keeping the text.
 */
import { invoke } from "@tauri-apps/api/core";
import { useState, useSyncExternalStore, type ReactElement } from "react";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { asideChatFor, asideChatsVersion, subscribeAsideChats } from "../model/asideConversations";
import { resumeInAside } from "../model/asideResume";
import {
  asideSendProblem,
  clearAsideSendProblem,
  subscribeAsideSend,
  type AsideSendProblem,
} from "../model/asideSendState";

export function AsideLinkBar({
  sessionId,
  busy,
}: {
  sessionId: string;
  busy: boolean;
}): ReactElement | null {
  useSyncExternalStore(subscribeAsideChats, asideChatsVersion);
  const problem = useSyncExternalStore<AsideSendProblem | undefined>(subscribeAsideSend, () =>
    asideSendProblem(sessionId),
  );
  const [opening, setOpening] = useState(false);
  const chat = asideChatFor(window.localStorage, sessionId);
  if (!chat) return null;
  if (!problem)
    return (
      <div className="px-4 pb-1 text-[11px] text-content/45">
        Linked to an Aside chat · messages go through Aside
      </div>
    );
  const openAside = async () => {
    setOpening(true);
    try {
      await invoke("aside_link_open_app");
    } catch {
      // Aside isn't installed or the link didn't open; the message stays.
    } finally {
      setOpening(false);
    }
  };
  return (
    <div
      role="alert"
      className="mx-2 mb-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-content/10 bg-content/5 px-3 py-2 text-[12px] backdrop-blur-md"
    >
      <div className="min-w-0 flex-1">
        <div className="font-medium text-content/85">Open Aside to continue this chat</div>
        <div className="truncate text-content/55" title={problem.message}>
          {problem.message}
        </div>
      </div>
      <SecondaryButton disabled={opening} onClick={() => void openAside()}>
        Open Aside
      </SecondaryButton>
      <SecondaryButton
        onClick={() => void resumeInAside(sessionId, chat.chat, problem.text, busy)}
      >
        Retry
      </SecondaryButton>
      <SecondaryButton aria-label="Dismiss" onClick={() => clearAsideSendProblem(sessionId)}>
        ×
      </SecondaryButton>
    </div>
  );
}
