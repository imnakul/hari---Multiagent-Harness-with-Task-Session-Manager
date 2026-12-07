import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import releaseSnapshot from "./fixtures/appConfig.release.json";

const require = createRequire(import.meta.url);
const { buildConfig, versionCode } = require("../app.config.js") as {
  buildConfig: (config: unknown, variant: "dev" | "release") => Record<string, any>;
  versionCode: (version: string) => number;
};
const { version } = require("../../package.json") as { version: string };

/**
 * The snapshot with this release's version in it: each release bumps the
 * version, and that is the only part of the release config meant to change.
 */
function expectedRelease(): typeof releaseSnapshot {
  const expected = structuredClone(releaseSnapshot);
  const code = versionCode(version);
  expected.version = version;
  expected.android.versionCode = code;
  expected.extra.hari.version = version;
  expected.extra.hari.versionCode = code;
  return expected;
}
const { expo } = require("../app.json") as { expo: unknown };

describe("app.config.js variants (L-413)", () => {
  it("leaves the release config exactly as it was at snapshot c70ef78c", () => {
    const release = buildConfig(structuredClone(expo), "release");
    expect(JSON.parse(JSON.stringify(release))).toEqual(expectedRelease());
    expect(release.name).toBe("Hari");
    expect(release.scheme).toBe("hari");
    expect(release.android.package).toBe("com.nakulsrivastava.hari.phone");
    expect(release.extra.hari.variant).toBeUndefined();
  });

  it("makes Hari Dev with its own name, package and scheme", () => {
    const dev = buildConfig(structuredClone(expo), "dev");
    expect(dev.name).toBe("Hari Dev");
    expect(dev.android.package).toBe("com.nakulsrivastava.hari.phone.dev");
    expect(dev.scheme).toBe("hari-dev");
    expect(dev.extra.hari.variant).toBe("dev");
    expect(dev.android.versionCode).toBe(versionCode(version));
    expect(dev.updates).toEqual({ enabled: false });
  });
});

describe("versionCode (MAJOR.MINOR.BUILD)", () => {
  it("numbers every release above the one before", () => {
    expect(versionCode("0.16.0-local92")).toBe(160092);
    expect(versionCode("0.16.93")).toBe(160093);
    expect(versionCode("0.17.0")).toBe(170000);
    expect(versionCode("1.0.0")).toBe(1_000_000);
  });

  it("refuses versions outside Android's range", () => {
    expect(() => versionCode("0.100.0")).toThrow();
    expect(() => versionCode("0.16.10000")).toThrow();
  });
});
