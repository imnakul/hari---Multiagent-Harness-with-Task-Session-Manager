// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  addSakhaProject,
  createSakha,
  findSakha,
  listSakhas,
  sakhaLook,
  sakhaProjectsPhrase,
  sakhaWorksOn,
  removeSakha,
  removeSakhaProject,
  reorderSakhas,
} from "./sakha";
import { sakhaBackgroundKey, sakhaChatBackground } from "./sakhaBackground";
import { saveProjectChatBackgroundSettings } from "../../projects/model/projectChatBackground";

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("gives each new Sakha a mascot and color the others are not using", () => {
  const first = createSakha();
  const second = createSakha();
  expect(second.mascot).not.toBe(first.mascot);
  expect(second.color).not.toBe(first.color);
  expect(sakhaLook(first).name).toMatch(/^Sakha[A-Z]/);
  expect(first.projects).toEqual([]);
});

it("adds each project once and takes one away by its path", () => {
  const { id } = createSakha(["/code/app"]);
  addSakhaProject(id, "/code/site");
  addSakhaProject(id, "/code/app/");
  expect(findSakha(id)?.projects).toEqual(["/code/app", "/code/site"]);
  expect(sakhaWorksOn(findSakha(id)!, "/code/site/")).toBe(true);
  removeSakhaProject(id, "/code/app/");
  expect(findSakha(id)?.projects).toEqual(["/code/site"]);
});

it("keeps the rail's order and forgets a removed Sakha", () => {
  const a = createSakha();
  const b = createSakha();
  const c = createSakha();
  reorderSakhas([c.id, a.id, b.id]);
  expect(listSakhas().map((sakha) => sakha.id)).toEqual([c.id, a.id, b.id]);
  removeSakha(a.id);
  expect(listSakhas().map((sakha) => sakha.id)).toEqual([c.id, b.id]);
});

it("names its projects the way a sentence would", () => {
  const project = (name: string) => ({ path: `/code/${name}`, name });
  expect(sakhaProjectsPhrase([])).toBe("");
  expect(sakhaProjectsPhrase([project("app")])).toBe("app");
  expect(
    sakhaProjectsPhrase([project("app"), project("site"), project("api")]),
  ).toBe("app, site and api");
});

it("forgets its background along with the Sakha", () => {
  const sakha = createSakha();
  saveProjectChatBackgroundSettings(sakhaBackgroundKey(sakha.id), {
    path: "/bg/sakha.png",
    emptyOpacity: 0.24,
    sessionOpacity: 0.24,
    scope: "all",
    effect: "gradient-blur",
  });
  expect(sakhaChatBackground(sakha.id)?.path).toBe("/bg/sakha.png");
  removeSakha(sakha.id);
  expect(sakhaChatBackground(sakha.id)).toBeNull();
});
