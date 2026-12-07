import { describe, expect, it } from "vitest";
import { isMissingHistoryError, turnLostHistory } from "./missingHistory";
import type { Block } from "./session";

const MISSING =
  "Session 4f1c2d3e-aaaa-bbbb-cccc-000000000000 was not found in this local provider account. Check the provider and account; cloud and public share links cannot be resumed here.";

describe("missing history", () => {
  it("spots the provider's missing-session error", () => {
    expect(isMissingHistoryError(MISSING)).toBe(true);
    expect(isMissingHistoryError(`Error: ${MISSING}`)).toBe(true);
    expect(isMissingHistoryError("Claude is not signed in.")).toBe(false);
  });

  it("reads only the turn's last error", () => {
    const user: Block = { id: "u", role: "user", text: "hi" };
    const lost: Block = { id: "e", role: "system", text: MISSING, notice: "error" };
    const other: Block = { id: "o", role: "system", text: "Rate limited", notice: "error" };
    expect(turnLostHistory([user, lost])).toBe(true);
    expect(turnLostHistory([user, lost, other])).toBe(false);
    expect(turnLostHistory([user])).toBe(false);
  });
});
