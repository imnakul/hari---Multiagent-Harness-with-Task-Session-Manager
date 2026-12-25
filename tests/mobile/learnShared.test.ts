import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Fork (Hari, L-565): the phone app doesn't import desktop code, so Learn's
// questions and rules are copied there. The desktop's files are the originals.
const originals = resolve(__dirname, "../../src/features/learn/model");
const copies = resolve(__dirname, "../../mobile/src/features/learn/shared");
const read = (path: string) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");

describe("Learn's shared files", () => {
  const files = readdirSync(copies, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"));

  it("finds the copies", () => {
    expect(files.length).toBeGreaterThan(10);
  });
  it.each(files)("%s matches the desktop's", (file) => {
    expect(
      read(join(copies, file)) === read(join(originals, file)),
      `${file} differs: change src/features/learn/model/ and copy it to mobile/src/features/learn/shared/ again`,
    ).toBe(true);
  });
});
