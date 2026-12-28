import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

vi.mock("../../resources/model/resourceStore", () => ({ loadResources: () => Promise.resolve() }));

import { CLOUD_SPACES } from "./cloudSpaces";

const rust = (file: string): string => readFileSync(new URL(`../../../../src-tauri/src/${file}`, import.meta.url), "utf8");

// A feature is plugged in on both sides; one without the other would never show or sync.
it("names the same features as the computer's side", () => {
  const list = /static SPACES[^=]*= \[([^\]]*)\]/.exec(rust("cloud_sync/mod.rs"))?.[1] ?? "";
  const modules = [...list.matchAll(/crate::(\w+)::SPACE/g)].map((match) => match[1]);
  const ids = modules.map((name) => /static SPACE: Space = Space \{\s*id: "([a-z-]+)"/.exec(rust(`${name}.rs`))?.[1]);
  expect(ids).toEqual(CLOUD_SPACES.map(({ id }) => id));
});
