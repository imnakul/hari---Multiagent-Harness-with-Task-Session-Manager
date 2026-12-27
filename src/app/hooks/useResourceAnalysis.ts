import { useEffect, useRef } from "react";
import { canResearchOnly } from "../../integrations/harness/core/researchOnly";
import { structuredClaude } from "../../integrations/harness/providers/claude/claudeInteractiveProtocol";
import type { ControlOutcome } from "../../features/orchestration/model/orchestration";
import {
  HARNESS_TITLE,
  newSession,
  type HarnessId,
  type Session,
} from "../../features/sessions/model/session";
import { isHarnessId } from "../../features/sessions/model/models";
import {
  currentAnalysisRun,
  enqueueAnalysis,
  finishAnalysis,
  getAnalysisQueue,
  onAnalysisStop,
  setAnalysisRun,
  subscribeAnalysisQueue,
  takeNextAnalysis,
} from "../../features/resources/model/resourceAnalysis";
import {
  awaitsContent,
  fetchQueue,
} from "../../features/resources/model/resourceFetch";
import { videoQueue } from "../../features/resources/model/resourceVideo";
import {
  isAnalysable,
  mediaKind,
  type Resource,
} from "../../features/resources/model/resourceModel";
import {
  duePushTime,
  loadResourceSettings,
  loadSyncRecord,
  updateSyncRecord,
  type AnalysisSettings,
} from "../../features/resources/model/resourceSettings";
import {
  allResources,
  findResource,
  getResourceState,
  loadResources,
  saveResource,
  subscribeResources,
} from "../../features/resources/model/resourceStore";
import {
  parseAnalysisReply,
  resourceAnalysisPrompt,
} from "../../features/resources/model/resourceTool";
import { resourcesToolHost } from "../../features/resources/model/resourceToolHost";

/** Pictures handed to a provider that can't open files itself. */
const MAX_PICTURES = 4;

const TICK_MS = 60_000;
const POLL_MS = 2_000;
/** Working time one item may take before it counts as failed. */
export const ANALYSIS_TIMEOUT_MS = 6 * 60_000;

/** How long a new save may wait for its page to start (offline, fetching off). */
export const CONTENT_WAIT_MS = 2 * 60_000;

/** Only the newest runner in a window works the queue (hot reload). */
const OWNER = "__resourceAnalysisRunner";
type OwnedWindow = Window & { [OWNER]?: symbol };

export type ResourceAnalysisHost = {
  sessions(): Session[];
  /** Adds a hidden session to the app's state. */
  add(session: Session): void;
  /** Sends a turn, with pictures by path, and resolves once it settles. */
  run(
    sessionId: string,
    prompt: string,
    pictures: string[],
  ): Promise<ControlOutcome>;
  /** Stops a session if it is busy, then deletes it. */
  remove(sessionId: string): Promise<void>;
  /** Automatic runs (schedule, idle, new saves) start in one window only. */
  automatic: boolean;
};

/**
 * Whether the chosen provider can be held to research only. Automatic runs
 * don't start otherwise, so they never mark a whole library as failed.
 */
function canRun(settings: Pick<AnalysisSettings, "harness">): boolean {
  return canResearchOnly(chosenHarness(settings));
}

/** The provider to run with; Claude when the saved one no longer exists. */
function chosenHarness({ harness }: Pick<AnalysisSettings, "harness">): HarnessId {
  return isHarnessId(harness) ? harness : "claude";
}

/** Items an automatic run picks: not analysed, not failed before, of the chosen types. */
export function automaticCandidates(
  resources: readonly Resource[],
  settings: Pick<AnalysisSettings, "types">,
): string[] {
  return resources
    .filter(
      (resource) =>
        isAnalysable(resource) &&
        resource.analysis?.status !== "failed" &&
        (!settings.types.length || settings.types.includes(resource.type)),
    )
    .map((resource) => resource.id);
}

/**
 * Whether the agents have been quiet long enough for an idle run: nothing
 * busy now and nothing busy for `idleMinutes`.
 */
export function idleFor(
  lastBusyAt: number,
  idleMinutes: number,
  now: number,
): boolean {
  return now - lastBusyAt >= idleMinutes * 60_000;
}

