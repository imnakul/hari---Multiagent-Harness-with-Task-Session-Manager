import { useEffect, useState } from "react";

import { useConnection } from "@/features/connection/ConnectionProvider";

type Command = <T>(method: string, params?: object) => Promise<T>;

/** Every project's logo a phone shows at once fits; each is a small PNG. */
const CACHE_LIMIT = 64;
const requests = new Map<string, Promise<string>>();
/** Logos already here, so a face shows its logo on its first frame. */
const ready = new Map<string, string>();

function cacheKey(projectId: string, token: string): string {
  return `${projectId}\n${token}`;
}

function isLogoImage(value: unknown): value is { mimeType: string; data: string } {
  if (!value || typeof value !== "object") return false;
  const { mimeType, data } = value as Record<string, unknown>;
  return (
    typeof mimeType === "string" &&
    mimeType.startsWith("image/") &&
    typeof data === "string" &&
    data.length > 0
  );
}

/**
 * Fork (Hari, L-428): a project's logo from the desktop as a data URI, fetched
 * once per version (`token`, which the desktop changes with the logo) and kept
 * while it is recent. A failed fetch is forgotten, so a later look retries.
 */
export function loadProjectLogo(command: Command, projectId: string, token: string): Promise<string> {
  const key = cacheKey(projectId, token);
  const hit = requests.get(key);
  if (hit) return hit;
  const request = command<unknown>("project.logo", { projectId }).then((image) => {
    if (!isLogoImage(image)) throw new Error("The desktop sent no logo");
    const uri = `data:${image.mimeType};base64,${image.data}`;
    ready.set(key, uri);
    return uri;
  });
  requests.set(key, request);
  request.catch(() => {
    if (requests.get(key) === request) requests.delete(key);
  });
  while (requests.size > CACHE_LIMIT) {
    const oldest = requests.keys().next().value;
    if (oldest === undefined) break;
    requests.delete(oldest);
    ready.delete(oldest);
  }
  return request;
}

/** For tests: forget every cached logo. */
export function clearProjectLogos(): void {
  requests.clear();
  ready.clear();
}

/**
 * The project's logo as a data URI once it is here; `undefined` while it loads,
 * when it fails, or when the project has none (an older desktop sends none).
 */
export function useProjectLogo(project: { id: string; logo?: unknown }): string | undefined {
  const { command } = useConnection();
  const token = typeof project.logo === "string" && project.logo ? project.logo : undefined;
  const key = token ? cacheKey(project.id, token) : undefined;
  const [loaded, setLoaded] = useState<{ key: string; uri: string } | undefined>();
  useEffect(() => {
    if (!token || !key || ready.has(key)) return;
    let live = true;
    loadProjectLogo(command, project.id, token).then(
      (uri) => {
        if (live) setLoaded({ key, uri });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [command, project.id, token, key]);
  if (!key) return undefined;
  return ready.get(key) ?? (loaded?.key === key ? loaded.uri : undefined);
}
