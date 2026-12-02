import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(
  resolve(process.cwd(), "src/features/workspace/ui/PaneTree.tsx"),
  "utf8",
);

describe("split panes keep Tasks mode and Go on (L-451)", () => {
  it.each(["onTasksToggle", "onSendAsTask", "goOnRuns", "goOnCaps", "onGoOnToggle", "onGoOnCap"])(
    "forwards %s to each chat's SessionPane",
    (prop) => {
      expect(SOURCE).toContain(`${prop}={${prop}}`);
    },
  );
});
