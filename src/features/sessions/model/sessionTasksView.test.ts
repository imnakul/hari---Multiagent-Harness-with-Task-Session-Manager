import { describe, expect, it } from "vitest";
import type { Task } from "../../tasks/tasks";
import {
  DEFAULT_SESSION_TASKS_VIEW,
  parseSessionTasksView,
  tasksByStatus,
  toggleCollapsedStatus,
  toggleHiddenStatus,
} from "./sessionTasksView";

describe("session tasks view (L-456)", () => {
  it("shows every status, ungrouped, by default and on bad input", () => {
    expect(parseSessionTasksView(null)).toEqual(DEFAULT_SESSION_TASKS_VIEW);
    expect(parseSessionTasksView("{oops")).toEqual(DEFAULT_SESSION_TASKS_VIEW);
    expect(parseSessionTasksView("[1]")).toEqual(DEFAULT_SESSION_TASKS_VIEW);
  });

  it("keeps known hidden statuses in board order and drops unknown ones", () => {
    expect(
      parseSessionTasksView(
        JSON.stringify({
          hidden: ["completed", "nope", "todo"],
          groupByStatus: true,
        }),
      ),
    ).toEqual({ hidden: ["todo", "completed"], groupByStatus: true, collapsed: [] });
  });

  it("never hides every status", () => {
    const all = ["todo", "in_progress", "blocked", "review", "completed"];
    expect(
      parseSessionTasksView(JSON.stringify({ hidden: all })).hidden,
    ).toEqual([]);
    let view = DEFAULT_SESSION_TASKS_VIEW;
    for (const status of ["todo", "in_progress", "blocked", "review"] as const)
      view = toggleHiddenStatus(view, status);
    expect(toggleHiddenStatus(view, "completed")).toBe(view);
    expect(toggleHiddenStatus(view, "todo").hidden).toEqual([
      "in_progress",
      "blocked",
      "review",
    ]);
  });

  it("folds and unfolds status sections, kept in board order (L-459)", () => {
    const view = toggleCollapsedStatus(toggleCollapsedStatus(DEFAULT_SESSION_TASKS_VIEW, "completed"), "todo");
    expect(view.collapsed).toEqual(["todo", "completed"]);
    expect(toggleCollapsedStatus(view, "todo").collapsed).toEqual(["completed"]);
    expect(parseSessionTasksView(JSON.stringify({ collapsed: ["review", 3] })).collapsed).toEqual(["review"]);
  });

  it("groups tasks by status in board order, skipping empty ones", () => {
    const task = (id: string, status: Task["status"]): Task =>
      ({ id, status }) as Task;
    const groups = tasksByStatus([
      task("a", "completed"),
      task("b", "todo"),
      task("c", "completed"),
    ]);
    expect(
      groups.map((group) => [group.status, group.tasks.map((row) => row.id)]),
    ).toEqual([
      ["todo", ["b"]],
      ["completed", ["a", "c"]],
    ]);
  });
});
