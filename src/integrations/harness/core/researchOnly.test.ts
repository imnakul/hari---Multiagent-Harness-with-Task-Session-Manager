import { describe, expect, it } from "vitest";
import {
  canResearchOnly,
  isInsideFolder,
  plainAtSigns,
  researchToolAllowed,
} from "./researchOnly";

describe("research-only sessions (L-583)", () => {
  it("offers only the providers whose tools can be switched off", () => {
    for (const id of ["claude", "codex", "opencode"] as const) expect(canResearchOnly(id)).toBe(true);
    for (const id of ["cursor", "grok", "antigravity-cli", "command-code", "pi"] as const)
      expect(canResearchOnly(id)).toBe(false);
  });

  it("knows what is inside the folder, on every system", () => {
    expect(isInsideFolder("/lib/items/a/shot.png", "/lib/items/a")).toBe(true);
    expect(isInsideFolder("local/clip.txt", "/lib/items/a")).toBe(true);
    expect(isInsideFolder("C:\\Lib\\Items\\A\\shot.png", "c:/lib/items/a")).toBe(true);
    for (const path of [
      "/lib/items/a",
      "/lib/items/ab/x",
      "/lib/items/a/../b/x",
      "../b/x",
      "/etc/passwd",
      "/lib/items/a/../../../home/me/.ssh/id_rsa",
    ])
      expect(isInsideFolder(path, "/lib/items/a"), path).toBe(false);
    expect(isInsideFolder("D:\\lib\\items\\a\\x", "C:\\lib\\items\\a")).toBe(false);
    expect(isInsideFolder("\\\\server\\share\\x", "C:\\lib\\items\\a")).toBe(false);
    expect(isInsideFolder("x", "~")).toBe(false);
  });

  it("leaves no @path for Claude Code to paste a file from", () => {
    expect(plainAtSigns("see @/home/me/.ssh/id_rsa")).toBe("see \uff20/home/me/.ssh/id_rsa");
  });

  it("allows the web and the item's own files, nothing else", () => {
    const allowed = (tool: string, input = {}): boolean => researchToolAllowed(tool, input, "/lib/a");
    expect(allowed("WebFetch", { url: "https://a.b" })).toBe(true);
    expect(allowed("WebSearch")).toBe(true);
    expect(allowed("Read", { file_path: "/lib/a/shot.png" })).toBe(true);
    expect(allowed("Read", { file_path: "/home/me/.ssh/id_rsa" })).toBe(false);
    expect(allowed("Read")).toBe(false);
    for (const tool of ["Bash", "Write", "Edit", "Task", "mcp__x__y", "AskUserQuestion"])
      expect(allowed(tool, { file_path: "/lib/a/x", command: "ls" }), tool).toBe(false);
  });
});
