import { useEffect } from "react";
import { detectProjectLogos } from "../model/projectLogos";
import {
  knownProjectPaths,
  subscribeProjectPathsChanged,
} from "../model/recents";

/** Let the window settle first; the scan reads a few files per project. */
const START_DELAY_MS = 4000;

const scanned = new Set<string>();
let queue: Promise<unknown> = Promise.resolve();

function scanNew(): void {
  const fresh = knownProjectPaths().filter((path) => !scanned.has(path));
  if (fresh.length === 0) return;
  for (const path of fresh) scanned.add(path);
  queue = queue.then(() => detectProjectLogos(fresh)).catch((error: unknown) => {
    console.warn("Project logo scan failed:", error);
  });
}

/**
 * Fork (L-428): finds each project's own logo once per app run, shortly after
 * launch, and for every project added later. Scans run one after another.
 */
export function useProjectLogoDetection(): void {
  useEffect(() => {
    const timer = window.setTimeout(scanNew, START_DELAY_MS);
    const unsubscribe = subscribeProjectPathsChanged(scanNew);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, []);
}
