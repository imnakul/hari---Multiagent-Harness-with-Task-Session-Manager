import { describe, expect, it } from "vitest";

import {
  formatRunAt,
  orderSchedules,
  parseFinishedSchedule,
  promptPreview,
  scheduleProjectPath,
  type ScheduledPrompt,
} from "./scheduledPrompts";

const base: ScheduledPrompt = {
  id: "a",
  runAt: 0,
  projectId: encodeURIComponent("E:/code/app"),
  projectName: "app",
  text: "Run the tests",
  createdOn: "desktop",
  status: "waiting",
  createdAt: 0,
  updatedAt: 0,
};

describe("scheduled prompts", () => {
  it("names today, tomorrow and yesterday by word", () => {
    const now = new Date(2026, 11, 10, 12, 0);
    expect(formatRunAt(new Date(2026, 11, 10, 15, 0).getTime(), now)).toMatch(/^Today /);
    expect(formatRunAt(new Date(2026, 11, 11, 3, 0).getTime(), now)).toMatch(/^Tomorrow /);
    expect(formatRunAt(new Date(2026, 11, 9, 23, 0).getTime(), now)).toMatch(/^Yesterday /);
    expect(formatRunAt(new Date(2026, 11, 14, 9, 0).getTime(), now)).not.toMatch(/^(Today|Tomorrow|Yesterday)/);
  });

  it("lists waiting ones soonest first, then finished ones newest first", () => {
    const ordered = orderSchedules([
      { ...base, id: "sent-old", status: "sent", runAt: 1, finishedAt: 10 },
      { ...base, id: "later", runAt: 500 },
      { ...base, id: "failed-new", status: "failed", runAt: 2, finishedAt: 20 },
      { ...base, id: "sooner", status: "running", runAt: 100 },
    ]);
    expect(ordered.map((item) => item.id)).toEqual(["sooner", "later", "failed-new", "sent-old"]);
  });

  it("reads a project's folder from its phone id, and none from a remote one", () => {
    expect(scheduleProjectPath(encodeURIComponent("E:/code/app"))).toBe("E:/code/app");
    expect(scheduleProjectPath(":remote:abc")).toBe("");
    expect(scheduleProjectPath("%E0%A4%A")).toBe("");
  });

  it("previews the first line only", () => {
    expect(promptPreview("\n  Fix the build\nthen push")).toBe("Fix the build");
  });

  it("accepts a finished event and rejects a malformed one", () => {
    expect(parseFinishedSchedule({ ...base, status: "failed", error: "Session busy" })?.error).toBe("Session busy");
    expect(parseFinishedSchedule({ ...base, status: "later" })).toBeNull();
  });
});
