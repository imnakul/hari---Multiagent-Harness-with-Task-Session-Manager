import { describe, expect, it } from "vitest";
import type { Note } from "./notes";
import { noteMatchesQuery, sessionNoteGroups } from "./sessionNotes";

function note(id: string, extra: Partial<Note> = {}): Note {
  return {
    id,
    slug: id,
    title: id,
    body: "",
    tags: [],
    slugPending: false,
    createdAt: 1,
    updatedAt: Number(id.replace(/\D/g, "")) || 1,
    ...extra,
  };
}

describe("sessionNoteGroups", () => {
  const notes = [
    note("n1", { sourceSessionId: "chat", sourceCwd: "C:/Work/Sakha" }),
    note("n2", { sourceSessionId: "other", sourceCwd: "c:\\work\\sakha" }),
    note("n3", { sourceSessionId: "chat", sourceCwd: "C:/Work/Sakha" }),
    note("n4", { sourceCwd: "C:/Elsewhere" }),
    note("n5", {}),
  ];

  it("splits this chat from the project's other notes, newest first", () => {
    const groups = sessionNoteGroups(notes, "chat", "C:/Work/Sakha");
    expect(groups.thisChat.map((row) => row.id)).toEqual(["n3", "n1"]);
    expect(groups.project.map((row) => row.id)).toEqual(["n2"]);
  });

  it("has no Project group without a project", () => {
    expect(sessionNoteGroups(notes, "chat", undefined).project).toEqual([]);
  });

  it("matches title, body and tags", () => {
    const row = note("n1", { title: "Plan", body: "login flow", tags: ["auth"] });
    expect(noteMatchesQuery(row, "LOGIN")).toBe(true);
    expect(noteMatchesQuery(row, "auth")).toBe(true);
    expect(noteMatchesQuery(row, "nope")).toBe(false);
    expect(noteMatchesQuery(row, "")).toBe(true);
  });
});
