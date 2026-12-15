import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

type Manifest = {
  manifest: {
    application: { activity: { $: Record<string, string> }[] }[];
  };
};
type ModConfig = { modResults: Manifest };
const withConfigChanges = require("../plugins/with-main-activity-config-changes.js") as (config: object) => {
  mods: { android: { manifest: (config: object) => Promise<ModConfig> } };
};

function manifestWith(configChanges: string): Manifest {
  return {
    manifest: {
      application: [
        {
          activity: [
            {
              $: { "android:name": ".MainActivity", "android:configChanges": configChanges },
              "intent-filter": [
                {
                  action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
                  category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
                },
              ],
            } as { $: Record<string, string> },
          ],
        },
      ],
    },
  };
}

async function configChangesAfter(configChanges: string): Promise<string[]> {
  const config = withConfigChanges({ name: "Hari", slug: "hari" });
  const result = await config.mods.android.manifest({
    ...config,
    modResults: manifestWith(configChanges),
    modRequest: { platform: "android", modName: "manifest", projectRoot: ".", introspect: true },
    modRawConfig: { name: "Hari", slug: "hari" },
  });
  return result.modResults.manifest.application[0]!.activity[0]!.$["android:configChanges"]!.split("|");
}

describe("MainActivity configChanges (L-510)", () => {
  it("handles the Settings changes that recreated the activity and broke the pickers", async () => {
    const changes = await configChangesAfter("keyboard|orientation|uiMode");
    expect(changes).toEqual([
      "keyboard",
      "orientation",
      "uiMode",
      "fontScale",
      "fontWeightAdjustment",
      "density",
      "locale",
      "layoutDirection",
    ]);
  });

  it("keeps each change once when Expo already lists it", async () => {
    const changes = await configChangesAfter("locale|fontScale");
    expect(changes.filter((change) => change === "locale")).toHaveLength(1);
    expect(changes.filter((change) => change === "fontScale")).toHaveLength(1);
  });
});
