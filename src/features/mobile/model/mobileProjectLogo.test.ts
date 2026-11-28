import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../platform/tauri/fs", () => ({ readBinaryFile: vi.fn() }));

import { projectKey } from "../../../shared/lib/paths";
import { saveTabGroupLogo } from "../../workspace/model/tabGroups";
import { mobileLogoToken, mobileProjectLogo, PHONE_LOGO_EDGE } from "./mobileProjectLogo";

function mockLocalStorage() {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
      clear: () => data.clear(),
      key: (index: number) => [...data.keys()][index] ?? null,
      get length() {
        return data.size;
      },
    },
    configurable: true,
  });
  data.set("monocode:tab-group:key-version", "2");
}

const PROJECT = "E:/code/app";
const idOf = (path: string) => `id:${path}`;
const draw = vi.fn(async (_bytes: Uint8Array, _mime: string, _edge: number) => ({
  mimeType: "image/png" as const,
  data: "UE5H",
}));

beforeEach(() => {
  mockLocalStorage();
  Object.defineProperty(globalThis, "window", { value: { dispatchEvent: () => true }, configurable: true });
  draw.mockClear();
});

describe("mobileLogoToken (L-428)", () => {
  it("is absent without a logo and changes with the file and its revision", () => {
    expect(mobileLogoToken(PROJECT, {}, 1)).toBeUndefined();
    saveTabGroupLogo(projectKey(PROJECT), "C:/data/project-logos/a.png");
    const first = mobileLogoToken(PROJECT, undefined, 1);
    expect(first).toBeTruthy();
    expect(mobileLogoToken(PROJECT, undefined, 2)).not.toBe(first);
    saveTabGroupLogo(projectKey(PROJECT), "C:/data/project-logos/a.svg");
    expect(mobileLogoToken(PROJECT, undefined, 1)).not.toBe(first);
  });
});

describe("mobileProjectLogo (L-428)", () => {
  it("draws the project's own logo file at the phone's size", async () => {
    saveTabGroupLogo(projectKey(PROJECT), "C:/data/project-logos/a.svg");
    const read = vi.fn(async () => Uint8Array.from([1, 2]));
    await expect(mobileProjectLogo(idOf(PROJECT), [PROJECT], idOf, read, draw)).resolves.toEqual({
      mimeType: "image/png",
      data: "UE5H",
    });
    expect(read).toHaveBeenCalledWith("C:/data/project-logos/a.svg");
    expect(draw).toHaveBeenCalledWith(Uint8Array.from([1, 2]), "image/svg+xml", PHONE_LOGO_EDGE);
  });

  it("refuses an unknown project or one with no logo", async () => {
    const read = vi.fn(async () => new Uint8Array());
    await expect(mobileProjectLogo("id:other", [PROJECT], idOf, read, draw)).rejects.toThrow(
      "no longer available",
    );
    await expect(mobileProjectLogo(idOf(PROJECT), [PROJECT], idOf, read, draw)).rejects.toThrow("no logo");
    expect(read).not.toHaveBeenCalled();
  });

  it("refuses a logo in a format it can't name", async () => {
    saveTabGroupLogo(projectKey(PROJECT), "C:/data/project-logos/a.bmp");
    const read = vi.fn(async () => new Uint8Array());
    await expect(mobileProjectLogo(idOf(PROJECT), [PROJECT], idOf, read, draw)).rejects.toThrow("format");
    expect(read).not.toHaveBeenCalled();
  });
});
