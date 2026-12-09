// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProcessMonitor } from "./ProcessMonitor";
import { saveProcessMonitor } from "../../features/settings/model/settings";
import { newSession } from "../../features/sessions/model/session";
import {
  processIdleCandidate,
  processArguments,
  processLabel,
  processTotals,
  retainExitedProcesses,
  type AppProcess,
  type OwnedProcess,
  type ProcessMonitorStats,
} from "./processMonitorModel";
const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  kill: vi.fn(),
  parked: vi.fn(),
  safe: vi.fn(() => true),
  labels: new Map<string, { label?: string }>(),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
  isTauri: () => true,
}));
vi.mock("../../platform/tauri/pty", () => ({ stopPty: mocks.kill }));
vi.mock("../../integrations/harness/core/child", () => ({
  killChild: mocks.kill,
}));
vi.mock(
  "../../integrations/harness/providers/claude/claudeInteractive",
  () => ({
    interactiveClaudeIdleSafe: mocks.safe,
    parkInteractiveClaude: mocks.parked,
  }),
);
vi.mock("../../features/sessions/ui/useSessionMetadata", () => ({
  useSessionMetadataMap: () => mocks.labels,
  useShowSessionLabels: () => true,
}));
vi.mock("../../shared/ui/Popover", () => ({
  Popover: ({ children }: { children: import("react").ReactNode }) => children,
}));
let root: Root;
let container: HTMLDivElement;
const session = {
  ...newSession("claude", "/repo", "claude:sonnet-5"),
  id: "chat",
  title: "My chat",
};
const row: OwnedProcess = {
  root: {
    id: "chat",
    pid: 42,
    cwd: "/repo",
    kind: "structured",
    idleMs: 400000,
  },
  cpu: 2.5,
  memory: 10485760,
  processes: 1,
  status: "live",
  children: [
    {
      pid: 42,
      parent: 7,
      name: "node.exe",
      depth: 0,
      cpu: 2.5,
      memory: 10485760,
    },
  ],
};
const app: AppProcess = {
  pid: 7,
  cpu: 1.5,
  memory: 104857600,
  processes: 4,
  unreadable: 0,
  children: [
    {
      pid: 7,
      parent: 1,
      name: "monocode.exe",
      depth: 0,
      cpu: 1.0,
      memory: 62914560,
    },
    {
      pid: 8,
      parent: 7,
      name: "msedgewebview2.exe",
      depth: 1,
      cpu: 0.5,
      memory: 41943040,
    },
    {
      pid: 9,
      parent: 8,
      name: "msedgewebview2.exe",
      depth: 2,
      cpu: null,
      memory: null,
    },
  ],
};
const stats = (
  owned: OwnedProcess[],
  appUsage: AppProcess = app,
): ProcessMonitorStats => ({ app: appUsage, owned });
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  mocks.invoke.mockReset().mockResolvedValue(stats([row]));
  mocks.kill.mockReset();
  mocks.parked.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const statsCalls = (): number => mocks.invoke.mock.calls.filter(([command]) => command === "process_monitor_stats").length;

