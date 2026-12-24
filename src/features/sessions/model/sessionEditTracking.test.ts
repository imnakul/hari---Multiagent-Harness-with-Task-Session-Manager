import { beforeEach, expect, it, vi } from "vitest";
import { trackSessionEdits } from "./sessionEditTracking";

const probes = vi.hoisted(() => ({
  prepare: vi.fn(() => Promise.resolve()),
  capture: vi.fn(() => Promise.resolve()),
  notify: vi.fn(),
}));
vi.mock("./checkpoint", () => ({
  prepareSessionCheckpoint: probes.prepare,
  captureSessionCheckpoint: probes.capture,
  notifyReviewChanged: probes.notify,
}));

beforeEach(() => vi.clearAllMocks());

const start = (callId: string, path: string): void =>
  trackSessionEdits("s", "/repo", {
    type: "tool.started",
    callId,
    title: "Write",
    kind: "edit",
    paths: [path],
  });

it("records a file named only when the edit started", async () => {
  start("a", "new.ts");
  expect(probes.prepare).toHaveBeenCalledWith("s", "/repo", ["new.ts"]);
  trackSessionEdits("s", "/repo", {
    type: "tool.updated",
    callId: "a",
    status: "completed",
  });
  expect(probes.capture).toHaveBeenCalledWith("s", "/repo", ["new.ts"]);
  await vi.waitFor(() => expect(probes.notify).toHaveBeenCalledWith("s"));
});

it("prefers the paths the finished edit reports", () => {
  start("a", "old.ts");
  trackSessionEdits("s", "/repo", {
    type: "tool.updated",
    callId: "a",
    kind: "edit",
    status: "completed",
    paths: ["old.ts", "moved.ts"],
  });
  expect(probes.capture).toHaveBeenCalledWith("s", "/repo", [
    "old.ts",
    "moved.ts",
  ]);
});

it("ignores failed edits, other tools and calls from a Claude that ended", () => {
  start("failed", "a.ts");
  trackSessionEdits("s", "/repo", {
    type: "tool.updated",
    callId: "failed",
    status: "failed",
  });
  trackSessionEdits("s", "/repo", {
    type: "tool.updated",
    callId: "failed",
    status: "completed",
  });
  trackSessionEdits("s", "/repo", {
    type: "tool.updated",
    callId: "shell",
    kind: "execute",
    status: "completed",
  });
  start("stale", "b.ts");
  trackSessionEdits("s", "/repo", { type: "session.ended" });
  trackSessionEdits("s", "/repo", {
    type: "tool.updated",
    callId: "stale",
    status: "completed",
  });
  expect(probes.capture).not.toHaveBeenCalled();
});
