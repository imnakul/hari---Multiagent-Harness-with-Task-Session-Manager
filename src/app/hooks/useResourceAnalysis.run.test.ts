// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ControlOutcome } from "../../features/orchestration/model/orchestration";
import type { Resource } from "../../features/resources/model/resourceModel";
import type { Session } from "../../features/sessions/model/session";

const store = vi.hoisted(() => ({ own: [] as unknown[] }));

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));
vi.mock("../../features/resources/model/resourceStore", () => ({
  allResources: () => store.own,
  findResource: (id: string) => (store.own as Resource[]).find((one) => one.id === id),
  getResourceState: () => ({ status: "ready", own: store.own, root: "/lib" }),
  loadResources: async () => undefined,
  saveResource: vi.fn(async (next: Resource) => {
    store.own = (store.own as Resource[]).map((one) => (one.id === next.id ? next : one));
    return next;
  }),
  subscribeResources: () => () => undefined,
}));

import {
  enqueueAnalysis,
  getAnalysisQueue,
  resetAnalysisQueue,
} from "../../features/resources/model/resourceAnalysis";
import { updateAnalysisSettings } from "../../features/resources/model/resourceSettings";
import { useResourceAnalysis } from "./useResourceAnalysis";

const item: Resource = {
  id: "item-000001",
  type: "website",
  title: "One",
  url: "https://a.b/post",
  tags: ["kept"],
  comments: [],
  media: [
    { file: "shot.png", bytes: 1, localOnly: false },
    { file: "notes.pdf", bytes: 1, localOnly: false },
  ],
  source: "page",
  createdAt: 1,
  updatedAt: 1,
  notes: "",
  dir: "/lib/items/one",
};
const run = vi.fn<(id: string, prompt: string, pictures: string[]) => Promise<ControlOutcome>>();
let added: Session[] = [];
let root: Root;

function Probe(): null {
  useResourceAnalysis({
    sessions: () => added,
    add: (session) => added.push(session),
    run,
    remove: async () => undefined,
    automatic: false,
  });
  return null;
}

/** Analyses the item and returns it as stored after the run. */
async function analyse(reply: ControlOutcome): Promise<Resource> {
  run.mockResolvedValue(reply);
  await act(async () => {
    enqueueAnalysis([item.id]);
    await vi.waitFor(() => expect(getAnalysisQueue().currentId).toBeNull());
  });
  return (store.own as Resource[])[0]!;
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store.own = [item];
  added = [];
  run.mockReset();
  resetAnalysisQueue();
  updateAnalysisSettings({ harness: "claude", model: "" });
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe("a limited analysis run (L-583)", () => {
  it("runs research-only in the item's folder and saves the reply", async () => {
    const saved = await analyse({
      status: "completed",
      text: 'Read it.\n{"tags":["ui"],"title":"Hacked","analysis":{"summary":"A post"}}',
    });
    expect(added[0]).toMatchObject({
      researchOnly: true,
      ephemeral: true,
      runtimeMode: "supervised",
      cwd: "/lib/items/one",
    });
    expect(saved).toMatchObject({
      title: "One",
      tags: ["kept", "ui"],
      analysis: { status: "done", summary: "A post", provider: "claude" },
    });
    expect(run.mock.calls[0]?.[2]).toEqual([]);
  });

  it("hands Codex the pictures, as it can't open files", async () => {
    updateAnalysisSettings({ harness: "codex" });
    await analyse({ status: "completed", text: '{"analysis":{"summary":"S"}}' });
    expect(run.mock.calls[0]?.[2]).toEqual(["/lib/items/one/shot.png"]);
  });

  it("records a reply with no analysis, and a failed run", async () => {
    expect((await analyse({ status: "completed", text: "The page is gone." })).analysis).toMatchObject({
      status: "failed",
      error: "The reply had no analysis in it.",
    });
    const failed = await analyse({
      status: "failed",
      text: '{"analysis":{"summary":"Half"}}',
      error: "Offline",
    });
    expect(failed.analysis).toMatchObject({ status: "failed", error: "Offline" });
  });

  it("never starts a provider that can't be limited", async () => {
    updateAnalysisSettings({ harness: "cursor" });
    const saved = await analyse({ status: "completed", text: "" });
    expect(run).not.toHaveBeenCalled();
    expect(added).toEqual([]);
    expect(saved.analysis?.error).toMatch(/Choose Claude, Codex or OpenCode/);
  });
});
