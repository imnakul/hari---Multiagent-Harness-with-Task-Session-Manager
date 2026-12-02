import { describe, expect, it } from "vitest";

import type { Note } from "../../notes/notes";
import type { Block } from "../../sessions/model/session";
import type { Task } from "../../tasks/tasks";
import { buildSessionOverview } from "./mobileSessionOverview";

const session = { id: "s1", cwd: "E:/proj", blocks: [] as Block[] };
const base = {
  session,
  label: "",
  notes: "",
  panel: { version: 1 as const, points: [], bookmarks: [] },
  tasks: [] as Task[],
  savedNotes: [] as Note[],
};

function task(id: string, sourceSessionId: string): Task {
  return { id, title: `Task ${id}`, body: "", status: "todo", tags: [], sourceSessionId, createdAt: 1, updatedAt: 1, focusDays: [] };
}

function note(id: string, sourceSessionId: string, body = "body"): Note {
  return { id, slug: id, title: `Note ${id}`, body, tags: [], sourceSessionId, slugPending: false, createdAt: 1, updatedAt: 1 };
}

describe("buildSessionOverview (L-452)", () => {
  it("is empty for a chat with nothing saved", () => {
    const overview = buildSessionOverview(base);
    expect(overview.label).toBeNull();
    expect(overview.summary.groups).toEqual([]);
    expect(overview.timeline).toEqual([]);
    expect(overview.bookmarks).toEqual([]);
    expect(overview.files).toEqual([]);
    expect(overview.tasks).toEqual([]);
    expect(overview.notes).toEqual([]);
  });

  it("keeps only this chat's tasks and notes, and cuts long note bodies", () => {
    const overview = buildSessionOverview({
      ...base,
      tasks: [task("a", "s1"), task("b", "other")],
      savedNotes: [note("n1", "s1", "x".repeat(2000)), note("n2", "other")],
    });
    expect(overview.tasks.map((item) => item.id)).toEqual(["a"]);
    expect(overview.notes.map((item) => item.id)).toEqual(["n1"]);
    expect(overview.notes[0].body.length).toBeLessThanOrEqual(1201);
  });

  it("never sends an image bookmark's desktop path, and marks pins", () => {
    const overview = buildSessionOverview({
      ...base,
      panel: {
        version: 1,
        points: [],
        bookmarks: [
          { id: "b1", blockId: "x", text: "Chart", at: 2, kind: "image", content: "C:/secret/shot.png", pinned: true },
          { id: "b2", blockId: "y", text: "Reply start", at: 3, kind: "quote", quote: "the quote" },
        ],
      },
    });
    expect(overview.bookmarks).toEqual([
      { id: "b1", kind: "image", text: "Chart", at: 2, pinned: true },
      { id: "b2", kind: "quote", text: "the quote", at: 3, pinned: false },
    ]);
    expect(JSON.stringify(overview)).not.toContain("secret");
  });

  it("passes the label and the saved summary through", () => {
    const overview = buildSessionOverview({ ...base, label: "  Auth fix ", notes: "Left off: wiring tests\n\n## Goal\nShip it" });
    expect(overview.label).toBe("Auth fix");
    expect(overview.summary.groups.length + (overview.summary.leftOff ? 1 : 0)).toBeGreaterThan(0);
  });
});
