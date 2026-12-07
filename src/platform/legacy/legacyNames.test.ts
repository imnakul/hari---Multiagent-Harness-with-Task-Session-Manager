import { describe, expect, it } from "vitest";
import { isLegacyToken, renameLegacyName, renameLegacyValue } from "./legacyNames";
import { importLegacyStorage, LEGACY_STORAGE_MARKER, type LegacyStorage } from "./importLegacyStorage";

describe("renameLegacyName", () => {
  it.each([
    ["monocode:settings", "hari:settings"],
    ["MonoCode", "Hari"],
    ["MONOCODE_HOST_PORT", "HARI_HOST_PORT"],
    ["monos", "sakhas"],
    ["monoId", "sakhaId"],
    ["MonoCodexStore", "SakhaCodexStore"],
    ["railMonosPinned", "railSakhasPinned"],
    ["monocode:railmonospinnedchange", "hari:railsakhaspinnedchange"],
    ["com.monocode.desktop", "com.nakulsrivastava.hari.desktop"],
    ["MONOS_ENABLED", "SAKHAS_ENABLED"],
  ])("renames %s", (from, to) => {
    expect(renameLegacyName(from)).toBe(to);
  });

  it.each([
    "system-mono",
    "sf-mono",
    "font-mono",
    "monospace",
    "monotonic",
    "monochrome",
    "monorepo",
    "Geist Mono",
    "JetBrainsMono",
    "MONOCHROME_HARNESSES",
  ])("leaves %s alone", (text) => {
    expect(renameLegacyName(text)).toBe(text);
  });
});

describe("renameLegacyValue", () => {
  it("renames JSON keys and single-token values but not text or paths", () => {
    const next = JSON.parse(
      renameLegacyValue(
        JSON.stringify({
          monoId: "mono:1",
          kind: "mono",
          cwd: "C:/Code/mono-clone",
          note: "hi Mono",
          font: "system-mono",
        }),
      ),
    ) as Record<string, string>;
    expect(next).toEqual({
      sakhaId: "sakha:1",
      kind: "sakha",
      cwd: "C:/Code/mono-clone",
      note: "hi Mono",
      font: "system-mono",
    });
  });

  it("returns the same text when nothing changes", () => {
    const text = '{ "a": 1 }';
    expect(renameLegacyValue(text)).toBe(text);
    expect(renameLegacyValue("plain text")).toBe("plain text");
  });

  it("tells tokens from text and paths", () => {
    expect(isLegacyToken("mono:abc-1")).toBe(true);
    expect(isLegacyToken("C:/Code/x")).toBe(false);
    expect(isLegacyToken("two words")).toBe(false);
  });
});

function fakeStorage(entries: Record<string, string>): LegacyStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(entries));
  return {
    data,
    get length(): number {
      return data.size;
    },
    key: (index: number): string | null => [...data.keys()][index] ?? null,
    getItem: (key: string): string | null => data.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      data.set(key, value);
    },
    removeItem: (key: string): void => {
      data.delete(key);
    },
  };
}

describe("importLegacyStorage", () => {
  it("moves entries to their new keys once and keeps entries already moved", () => {
    const storage = fakeStorage({
      "monocode:monosEnabled": "true",
      "monocode:openMono": '{"monoId":"mono:1"}',
      "hari:theme": "dark",
      "monocode:theme": "light",
      "terminal-font": "system-mono",
    });
    expect(importLegacyStorage(storage)).toBe(3);
    expect(Object.fromEntries(storage.data)).toEqual({
      "hari:sakhasEnabled": "true",
      "hari:openSakha": '{"sakhaId":"sakha:1"}',
      "hari:theme": "dark",
      "terminal-font": "system-mono",
      [LEGACY_STORAGE_MARKER]: expect.any(String),
    });
    storage.setItem("monocode:late", "x");
    expect(importLegacyStorage(storage)).toBe(0);
    expect(storage.getItem("monocode:late")).toBe("x");
  });
});
