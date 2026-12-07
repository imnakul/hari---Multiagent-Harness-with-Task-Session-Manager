// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function stubStorage(entries: [string, string][]) {
  const stored = new Map(entries);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
  return stored;
}

it("turns each project's Sakha into one of its own that works on that project", async () => {
  const stored = stubStorage([
    ["hari:project-agents", JSON.stringify({ "/code/app": "chat-1" })],
    [
      "hari:project-agent-profiles",
      JSON.stringify({
        "/code/app": { name: "Skull", claim: "claimed" },
        "/code/site": { claim: "claimed" },
        "/code/off": { claim: "declined" },
      }),
    ],
    ["hari:tab-group:mascots", JSON.stringify({ "/code/app": "skull" })],
  ]);
  const { isSakhaSession, listSakhas, sakhaForSession } = await import("./sakha");

  const sakhas = listSakhas();
  expect(sakhas.map((sakha) => sakha.projects)).toEqual([
    ["/code/app"],
    ["/code/site"],
  ]);
  expect(sakhaForSession("chat-1")).toMatchObject({
    name: "Skull",
    mascot: "skull",
    projects: ["/code/app"],
    legacyProject: "/code/app",
  });
  expect(isSakhaSession("chat-1")).toBe(true);
  expect(sakhas[1].sessionId).toBeUndefined();
  expect(
    [...stored.keys()].filter((key) => /agent|sakhas|profiles/.test(key)),
  ).toEqual([]);
});

it("migrates only once, so a deleted Sakha stays deleted", async () => {
  stubStorage([["hari:sakhas", JSON.stringify({ "/code/app": "chat-1" })]]);
  const sakha = await import("./sakha");
  const [only] = sakha.listSakhas();
  sakha.removeSakha(only.id);
  vi.resetModules();
  const again = await import("./sakha");
  expect(again.listSakhas()).toEqual([]);
});
