import { describe, expect, it } from "vitest";
import {
  GO_ON_DEFAULT_CAP,
  GO_ON_IDLE,
  clampGoOnCap,
  endGoOn,
  goOnImageAssets,
  goOnMessage,
  goOnStep,
  goOnSummary,
  pickNextGoOnItem,
  startGoOn,
  type GoOnSnapshot,
} from "./goOn";
import type { Task } from "./tasks";

function task(id: string, extra: Partial<Task> = {}): Task {
  return {
    id,
    title: `Title ${id}`,
    body: "",
    status: "todo",
    tags: [],
    focusDays: [],
    createdAt: Number(id.replace(/\D/g, "")) || 1,
    updatedAt: 1,
    sourceSessionId: "chat",
    ...extra,
  };
}

const idle: GoOnSnapshot = { busy: false, queued: 0, approvalPending: false, usageLimited: false };

describe("clampGoOnCap", () => {
  it("keeps a whole number from 1 to 50 and falls back to the default", () => {
    expect(clampGoOnCap(3.9)).toBe(3);
    expect(clampGoOnCap("7")).toBe(7);
    expect(clampGoOnCap(0)).toBe(1);
    expect(clampGoOnCap(500)).toBe(50);
    expect(clampGoOnCap("abc")).toBe(GO_ON_DEFAULT_CAP);
    expect(clampGoOnCap(Number.NaN)).toBe(GO_ON_DEFAULT_CAP);
  });
});

describe("pickNextGoOnItem", () => {
  it("takes this chat's To do tasks in list order, a task before its subtasks", () => {
    const tasks = [
      task("t2"),
      task("t1", {
        subtasks: [
          { id: "a", title: "Step a", status: "todo" },
          { id: "b", title: "Step b", status: "completed" },
        ],
      }),
      task("t3", { sourceSessionId: "other" }),
    ];
    expect(pickNextGoOnItem(tasks, "chat", [])?.key).toBe("t1");
    expect(pickNextGoOnItem(tasks, "chat", ["t1"])?.key).toBe("t1:a");
    expect(pickNextGoOnItem(tasks, "chat", ["t1", "t1:a"])?.key).toBe("t2");
    expect(pickNextGoOnItem(tasks, "chat", ["t1", "t1:a", "t2"])).toBeNull();
  });

  it("skips tasks that are not To do, archived or from another chat, but not their To do subtasks", () => {
    const tasks = [
      task("t1", { status: "review", subtasks: [{ id: "a", title: "A", status: "todo" }] }),
      task("t2", { status: "blocked" }),
      task("t3", { archivedAt: 5 }),
    ];
    expect(pickNextGoOnItem(tasks, "chat", [])?.key).toBe("t1:a");
  });

  it("does not send a task twice in one run when the agent left it in To do", () => {
    expect(pickNextGoOnItem([task("t1")], "chat", ["t1"])).toBeNull();
  });
});