it("performs no IPC or timers while off and stops sampling immediately when disabled", async () => {
  const onStop = vi.fn();
  await act(async () =>
    root.render(createElement(ProcessMonitor, { sessions: [session], onStop })),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(mocks.invoke).not.toHaveBeenCalled();
  expect(container.textContent).toBe("");
  await act(async () => saveProcessMonitor(true));
  expect(statsCalls()).toBe(1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(9999);
  });
  expect(statsCalls()).toBe(1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(statsCalls()).toBe(2);
  await act(async () => saveProcessMonitor(false));
  const disabledCalls = mocks.invoke.mock.calls.length;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(statsCalls()).toBe(2);
  expect(mocks.invoke).toHaveBeenCalledTimes(disabledCalls);
});
it("refreshes an open popover every three seconds, groups titles, and uses existing Stop", async () => {
  saveProcessMonitor(true);
  const onStop = vi.fn().mockResolvedValue(undefined);
  await act(async () =>
    root.render(createElement(ProcessMonitor, { sessions: [session], onStop })),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Process monitor"]')!
      .click(),
  );
  expect(container.textContent).toContain("/repo");
  expect(container.textContent).toContain("My chat");
  const before = statsCalls();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(statsCalls()).toBe(before + 1);
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Stop My chat"]')!
      .click(),
  );
  expect(onStop).toHaveBeenCalledWith("chat");
  expect(mocks.kill).not.toHaveBeenCalled();
});
it("shows loading, empty, unavailable, and recently exited states", async () => {
  let resolve: (value: ProcessMonitorStats) => void = () => undefined;
  mocks.invoke.mockImplementationOnce(
    () =>
      new Promise<ProcessMonitorStats>((done) => {
        resolve = done;
      }),
  );
  saveProcessMonitor(true);
  await act(async () =>
    root.render(
      createElement(ProcessMonitor, { sessions: [], onStop: vi.fn() }),
    ),
  );
  expect(container.textContent).toContain("loading");
  await act(async () => resolve(stats([])));
  mocks.invoke.mockResolvedValue(stats([]));
  await act(async () =>
    container.querySelector<HTMLButtonElement>("button")!.click(),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(container.textContent).toContain("No chats or terminals running");
  mocks.invoke.mockRejectedValueOnce(new Error("access unavailable"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(container.textContent).toContain("Stats unavailable");
  expect(retainExitedProcesses([row], [])).toEqual([
    { ...row, status: "exited", cpu: null, memory: null, children: [] },
  ]);
  expect(retainExitedProcesses(retainExitedProcesses([row], []), [])).toEqual(
    [],
  );
});
it("keeps rows in place across samples, an exited one where it was", () => {
  const at = (id: string, pid: number): OwnedProcess => ({
    ...row,
    root: { ...row.root, id, pid },
  });
  const [a, b, c] = [at("a", 1), at("b", 2), at("c", 3)];
  // The host's order changes and b has gone: a, Exited b, c, then the new d.
  const merged = retainExitedProcesses([a, b, c], [at("d", 4), c, a]);
  expect(merged.map((r) => `${r.root.id}:${r.status}`)).toEqual([
    "a:live",
    "b:exited",
    "c:live",
    "d:live",
  ]);
});
it("shows the app row without Stop and adds it to the chip total", async () => {
  saveProcessMonitor(true);
  const onStop = vi.fn();
  await act(async () =>
    root.render(createElement(ProcessMonitor, { sessions: [session], onStop })),
  );
  const chip = container.querySelector<HTMLButtonElement>(
    '[aria-label="Process monitor"]',
  )!;
  // 1.5% + 2.5% and 100 MiB + 10 MiB.
  expect(chip.textContent).toBe("CPU 4.0% · 110 MiB");
  await act(async () => chip.click());
  expect(container.textContent).toContain("MonoCode app");
  expect(container.textContent).toContain(
    "App and web view, Whiteboard included · 4 processes",
  );
  const stops = container.querySelectorAll('button[aria-label^="Stop "]');
  // Only the chat row is stoppable.
  expect(stops).toHaveLength(1);
});
it("shows GPU per row and in the chip once every part has a reading", async () => {
  mocks.invoke.mockResolvedValue(
    stats([{ ...row, gpu: 0 }], { ...app, gpu: 3.25 }),
  );
  saveProcessMonitor(true);
  await act(async () =>
    root.render(
      createElement(ProcessMonitor, { sessions: [session], onStop: vi.fn() }),
    ),
  );
  const chip = container.querySelector<HTMLButtonElement>(
    '[aria-label="Process monitor"]',
  )!;
  expect(chip.textContent).toBe("CPU 4.0% · 110 MiB · GPU 3.3%");
  await act(async () => chip.click());
  expect(container.textContent).toContain("GPU 3.3%");
  expect(container.textContent).toContain("GPU 0.0%");
});
it("shows the Browser's pages as their own row and adds them to the total", async () => {
  const browser: AppProcess = {
    pid: 20,
    cpu: 2,
    memory: 52428800,
    gpu: null,
    processes: 3,
    unreadable: 0,
    children: [],
  };
  mocks.invoke.mockResolvedValue({ ...stats([row]), browser });
  saveProcessMonitor(true);
  await act(async () =>
    root.render(
      createElement(ProcessMonitor, { sessions: [session], onStop: vi.fn() }),
    ),
  );
  const chip = container.querySelector<HTMLButtonElement>(
    '[aria-label="Process monitor"]',
  )!;
  // 1.5% + 2% + 2.5% and 100 + 50 + 10 MiB.
  expect(chip.textContent).toBe("CPU 6.0% · 160 MiB");
  expect(processTotals(app, [row], browser).memory).toBe(167772160);
  expect(processTotals(app, [row]).memory).toBe(115343360);
  await act(async () => chip.click());
  expect(container.textContent).toContain(
    "Pages in the Browser tab and panel · 3 processes",
  );
  // Stop closes every Browser page at once; the tabs stay (L-225).
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Stop all Browser pages"]')!
      .click(),
  );
  expect(mocks.invoke).toHaveBeenCalledWith("browser_close", { tab: null });
  expect(container.textContent).toContain("Browser pages stopped.");
});
it("totals only readable parts when a chat cannot be read", async () => {
  mocks.invoke.mockResolvedValue(
    stats(
      [{ ...row, cpu: null, memory: null, gpu: 0, status: "unavailable" }],
      { ...app, gpu: 0.7 },
    ),
  );
  saveProcessMonitor(true);
  await act(async () =>
    root.render(
      createElement(ProcessMonitor, { sessions: [session], onStop: vi.fn() }),
    ),
  );
  const chip = container.querySelector<HTMLButtonElement>(
    '[aria-label="Process monitor"]',
  )!;
  expect(chip.textContent).toBe("CPU 1.5% · 100 MiB · GPU 0.7%");
  expect(chip.title).toContain("totals count only the readable ones");
});
it("shows a chat's saved label, and keeps a stopped row marked until its process exits", async () => {
  saveProcessMonitor(true);
  mocks.labels.set("chat", { label: "Renamed chat" });
  const onStop = vi.fn().mockResolvedValue(undefined);
  await act(async () =>
    root.render(createElement(ProcessMonitor, { sessions: [session], onStop })),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Process monitor"]')!
      .click(),
  );
  expect(container.textContent).toContain("Renamed chat");
  expect(container.textContent).not.toContain("My chat");
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Stop Renamed chat"]')!
      .click(),
  );
  // The process is still there: dashed outline and spinner stay.
  const stopping = container.querySelector('[aria-label="Stopping Renamed chat"]');
  expect(stopping).not.toBeNull();
  expect(stopping!.closest(".border-dashed")).not.toBeNull();
  mocks.invoke.mockResolvedValue(stats([]));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(container.querySelector('[aria-label="Stopping Renamed chat"]')).toBeNull();
  expect(container.textContent).toContain("Exited");
  mocks.labels.clear();
});
it("keeps Stop as an icon that appears only on row hover or keyboard focus", async () => {
  saveProcessMonitor(true);
  await act(async () =>
    root.render(
      createElement(ProcessMonitor, { sessions: [session], onStop: vi.fn() }),
    ),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Process monitor"]')!
      .click(),
  );
  const stop = container.querySelector<HTMLButtonElement>(
    '[aria-label="Stop My chat"]',
  )!;
  expect(stop.textContent).toBe("");
  expect(stop.querySelector("svg")).not.toBeNull();
  expect(stop.className).toContain("opacity-0");
  expect(stop.className).toContain("group-hover:opacity-100");
  expect(stop.className).toContain("focus-visible:opacity-100");
  expect(stop.closest(".group")).not.toBeNull();
});
it("keeps a partial app reading and waits for the first CPU delta", async () => {
  mocks.invoke.mockResolvedValue(
    stats([], { ...app, cpu: null, unreadable: 2 }),
  );
  saveProcessMonitor(true);
  await act(async () =>
    root.render(
      createElement(ProcessMonitor, { sessions: [], onStop: vi.fn() }),
    ),
  );
  const chip = container.querySelector<HTMLButtonElement>(
    '[aria-label="Process monitor"]',
  )!;
  expect(chip.textContent).toBe("CPU … · 100 MiB");
  await act(async () => chip.click());
  expect(container.textContent).toContain("2 not readable");
  expect(container.textContent).toContain("Measuring CPU…");
  expect(container.textContent).toContain("No chats or terminals running");
});
it("bulk idle eligibility rejects busy, questioned, background and child-owning chats", () => {
  expect(processIdleCandidate(row, session)).toBe(true);
  expect(processIdleCandidate(row, { ...session, busy: true })).toBe(false);
  expect(
    processIdleCandidate(row, { ...session, backgroundTasks: ["work"] }),
  ).toBe(false);
  expect(processIdleCandidate({ ...row, processes: 2 }, session)).toBe(false);
  // Interactive Claude's MCP servers are children; its own ready check decides (L-492).
  expect(
    processIdleCandidate(
      { ...row, root: { ...row.root, kind: "interactive" }, processes: 22 },
      session,
    ),
  ).toBe(true);
  expect(
    processIdleCandidate(
      { ...row, root: { ...row.root, idleMs: 1000 } },
      session,
    ),
  ).toBe(false);
  expect(processIdleCandidate(row)).toBe(false);
});
it("expands app and chat rows into read-only process lists that survive refreshes", async () => {
  saveProcessMonitor(true);
  await act(async () =>
    root.render(
      createElement(ProcessMonitor, { sessions: [session], onStop: vi.fn() }),
    ),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Process monitor"]')!
      .click(),
  );
  const show = (label: string): HTMLButtonElement =>
    container.querySelector<HTMLButtonElement>(
      `[aria-label="Show processes for ${label}"]`,
    )!;
  expect(show("MonoCode app").getAttribute("aria-expanded")).toBe("false");
  expect(container.querySelector("ul")).toBeNull();
  await act(async () => show("MonoCode app").click());
  await act(async () => show("My chat").click());
  const appList = container.querySelector(
    '[aria-label="Processes for MonoCode app"]',
  )!;
  expect(
    [...appList.querySelectorAll("li")].map((li) => li.textContent),
  ).toEqual([
    "monocode.exePID 7CPU 1.0%RAM 60 MiB—GPU not measured",
    "Web view (main)PID 8CPU 0.5%RAM 40 MiB—GPU not measured",
    "Web view helperPID 9—CPU unavailable—Memory unavailable—GPU not measured",
  ]);
  expect(
    container.querySelector('[aria-label="Processes for My chat"]')!
      .textContent,
  ).toContain("node.exePID 42");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(container.querySelectorAll("ul")).toHaveLength(2);
  // Process lists add no Stop buttons.
  expect(
    container.querySelectorAll('button[aria-label^="Stop "]'),
  ).toHaveLength(1);
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(
        '[aria-label="Hide processes for MonoCode app"]',
      )!
      .click(),
  );
  expect(container.querySelectorAll("ul")).toHaveLength(1);
  expect(
    processLabel(
      { pid: 3, parent: 7, name: "", depth: 1, cpu: null, memory: 1 },
      7,
    ),
  ).toBe("Unnamed process");
});

