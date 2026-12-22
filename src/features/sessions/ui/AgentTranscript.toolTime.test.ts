// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { AgentTranscript } from "./AgentTranscript";

const NOW = 1_800_000_000_000;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function show(block: Partial<Block>, busy = true): string {
  const blocks: Block[] = [
    { id: "u", role: "user", text: "Go" },
    { id: "t", role: "tool", text: "npm test", ...block },
  ];
  act(() => root.render(createElement(AgentTranscript, { blocks, busy })));
  return container.textContent ?? "";
}

const command = (
  tool: Partial<NonNullable<Block["tool"]>>,
): Partial<Block> => ({
  streaming: tool.status === "in_progress",
  tool: { callId: "c", kind: "shell", ...tool },
});

describe("tool row times (L-559)", () => {
  it("counts a running command up, from two seconds", () => {
    const running = command({ status: "in_progress", startedAt: NOW - 1000 });
    expect(show(running)).not.toMatch(/npm test.*\d+s/);
    act(() => vi.advanceTimersByTime(4000));
    expect(container.textContent).toMatch(/npm test.*5s/);
  });

  it("shows no timer while it waits for you", () => {
    expect(
      show({
        ...command({ status: "in_progress", startedAt: NOW - 9000 }),
        approval: { requestId: 1 },
      }),
    ).not.toMatch(/npm test.*9s/);
  });

  it("shows the time taken, but not for a quick or unreported one", () => {
    expect(show(command({ status: "completed", durationMs: 7000 }))).toMatch(
      /npm test.*7s/,
    );
    expect(
      show(command({ status: "completed", durationMs: 400 })),
    ).not.toMatch(/npm test.*\d+s/);
    expect(show(command({ status: "completed" }))).not.toMatch(/npm test.*\d+s/);
  });
});

describe("a subagent at work (L-560)", () => {
  const agent = (running: boolean): Partial<Block> => ({
    text: "Correctness review",
    tool: {
      callId: "a",
      kind: "agent",
      status: "completed",
      startedAt: NOW - 65_000,
      detail: "Async agent launched successfully.",
      ...(running ? {} : { durationMs: 65_000 }),
    },
    agentRun: {
      name: "Correctness review",
      ...(running ? { running: true } : {}),
      steps: [
        { id: "s1", kind: "tool", text: "Read src/App.tsx", toolKind: "read" },
        { id: "s2", kind: "tool", text: "npm run lint", toolKind: "shell" },
      ],
    },
  });

  it("names its current step and counts, also after the turn", () => {
    for (const busy of [true, false]) {
      const text = show(agent(true), busy);
      expect(text).toContain("npm run lint");
      expect(text).not.toContain("Read src/App.tsx");
      expect(text).toContain("1m 5s");
      expect(text).not.toContain("Async agent launched");
      expect(container.innerHTML).toContain("mascot-active");
    }
  });

  it("goes back to counting its steps when it is done", () => {
    const text = show(agent(false));
    expect(text).toContain("2 steps");
    expect(text).not.toContain("npm run lint");
    expect(text).toContain("1m 5s");
    expect(container.innerHTML).not.toContain("mascot-active");
  });
});