describe("goOnStep", () => {
  const tasks = [task("t1"), task("t2"), task("t3")];

  it("sends the first task when started idle, then waits for that turn", () => {
    const first = goOnStep(startGoOn(5, false), idle, tasks, "chat");
    expect(first.send).toMatchObject({ key: "t1", index: 1 });
    expect(first.run).toMatchObject({ status: "running", phase: "sent" });
    // The turn has not started: nothing more is sent.
    expect(goOnStep(first.run, idle, tasks, "chat").send).toBeUndefined();
    const working = goOnStep(first.run, { ...idle, busy: true }, tasks, "chat");
    expect(working.run).toMatchObject({ phase: "working" });
    expect(working.send).toBeUndefined();
  });

  it("sends the next task when the turn ends", () => {
    const sent = goOnStep(startGoOn(5, false), idle, tasks, "chat").run;
    const working = goOnStep(sent, { ...idle, busy: true }, tasks, "chat").run;
    const next = goOnStep(working, idle, tasks, "chat");
    expect(next.send).toMatchObject({ key: "t2", index: 2 });
  });

  it("waits for a turn already running when it starts", () => {
    const start = startGoOn(5, true);
    expect(goOnStep(start, { ...idle, busy: true }, tasks, "chat").send).toBeUndefined();
    expect(goOnStep(start, idle, tasks, "chat").send?.key).toBe("t1");
  });

  it("lets queued messages and approvals go first", () => {
    const run = startGoOn(5, false);
    expect(goOnStep(run, { ...idle, queued: 1 }, tasks, "chat").send).toBeUndefined();
    expect(goOnStep(run, { ...idle, approvalPending: true }, tasks, "chat").send).toBeUndefined();
    expect(goOnStep(run, idle, tasks, "chat").send?.key).toBe("t1");
  });

  it("stops at the cap", () => {
    const run = { ...startGoOn(2, false), sent: ["t1", "t2"] };
    expect(goOnStep(run, idle, tasks, "chat").run).toMatchObject({ status: "finished", reason: "cap" });
  });

  it("stops when no To do task is left", () => {
    const run = { ...startGoOn(5, false), sent: ["t1", "t2", "t3"] };
    expect(goOnStep(run, idle, tasks, "chat").run).toMatchObject({
      status: "finished",
      reason: "no-tasks",
    });
  });

  it("stops on a usage limit", () => {
    expect(goOnStep(startGoOn(5, false), { ...idle, usageLimited: true }, tasks, "chat").run).toMatchObject({
      status: "finished",
      reason: "usage-limit",
    });
  });

  it("does nothing when off or finished", () => {
    expect(goOnStep(GO_ON_IDLE, idle, tasks, "chat")).toEqual({ run: GO_ON_IDLE });
    const finished = endGoOn(startGoOn(5, false), "stopped");
    expect(goOnStep(finished, idle, tasks, "chat").run).toBe(finished);
    expect(endGoOn(GO_ON_IDLE, "stopped")).toBe(GO_ON_IDLE);
  });
});

describe("goOnMessage", () => {
  it("names the position, title, description and task id", () => {
    const text = goOnMessage(
      { key: "t1", taskId: "t1", title: "Fix login", body: "It fails.", index: 2 },
      5,
    );
    expect(text.startsWith("Go on (task 2 of 5): Fix login\n\nIt fails.")).toBe(true);
    expect(text).toContain("Task id: t1");
  });

  it("names the subtask and skips an empty description", () => {
    const text = goOnMessage(
      { key: "t1:a", taskId: "t1", subtaskId: "a", title: "T › S", body: "  ", index: 1 },
      3,
    );
    expect(text).toContain("Go on (task 1 of 3): T › S\n\nTask id: t1 (subtask a)");
  });
});

describe("goOnImageAssets", () => {
  it("finds note images once each", () => {
    const body = "![a](/note-assets/x/1.png)\n\n![b](/note-assets/x/2.png) ![a](/note-assets/x/1.png) ![w](https://e.com/p.png)";
    expect(goOnImageAssets(body)).toEqual(["/note-assets/x/1.png", "/note-assets/x/2.png"]);
  });
});

describe("goOnSummary", () => {
  it("counts where the sent tasks ended up", () => {
    const tasks = [
      task("t1", { status: "completed" }),
      task("t2", { status: "completed" }),
      task("t3", { status: "review" }),
      task("t4", { status: "blocked" }),
      task("t5", { subtasks: [{ id: "a", title: "A", status: "completed" }] }),
    ];
    const run = endGoOn({ ...startGoOn(5, false), sent: ["t1", "t2", "t3", "t4", "t5:a"] }, "cap");
    expect(goOnSummary(run, tasks)).toBe(
      "Go on finished: 3 completed, 1 in Review, 1 blocked",
    );
  });

  it("says why a run was cut short and handles nothing sent", () => {
    expect(goOnSummary(endGoOn(startGoOn(5, false), "error"), [])).toBe(
      "Go on stopped (a turn failed): no tasks were sent",
    );
    expect(goOnSummary(endGoOn(startGoOn(5, false), "stopped"), [])).toBe(
      "Go on stopped: no tasks were sent",
    );
    expect(goOnSummary(GO_ON_IDLE, [])).toBeNull();
  });
});