/**
 * Fork (L-534): works the AI analysis queue in hidden sessions, one item at a
 * time, and starts automatic runs (at set times, when the agents are idle,
 * or for new saves) as Settings → Resources asks. The items hold text from
 * strangers, so the session is research-only (L-583): it searches, opens pages
 * and reads the item's folder, and replies with the result, which is saved
 * here. A run that ends without one is stored as failed (unless an earlier
 * analysis is there to keep).
 */
export function useResourceAnalysis(host: ResourceAnalysisHost, enabled = true) {
  const hostRef = useRef(host);
  hostRef.current = host;

  useEffect(() => {
    if (!enabled) return;
    const owner = Symbol("resource-analysis");
    (window as OwnedWindow)[OWNER] = owner;
    let stopped = false;
    let draining = false;
    let stopRequested = false;
    let lastBusyAt = Date.now();
    let known: Set<string> | null = null;
    /** New saves waiting for their page or transcript: id to when they came. */
    const waiting = new Map<string, number>();
    const mine = () => !stopped && (window as OwnedWindow)[OWNER] === owner;

    const analyse = async (id: string): Promise<void> => {
      const host = hostRef.current;
      await loadResources();
      const resource = findResource(id);
      if (!resource?.dir || resource.linked) {
        finishAnalysis(id, "failed");
        return;
      }
      const settings = loadResourceSettings().analysis;
      const harness = chosenHarness(settings);
      const model = settings.model.trim() || undefined;
      const base = newSession(harness, resource.dir, model, "supervised");
      const session: Session = {
        ...base,
        modelSettings: structuredClaude(harness, base.modelSettings),
        title: `Resources · ${resource.title}`,
        ephemeral: true,
        researchOnly: true,
      };
      const pictures =
        harness === "codex"
          ? resource.media
              .filter((media) => mediaKind(media.file) === "image")
              .slice(0, MAX_PICTURES)
              .map((media) => `${resource.dir}/${media.file}`)
          : [];
      setAnalysisRun({
        itemId: id,
        sessionId: session.id,
        provider: harness,
        ...(model ? { model } : {}),
        startedAt: Date.now(),
      });
      let outcome: ControlOutcome;
      let written = false;
      try {
        if (!canResearchOnly(harness))
          throw new Error(
            `${HARNESS_TITLE[harness]} can't be limited to reading and searching. Choose Claude, Codex or OpenCode in Settings → Resources.`,
          );
        host.add(session);
        outcome = await watch(host, session.id, () =>
          host.run(session.id, resourceAnalysisPrompt(resource), pictures),
        );
        const update =
          outcome.status === "completed" && !stopRequested
            ? parseAnalysisReply(outcome.text, id)
            : null;
        if (update) {
          await resourcesToolHost.update(update);
          written = true;
        }
      } catch (error) {
        outcome = {
          status: "failed",
          text: "",
          error: error instanceof Error ? error.message : String(error),
        };
      }
      setAnalysisRun(null);
      await host.remove(session.id).catch(() => undefined);
      if (stopRequested) {
        finishAnalysis(id, "stopped");
        return;
      }
      if (written) {
        finishAnalysis(id, "done");
        return;
      }
      const after = findResource(id);
      // Keep an earlier finished analysis; otherwise record why it failed.
      if (after && after.analysis?.status !== "done") {
        await saveResource(
          {
            ...after,
            analysis: {
              status: "failed",
              at: Date.now(),
              provider: harness,
              ...(model ? { model } : {}),
              error:
                outcome.status === "completed"
                  ? "The reply had no analysis in it."
                  : (outcome.error ?? "The run did not finish."),
            },
          },
          { setAnalysis: true, keepPlace: true },
        ).catch(() => undefined);
      }
      finishAnalysis(id, "failed");
    };

    /** Waits for the turn; working time past the limit, or Stop, ends it. */
    const watch = async (
      host: ResourceAnalysisHost,
      sessionId: string,
      start: () => Promise<ControlOutcome>,
    ): Promise<ControlOutcome> => {
      let settled: ControlOutcome | undefined;
      const turn = start().then(
        (outcome) => (settled = outcome),
        (error: unknown) =>
          (settled = {
            status: "failed",
            text: "",
            error: error instanceof Error ? error.message : String(error),
          }),
      );
      let working = 0;
      while (!settled) {
        await Promise.race([turn, new Promise((r) => setTimeout(r, POLL_MS))]);
        if (settled) break;
        if (stopRequested || stopped)
          return { status: "failed", text: "", error: "Stopped." };
        if (!host.sessions().some((entry) => entry.id === sessionId))
          return { status: "failed", text: "", error: "The run was closed." };
        working += POLL_MS;
        if (working >= ANALYSIS_TIMEOUT_MS)
          return {
            status: "failed",
            text: "",
            error: "It took too long and was stopped.",
          };
      }
      return settled;
    };

    const drain = async () => {
      if (draining || !mine()) return;
      draining = true;
      try {
        for (;;) {
          if (!mine()) return;
          const id = takeNextAnalysis();
          if (!id) return;
          stopRequested = false;
          await analyse(id).catch((error) => {
            console.warn("Resource analysis failed", error);
            finishAnalysis(id, "failed");
          });
        }
      } finally {
        draining = false;
        stopRequested = false;
      }
    };

    const startAutomatic = async (now: number) => {
      const settings = loadResourceSettings().analysis;
      if (settings.when === "manual" || !canRun(settings)) return;
      const queue = getAnalysisQueue();
      if (queue.currentId || queue.queue.length) return;
      if (settings.when === "schedule") {
        const due = duePushTime(settings.times, loadSyncRecord().lastAnalysisAt, now);
        if (due === null) return;
        updateSyncRecord({ lastAnalysisAt: now });
      } else if (!idleFor(lastBusyAt, settings.idleMinutes, now)) return;
      await loadResources();
      const ids = automaticCandidates(allResources(), settings);
      if (ids.length) enqueueAnalysis(ids);
    };

    const tick = async () => {
      if (!mine()) return;
      analyseReady();
      const now = Date.now();
      const run = currentAnalysisRun();
      if (
        hostRef.current
          .sessions()
          .some((session) => session.busy && session.id !== run?.sessionId)
      )
        lastBusyAt = now;
      if (!hostRef.current.automatic) return;
      await startAutomatic(now).catch((error) =>
        console.warn("Could not start a Resources analysis run", error),
      );
    };

    // New saves: ids that were not in the library when it first loaded.
    const watchNew = () => {
      if (!mine() || !hostRef.current.automatic) return;
      const current = getResourceState();
      if (current.status !== "ready") return;
      const ids = current.own.map((item) => item.id);
      if (!known) {
        known = new Set(ids);
        return;
      }
      const fresh = current.own.filter((item) => !known!.has(item.id));
      for (const id of ids) known.add(id);
      const settings = loadResourceSettings().analysis;
      if (!settings.autoNew || !fresh.length || !canRun(settings)) return;
      const picked = automaticCandidates(fresh, settings);
      for (const id of picked) waiting.set(id, Date.now());
      analyseReady();
    };

    // A save is analysed once what its link says is there (L-582).
    const analyseReady = () => {
      if (!waiting.size || !mine()) return;
      const ready: string[] = [];
      for (const [id, since] of waiting) {
        const resource = findResource(id);
        const fetching = fetchQueue.statusOf(id) || videoQueue.statusOf(id);
        const tooLong = !fetching && Date.now() - since > CONTENT_WAIT_MS;
        if (resource && awaitsContent(resource) && !tooLong) continue;
        waiting.delete(id);
        if (resource) ready.push(id);
      }
      if (ready.length) enqueueAnalysis(ready);
    };

    const stopQueue = subscribeAnalysisQueue(() => void drain());
    const stopStop = onAnalysisStop(() => {
      stopRequested = true;
      const run = currentAnalysisRun();
      if (run) void hostRef.current.remove(run.sessionId).catch(() => undefined);
    });
    const stopResources = subscribeResources(() => {
      watchNew();
      analyseReady();
    });
    const stopFetches = [fetchQueue, videoQueue].map((queue) => queue.subscribe(analyseReady));
    watchNew();
    void drain();
    const timer = window.setInterval(() => void tick(), TICK_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      stopQueue();
      stopStop();
      stopResources();
      for (const stop of stopFetches) stop();
      if ((window as OwnedWindow)[OWNER] === owner)
        delete (window as OwnedWindow)[OWNER];
    };
  }, [enabled]);
}