it("shows pressure in the same opt-in process view and releases the pressure state when disabled", async () => {
  saveProcessMonitor(true);
  const onPressureChange = vi.fn();
  mocks.invoke.mockImplementation(async (command: string) => command === "resource_usage"
    ? { cpuPercent: 90, memoryPressure: 0 }
    : stats([row]));
  await act(async () => root.render(createElement(ProcessMonitor, {sessions: [session], onStop: vi.fn(), onPressureChange})));
  await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
  expect(container.textContent).toContain("High usage");
  expect(onPressureChange).toHaveBeenLastCalledWith(true);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Process monitor"]')!.click());
  expect(container.textContent).toContain("Resource pressure: CPU saturation");
  expect(container.textContent).toContain("My chat");
  await act(async () => saveProcessMonitor(false));
  expect(onPressureChange).toHaveBeenLastCalledWith(false);
  const calls = mocks.invoke.mock.calls.length;
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
  expect(mocks.invoke).toHaveBeenCalledTimes(calls);
});

it("stops only a verified tool descendant and keeps the app and agent view-only in expanded lists", async () => {
  saveProcessMonitor(true);
  const native: OwnedProcess = {...row, root: {...row.root, identity: "42:100"}, processes: 2, children: [
    {...row.children[0], identity: "42:100"},
    {pid: 43, parent: 42, identity: "43:101", name: "build.exe", depth: 1, cpu: 1, memory: 1000},
  ]};
  mocks.invoke.mockImplementation(async (command: string) => command === "resource_usage" ? {cpuPercent: 0, memoryPressure: 0} : command === "process_stop_tool" ? undefined : stats([native]));
  await act(async () => root.render(createElement(ProcessMonitor, {sessions: [session], onStop: vi.fn()})));
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Process monitor"]')!.click());
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Show processes for My chat"]')!.click());
  const stop = container.querySelector<HTMLButtonElement>('[aria-label="Stop tool build.exe"]');
  expect(stop).not.toBeNull();
  expect(container.querySelector('[aria-label="Stop tool node.exe"]')).toBeNull();
  await act(async () => stop!.click());
  expect(mocks.invoke).toHaveBeenCalledWith("process_stop_tool", {rootId: "chat", rootPid: 42, rootIdentity: "42:100", pid: 43, identity: "43:101"});
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Show processes for MonoCode app"]')!.click());
  expect(container.querySelector('[aria-label="Stop tool monocode.exe"]')).toBeNull();
  expect(container.querySelector('[aria-label="Stop tool msedgewebview2.exe"]')).toBeNull();
});

