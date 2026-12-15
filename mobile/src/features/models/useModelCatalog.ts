import Storage from "expo-sqlite/kv-store";
import { useEffect, useState } from "react";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { useWorkspace } from "@/features/workspace/WorkspaceProvider";

import type { ModelCatalog } from "./types";

// The last catalog seen per project or session, so a page pushed from another
// that had it shows at once while it refreshes.
const lastCatalog = new Map<string, ModelCatalog>();

/** Fork (Hari, L-499): a project's catalog kept on the phone, per computer. */
const STORE_PREFIX = "hari.modelCatalog.v1:";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Only this app writes it, but an older or damaged copy is dropped, not shown. */
function isCatalog(value: unknown): value is ModelCatalog {
  return (
    isRecord(value) &&
    Array.isArray(value.harnesses) &&
    Array.isArray(value.models) &&
    Array.isArray(value.runtimeModes) &&
    isRecord(value.current) &&
    typeof value.current.harness === "string" &&
    typeof value.current.model === "string"
  );
}

function readStored(key: string): ModelCatalog | null {
  try {
    const raw = Storage.getItemSync(STORE_PREFIX + key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isCatalog(parsed) ? parsed : null;
  } catch {
    // A missing or unreadable copy is the same as none.
    return null;
  }
}

/**
 * A project's models from the desktop, with what a new session there, or the
 * given conversation, runs with: the last ones seen until they arrive.
 *
 * Fork (Hari, L-499): a project's catalog (no conversation) is also kept on
 * the phone, so a new chat or a schedule can pick a model while the computer
 * is off. `stale` says the list shown is that copy, not the computer's answer.
 */
export function useModelCatalog(
  projectId: string | undefined,
  conversationId?: string,
): { catalog: ModelCatalog | null; error: string | null; stale: boolean } {
  const { listModels } = useWorkspace();
  const desktop = useConnection().pairing?.desktop.fingerprint;
  const key = `${desktop}\n${projectId}\n${conversationId ?? ""}`;
  // Sessions change their model on the computer, so only a project's is kept.
  const keeps = !!desktop && !!projectId && !conversationId;
  const [loaded, setLoaded] = useState<{
    key: string;
    catalog: ModelCatalog;
  } | null>(null);
  const [failure, setFailure] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [stored] = useState(() => new Map<string, ModelCatalog | null>());
  const fromStore = () => {
    if (!keeps) return null;
    if (!stored.has(key)) stored.set(key, readStored(key));
    return stored.get(key) ?? null;
  };
  const fresh = loaded?.key === key ? loaded.catalog : null;
  const catalog = projectId ? (fresh ?? lastCatalog.get(key) ?? fromStore()) : null;
  const error = failure?.key === key ? failure.message : null;

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    listModels(projectId, conversationId).then(
      (next) => {
        lastCatalog.set(key, next);
        if (keeps) {
          stored.set(key, next);
          try {
            Storage.setItemSync(STORE_PREFIX + key, JSON.stringify(next));
          } catch {
            // Kept for the next time only; this one is shown either way.
          }
        }
        if (cancelled) return;
        setLoaded({ key, catalog: next });
        setFailure(null);
      },
      (reason) => {
        if (!cancelled)
          setFailure({
            key,
            message: reason instanceof Error ? reason.message : String(reason),
          });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projectId, conversationId, key, keeps, listModels, stored]);

  return { catalog, error, stale: !fresh && !!catalog && !!error };
}
