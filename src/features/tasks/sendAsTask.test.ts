import { describe, expect, it } from "vitest";
import type { Attachment } from "../sessions/model/session";
import { planSendAsTask } from "./sendAsTask";
import { openTaskChoices } from "./sessionTasks";
import type { Task } from "./tasks";

function attachment(kind: Attachment["kind"]): Attachment {
  return { id: kind, name: `${kind}.bin`, mimeType: "x/y", kind, size: 1 };
}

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

describe("planSendAsTask", () => {
  it("splits the first line from the description and keeps images", () => {
    const image = attachment("image");
    expect(planSendAsTask("Fix login\nIt fails.", [image])).toEqual({
      kind: "task",
      title: "Fix login",
      body: "It fails.",
      images: [image],
    });
  });

  it("needs a title", () => {
    expect(planSendAsTask("  \n ", []).kind).toBe("refused");
  });

  it("refuses files that are not images", () => {
    expect(planSendAsTask("Title", [attachment("file")]).kind).toBe("refused");
  });

  it("makes a subtask from a single line", () => {
    expect(planSendAsTask("Write tests", [], "t1")).toEqual({
      kind: "subtask",
      parentId: "t1",
      title: "Write tests",
    });
  });

  it("refuses a subtask with a description or images instead of dropping them", () => {
    expect(planSendAsTask("Write tests\nmore", [], "t1").kind).toBe("refused");
    expect(planSendAsTask("Write tests", [attachment("image")], "t1").kind).toBe("refused");
  });
});

describe("openTaskChoices", () => {
  it("lists this chat's unfinished, unarchived tasks in list order", () => {
    const rows = [
      task("t2", { sourceSessionId: "chat" }),
      task("t1", { sourceSessionId: "chat" }),
      task("t3", { sourceSessionId: "chat", status: "completed" }),
      task("t4", { sourceSessionId: "chat", archivedAt: 5 }),
      task("t5", { sourceSessionId: "other" }),
    ];
    expect(openTaskChoices(rows, "chat")).toEqual([
      { id: "t1", title: "t1" },
      { id: "t2", title: "t2" },
    ]);
  });
});
