import { useEffect, useRef } from "react";

import { useOffline } from "@/features/connection/ConnectionNotice";
import { useConnection } from "@/features/connection/ConnectionProvider";
import { useWorkspace } from "@/features/workspace/WorkspaceProvider";

import { flushOutbox, useOutbox } from "./outbox";

/**
 * Fork (Hari, L-505): sends the messages written while the computer was away,
 * once it answers again. Mounted once, inside the workspace.
 */
export function OutboxSync(): null {
  const { connected, pairing } = useConnection();
  const offline = useOffline();
  const { sendMessage } = useWorkspace();
  const desktop = pairing?.desktop.fingerprint;
  const waiting = useOutbox(desktop);
  const reachable = connected && !offline;
  const reachableRef = useRef(reachable);
  useEffect(() => {
    reachableRef.current = reachable;
  }, [reachable]);

  useEffect(() => {
    if (!reachable || !desktop || waiting.length === 0) return;
    void flushOutbox(desktop, sendMessage, () => reachableRef.current);
  }, [reachable, desktop, waiting, sendMessage]);

  return null;
}
