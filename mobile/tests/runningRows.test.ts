import { describe, expect, it, vi } from "vitest";

import { groupOf, nextFinished, recentRows, viewedRowKey } from "@/features/tabs/runningRows";
import type { Sakha, Project, SessionSummary } from "@/features/workspace/types";

// Hoisted above the imports by Vitest.
vi.mock("expo-constants", () => ({ default: { expoConfig: null } }));

const session = (id: string, extra: Partial<SessionSummary>): SessionSummary =>
  ({ id, projectId: "p1", title: id, updatedAt: 0, ...extra }) as SessionSummary;
const sakha = (id: string, extra: Partial<Sakha>): Sakha =>
  ({ id, name: id, status: "idle", lastActiveAt: 0, ...extra }) as Sakha;
const projects = new Map<string, Project>([["p1", { id: "p1", name: "Alpha" } as Project]]);

describe("recentRows (L-427)", () => {
  it("lists needs-you first, then the most recent, stopped ones included", () => {
    const rows = recentRows(
      [
        session("S1", { busy: true, updatedAt: 10 }),
        session("S2", { waiting: "approval", updatedAt: 9 }),
        session("S3", { updatedAt: 11 }),
      ],
      [sakha("M1", { status: "working", lastActiveAt: 9.5 })],
      projects,
      5,
    );
    // L-486: grouped — needs you, then working, then the rest, newest first in each.
    expect(rows.map((row) => row.key)).toEqual(["session:S2", "session:S1", "sakha:M1", "session:S3"]);
    expect(rows[0]).toMatchObject({ name: "Alpha", needsYou: true, live: true });
    expect(rows[3]).toMatchObject({ live: false, needsYou: false });
  });
  it("keeps only the newest `count`, but never drops one at work", () => {
    const rows = recentRows(
      [
        session("old-busy", { busy: true, updatedAt: 1 }),
        session("a", { updatedAt: 5 }),
        session("b", { updatedAt: 4 }),
        session("c", { updatedAt: 3 }),
      ],
      [],
      projects,
      2,
    );
    expect(rows.map((row) => row.key)).toEqual(["session:old-busy", "session:a", "session:b"]);
  });
  it("puts a Sakha that needs you with the waiting sessions", () => {
    const rows = recentRows(
      [session("S1", { busy: true, updatedAt: 10 })],
      [sakha("M1", { status: "needs-you", lastActiveAt: 1 })],
      projects,
      5,
    );
    expect(rows.map((row) => row.key)).toEqual(["sakha:M1", "session:S1"]);
  });
  it("leaves Sakha sessions to the Sakha row, and never-active Sakhas out", () => {
    expect(recentRows([session("S4", { busy: true, sakhaId: "M1" })], [sakha("M1", {})], projects, 5)).toEqual([]);
  });
  it("leaves hidden projects out before counting, unless one needs you (L-479)", () => {
    const rows = recentRows(
      [
        session("scratch", { projectId: "p2", updatedAt: 9 }),
        session("scratch-asks", { projectId: "p2", waiting: "question", updatedAt: 1 }),
        session("a", { updatedAt: 5 }),
        session("b", { updatedAt: 4 }),
      ],
      [],
      projects,
      2,
      new Set(["p2"]),
    );
    expect(rows.map((row) => row.key)).toEqual(["session:scratch-asks", "session:a", "session:b"]);
  });
});

describe("Recent groups (L-486)", () => {
  it("puts a finished, unopened row in Done and keeps it past `count`", () => {
    const rows = recentRows(
      [session("new", { updatedAt: 5 }), session("finished", { updatedAt: 1 })],
      [],
      projects,
      1,
      new Set(),
      new Set(["session:finished"]),
    );
    expect(rows.map((row) => [row.key, groupOf(row)])).toEqual([
      ["session:finished", "done"],
      ["session:new", "other"],
    ]);
  });
  it("marks a row done when it stops, and clears it when opened or working again", () => {
    const live = new Set(["session:a", "sakha:m"]);
    let done = nextFinished(live, new Set(["sakha:m"]), new Set(), null);
    expect([...done]).toEqual(["session:a"]);
    // Working again: back to Running, out of Done.
    expect([...nextFinished(new Set(), new Set(["session:a"]), done, null)]).toEqual([]);
    // Opened: out of Done.
    expect([...nextFinished(new Set(), new Set(), done, "session:a")]).toEqual([]);
    // On screen as it stops: never marked.
    done = nextFinished(new Set(["session:a"]), new Set(), new Set(), "session:a");
    expect(done.size).toBe(0);
  });
  it("reads the open session or Sakha from the route", () => {
    expect(viewedRowKey("/project/p1/session/s%201")).toBe("session:s 1");
    expect(viewedRowKey("/sakha/m1")).toBe("sakha:m1");
    expect(viewedRowKey("/running")).toBeNull();
  });
});
