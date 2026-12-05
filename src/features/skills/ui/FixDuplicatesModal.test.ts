import { describe, expect, it } from "vitest";
import { turnOffInOrder } from "./FixDuplicatesModal";

describe("turnOffInOrder", () => {
  it("waits for each move before starting the next", async () => {
    const log: string[] = [];
    let running = 0;
    await turnOffInOrder(["a", "b", "c"], async (path) => {
      running += 1;
      expect(running).toBe(1);
      log.push(`start ${path}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(`end ${path}`);
      running -= 1;
    });
    expect(log).toEqual([
      "start a",
      "end a",
      "start b",
      "end b",
      "start c",
      "end c",
    ]);
  });

  it("stops at the first failure", async () => {
    const done: string[] = [];
    await expect(
      turnOffInOrder(["a", "b", "c"], async (path) => {
        if (path === "b") throw new Error("locked");
        done.push(path);
      }),
    ).rejects.toThrow("locked");
    expect(done).toEqual(["a"]);
  });
});
