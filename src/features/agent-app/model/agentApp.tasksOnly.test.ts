// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { handleAgentApp, type AgentAppHost } from "./agentApp";
import { newSession } from "../../sessions/model/session";
import type { Task, TaskChanges, TaskUpsert } from "../../tasks";

function task(id: string, extra: Partial<Task>): Task {
  return {
    id,
    title: id,
    body: "",
    status: "todo",
    tags: [],
    createdAt: 1,
    updatedAt: 1,
    ...extra,
  };
}

function fixture() {
  const source = { ...newSession("claude", "C:/Work/Sakha"), id: "chat" };
  const rows = new Map<string, Task>([
    ["mine", task("mine", { projectCwd: source.cwd, sourceSessionId: "chat" })],
    ["other-chat", task("other-chat", { projectCwd: source.cwd, sourceSessionId: "x" })],
    ["elsewhere", task("elsewhere", { projectCwd: "C:/Other" })],
    ["personal", task("personal", {})],
  ]);
  const taskWritten = vi.fn();
  const host = {
    isTasksOnly: (id: string) => id === "chat",
    tasks: vi.fn(async () => [...rows.values()]),
    task: vi.fn(async (id: string) => rows.get(id) ?? null),
    saveTask: vi.fn(async (input: TaskUpsert) => {
      const saved = { ...input, createdAt: 5, updatedAt: 5 };
      rows.set(input.id, saved);
      return saved;
    }),
    updateTask: vi.fn(async (id: string, changes: TaskChanges) => {
      const row = rows.get(id);
      if (!row) throw new Error("Task was not found");
      const saved = { ...row, ...changes } as Task;
      rows.set(id, saved);
      return saved;
    }),
    deleteTask: vi.fn(async (id: string) => {
      rows.delete(id);
    }),
    taskWritten,
    isSakha: () => false,
  } as unknown as AgentAppHost;
  const run = (action: string, input: Record<string, unknown> = {}) =>
    handleAgentApp(source, "req", action, input, host);
  return { source, rows, host, run, taskWritten };
}

describe("Tasks-only chat scope (L-437)", () => {
  it("refuses every action outside tasks.*", async () => {
    const { run } = fixture();
    for (const action of ["sessions.list", "notes.list", "session_manager.list"])
      await expect(run(action, {})).rejects.toThrow(/only use the task list/);
  });

  it("lists only the chat's project, even when asked for another", async () => {
    const { run } = fixture();
    const own = (await run("tasks.list", {})) as { tasks: { id: string }[] };
    expect(own.tasks.map((row) => row.id).sort()).toEqual(["mine", "other-chat"]);
    const asked = (await run("tasks.list", { projectCwd: null })) as {
      tasks: { id: string }[];
    };
    expect(asked.tasks.map((row) => row.id).sort()).toEqual(["mine", "other-chat"]);
  });

  it("reads and updates tasks of its project, not of another project or Personal", async () => {
    const { run, taskWritten } = fixture();
    await expect(run("tasks.read", { id: "other-chat" })).resolves.toMatchObject({
      id: "other-chat",
    });
    await expect(run("tasks.read", { id: "elsewhere" })).rejects.toThrow(
      /own project/,
    );
    await expect(run("tasks.read", { id: "personal" })).rejects.toThrow(
      /own project/,
    );
    await expect(
      run("tasks.write", { id: "other-chat", status: "progress" }),
    ).resolves.toMatchObject({ status: "in_progress" });
    expect(taskWritten).toHaveBeenCalledTimes(1);
    await expect(
      run("tasks.write", { id: "elsewhere", status: "progress" }),
    ).rejects.toThrow(/own project/);
  });

  it("creates tasks linked to this chat and project, and cannot move them away", async () => {
    const { run, source, taskWritten } = fixture();
    const created = await run("tasks.write", { title: "Plan" });
    expect(created).toMatchObject({
      title: "Plan",
      status: "todo",
      projectCwd: source.cwd,
      sourceSessionId: "chat",
    });
    expect(taskWritten).toHaveBeenCalledWith(source, created);
    await expect(
      run("tasks.write", { id: "mine", projectCwd: "C:/Other" }),
    ).rejects.toThrow(/own project/);
    await expect(
      run("tasks.write", { id: "mine", projectCwd: null }),
    ).rejects.toThrow(/own project/);
  });

  it("deletes only tasks linked to this chat", async () => {
    const { run, rows } = fixture();
    await expect(run("tasks.delete", { id: "other-chat" })).rejects.toThrow(
      /only tasks it created/,
    );
    await expect(run("tasks.delete", { id: "mine" })).resolves.toEqual({
      id: "mine",
      deleted: true,
    });
    expect(rows.has("mine")).toBe(false);
    expect(rows.has("other-chat")).toBe(true);
  });

  it("leaves a chat that is not Tasks-only unrestricted", async () => {
    const { host, source } = fixture();
    const open = { ...source, id: "plain" };
    const result = (await handleAgentApp(open, "r", "tasks.list", { projectCwd: null }, host)) as {
      tasks: { id: string }[];
    };
    expect(result.tasks.map((row) => row.id)).toEqual(["personal"]);
  });
});
