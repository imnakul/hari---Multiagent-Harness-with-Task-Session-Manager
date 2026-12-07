// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { Block } from "../sessions/model/session";
import {
  forgetTasksContext,
  latestUserTurnId,
  orderedTasks,
  recordTasksContext,
  replyBlockForTurn,
  sessionTaskGroups,
  specPathFromBody,
  splitTaskPrompt,
  taskMatchesQuery,
  tasksContextDue,
  tasksContextReceipt,
  tasksModeContext,
} from "./sessionTasks";
import type { Task } from "./tasks";

function task(id: string, extra: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    body: "",
    status: "todo",
    tags: [],
    focusDays: [],
    createdAt: Number(id.replace(/\D/g, "")) || 1,
    updatedAt: 1,
    ...extra,
  };
}

function block(id: string, role: Block["role"], text = "", extra: Partial<Block> = {}): Block {
  return { id, role, text, ...extra };
}

describe("tasksModeContext", () => {
  it("names the CLI and the status workflow, and stays short", () => {
    const text = tasksModeContext("C:/app/cli.exe app");
    expect(text).toContain("C:/app/cli.exe app --help");
    for (const word of ["in_progress", "review", "blocked", "completed", "first line"])
      expect(text).toContain(word);
    expect(text.length).toBeLessThan(1500);
  });
});

describe("instructions are sent once", () => {
  beforeEach(() => localStorage.clear());

  it("is due until a turn carries it, then not due in the same native session", () => {
    expect(tasksContextDue(tasksContextReceipt("s1"), undefined)).toBe(true);
    recordTasksContext("s1", undefined);
    // First turn: the provider id was unknown; the receipt belongs to whatever session replied.
    expect(tasksContextDue(tasksContextReceipt("s1"), "native-1")).toBe(false);
    recordTasksContext("s1", "native-1");
    expect(tasksContextDue(tasksContextReceipt("s1"), "native-1")).toBe(false);
  });

  it("is due again after a new native session", () => {
    recordTasksContext("s1", "native-1");
    expect(tasksContextDue(tasksContextReceipt("s1"), "native-2")).toBe(true);
  });

  it("is due again after a compaction or switching the mode on", () => {
    recordTasksContext("s1", "native-1");
    forgetTasksContext("s1");
    expect(tasksContextDue(tasksContextReceipt("s1"), "native-1")).toBe(true);
  });

  it("keeps chats apart and survives unreadable storage", () => {
    recordTasksContext("a", "n1");
    expect(tasksContextReceipt("b")).toBeUndefined();
    localStorage.setItem("hari.tasksContext", "{broken");
    expect(tasksContextReceipt("a")).toBeUndefined();
  });
});

describe("session task groups", () => {
  const tasks = [
    task("t3", { sourceSessionId: "chat", projectCwd: "C:/Work/Sakha" }),
    task("t1", { sourceSessionId: "chat", projectCwd: "C:/Work/Sakha" }),
    task("t2", { sourceSessionId: "other", projectCwd: "c:\\work\\sakha" }),
    task("t4", { projectCwd: "C:/Elsewhere" }),
    task("t5", { sourceSessionId: "chat", projectCwd: "C:/Work/Sakha", archivedAt: 9 }),
    task("t6", {}),
  ];

  it("splits this chat from the rest of the project, in list order, without archived ones", () => {
    const groups = sessionTaskGroups(tasks, "chat", "C:/Work/Sakha");
    expect(groups.thisChat.map((row) => row.id)).toEqual(["t1", "t3"]);
    expect(groups.project.map((row) => row.id)).toEqual(["t2"]);
  });

  it("has no Project group for a chat without a project", () => {
    expect(sessionTaskGroups(tasks, "chat", undefined).project).toEqual([]);
  });

  it("orders by manual position before creation time", () => {
    const ordered = orderedTasks([task("t1"), task("t2", { sortOrder: 0 })]);
    expect(ordered.map((row) => row.id)).toEqual(["t2", "t1"]);
  });

  it("matches on title, body and subtask titles", () => {
    const row = task("t1", {
      title: "Login",
      body: "uses OAuth",
      subtasks: [{ id: "s", title: "Refresh token", status: "todo" }],
    });
    expect(taskMatchesQuery(row, "oauth")).toBe(true);
    expect(taskMatchesQuery(row, "refresh")).toBe(true);
    expect(taskMatchesQuery(row, "zzz")).toBe(false);
    expect(taskMatchesQuery(row, "  ")).toBe(true);
  });
});

describe("specPathFromBody", () => {
  it("reads a spec path on the first line only", () => {
    expect(specPathFromBody("docs/specs/auth-plan.md\nRest of it")).toBe("docs/specs/auth-plan.md");
    expect(specPathFromBody("Spec: `docs/specs/a.md`")).toBe("docs/specs/a.md");
    expect(specPathFromBody("C:\\repo\\docs\\spec.md")).toBe("C:\\repo\\docs\\spec.md");
    expect(specPathFromBody("Do this first\ndocs/specs/a.md")).toBeNull();
    expect(specPathFromBody("see docs/specs/a.md for details")).toBeNull();
    expect(specPathFromBody("")).toBeNull();
  });
});

describe("splitTaskPrompt", () => {
  it("uses the first line as title and the rest as the description", () => {
    expect(splitTaskPrompt("\n  Fix login  \n\nIt fails on Safari.\nSee image.")).toEqual({
      title: "Fix login",
      body: "It fails on Safari.\nSee image.",
    });
    expect(splitTaskPrompt("Only a title")).toEqual({ title: "Only a title", body: "" });
    expect(splitTaskPrompt("   ")).toEqual({ title: "", body: "" });
  });

  it("keeps the whole first line in the description when it is too long for a title", () => {
    const long = "x".repeat(300);
    const result = splitTaskPrompt(`${long}\nmore`);
    expect(result.title.length).toBeLessThanOrEqual(200);
    expect(result.body).toBe(`${long}\n\nmore`);
  });
});

describe("reply links", () => {
  const blocks = [
    block("u1", "user", "do it"),
    block("a1", "assistant", "first"),
    block("t1", "tool"),
    block("a2", "assistant", "final"),
    block("u2", "user", "next"),
    block("a3", "assistant", "later"),
  ];

  it("goes to the last assistant text of the turn", () => {
    expect(replyBlockForTurn(blocks, "u1")).toBe("a2");
    expect(replyBlockForTurn(blocks, "u2")).toBe("a3");
  });

  it("falls back to the turn itself, and to null for an unknown turn", () => {
    expect(replyBlockForTurn([block("u1", "user")], "u1")).toBe("u1");
    expect(replyBlockForTurn(blocks, "gone")).toBeNull();
  });

  it("finds the latest submitted user turn, ignoring drafts", () => {
    expect(latestUserTurnId([...blocks, block("d", "user", "x", { draft: true })])).toBe("u2");
    expect(latestUserTurnId([])).toBeNull();
  });
});
