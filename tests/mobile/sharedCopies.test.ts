import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Fork (Hari, L-565, L-579): the phone app doesn't import desktop code, so what
// both need is copied there. The desktop's files are the originals.
const read = (path: string) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");

describe.each([
  ["learn", 11],
  ["resources", 1],
])("%s's shared files", (feature, atLeast) => {
  const originals = resolve(__dirname, `../../src/features/${feature}/model`);
  const copies = resolve(__dirname, `../../mobile/src/features/${feature}/shared`);
  const files = readdirSync(copies, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"));

  it("finds the copies", () => {
    expect(files.length).toBeGreaterThanOrEqual(atLeast);
  });
  it.each(files)("%s matches the desktop's", (file) => {
    expect(
      read(join(copies, file)) === read(join(originals, file)),
      `${file} differs: change src/features/${feature}/model/ and copy it to mobile/src/features/${feature}/shared/ again`,
    ).toBe(true);
  });
});
