import { describe, expect, it } from "vitest";
import {
  nextComputer,
  parseComputers,
  restoreComputers,
  withComputer,
  withoutComputer,
} from "@/features/connection/computers";
import type { Desktop } from "@/features/connection/nativeLink";

const desktop = (fingerprint: string, name = fingerprint): Desktop => ({
  name,
  fingerprint,
  deviceId: `device-${fingerprint}`,
  addresses: [{ host: `${fingerprint}.local`, port: 38416 }],
});
const pc = desktop("pc", "PC");
const laptop = desktop("laptop", "Laptop");

describe("paired computers (L-480)", () => {
  it("adds a new computer at the end and updates a known one in place", () => {
    const list = withComputer([pc], laptop);
    expect(list.map((item) => item.name)).toEqual(["PC", "Laptop"]);
    const moved = { ...pc, addresses: [{ host: "10.0.0.2", port: 1 }] };
    expect(withComputer(list, moved)).toEqual([moved, laptop]);
    expect(withoutComputer(list, "pc")).toEqual([laptop]);
  });

  it("reads a stored list without damaged entries or repeats", () => {
    const stored = JSON.stringify([pc, { name: "No fingerprint" }, laptop, { ...pc, name: "PC again" }, 5]);
    expect(parseComputers(stored).map((item) => item.name)).toEqual(["PC again", "Laptop"]);
    expect(parseComputers("not json")).toEqual([]);
    expect(parseComputers(JSON.stringify({ pc }))).toEqual([]);
    expect(parseComputers(null)).toEqual([]);
  });

  it("brings a phone paired before L-480 into the list", () => {
    expect(restoreComputers(null, JSON.stringify(pc))).toEqual({ computers: [pc], active: pc, changed: true });
    expect(restoreComputers(JSON.stringify([pc, laptop]), JSON.stringify(laptop))).toEqual({
      computers: [pc, laptop],
      active: laptop,
      changed: false,
    });
  });

  it("keeps the active pairing's newer addresses", () => {
    const moved = { ...laptop, addresses: [{ host: "100.64.0.9", port: 38416 }] };
    const restored = restoreComputers(JSON.stringify([pc, laptop]), JSON.stringify(moved));
    expect(restored.computers).toEqual([pc, moved]);
    expect(restored.changed).toBe(true);
  });

  it("restores no active computer from a missing or damaged pairing", () => {
    expect(restoreComputers(JSON.stringify([pc]), null)).toEqual({ computers: [pc], active: null, changed: false });
    expect(restoreComputers(null, "{broken").active).toBeNull();
  });

  it("moves to the next computer after removing one, else the one before", () => {
    const tablet = desktop("tablet");
    const list = [pc, laptop, tablet];
    expect(nextComputer(list, "pc")).toBe(laptop);
    expect(nextComputer(list, "laptop")).toBe(tablet);
    expect(nextComputer(list, "tablet")).toBe(laptop);
    expect(nextComputer([pc], "pc")).toBeNull();
  });
});