it("names web view helpers by role, console hosts by chat, and shows arguments (L-492)", () => {
  const helper = (command: string) => ({ pid: 5, parent: 6, name: "msedgewebview2.exe", depth: 2, cpu: null, memory: 1, command });
  expect(processLabel(helper("--type=gpu-process"), 7)).toBe("Web view · GPU (draws the window)");
  expect(processLabel(helper("--type=renderer"), 7)).toBe("Web view · page");
  expect(processLabel(helper("--type=utility --utility-sub-type=network.mojom.NetworkService"), 7)).toBe("Web view · network");
  expect(processLabel(helper("--type=utility --utility-sub-type=audio.mojom.AudioService"), 7)).toBe("Web view · sound");
  expect(processLabel(helper("--type=utility --utility-sub-type=other.mojom.Thing"), 7)).toBe("Web view · service");
  expect(processLabel(helper("--type=crashpad-handler"), 7)).toBe("Web view · crash reporter");
  expect(processLabel({ ...helper(""), parent: 7 }, 7)).toBe("Web view (main)");
  const conhost = { pid: 8, parent: 7, name: "conhost.exe", depth: 1, cpu: null, memory: 1, consoleFor: "chat" };
  expect(processLabel(conhost, 7, "My chat")).toBe("Console for My chat");
  expect(processLabel(conhost, 7)).toBe("Console host");
  expect(processArguments('"C:\\Windows\\cmd.exe" /d /c aside.exe mcp')).toBe("/d /c aside.exe mcp");
  expect(processArguments("aside.exe --stdio")).toBe("--stdio");
  expect(processArguments("--type=renderer")).toBe("");
  expect(processArguments(null)).toBe("");
});
