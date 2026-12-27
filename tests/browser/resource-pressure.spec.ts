import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1300, height: 900 } });

const MB = 1024 * 1024;

// Fork (L-84, L-101, L-477): the process monitor took the place of the separate
// "High usage" notice, so pressure, details and Stop live in one footer button.
test("keeps many processes compact, with details and stop controls on demand", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    localStorage.setItem("monocode.insetLayout", "1");
    localStorage.setItem("monocode.processMonitor", "1");
    (window as unknown as { isTauri: boolean }).isTauri = true;
  });
  await page.goto("/tests/browser/workspace-performance.html");
  await expect(page.locator(".inset-shell")).toBeVisible({ timeout: 15_000 });
  await page.evaluate((mb) => {
    const fixture = window as unknown as {
      resourceStops: string[];
      __TAURI_INTERNALS__: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    fixture.resourceStops = [];
    let owned = Array.from({ length: 6 }, (_, session) => {
      const children = Array.from({ length: 10 }, (_, index) => ({
        pid: 100 + session * 10 + index,
        identity: `process:${session * 10 + index}`,
        parent: index ? 100 + session * 10 : 1,
        name: index ? `node-${"long-package-name-".repeat(12)}` : "claude",
        depth: index ? 1 : 0,
        cpu: 4,
        memory: 120 * mb,
        command: index ? "npm run build" : null,
      }));
      return {
        root: {
          id: `workspace-session-${session}`,
          pid: 100 + session * 10,
          identity: `process:${session * 10}`,
          cwd: "/fixture/project",
          kind: "structured",
          idleMs: 0,
        },
        cpu: 40,
        memory: 1200 * mb,
        processes: children.length,
        status: "live",
        children,
      };
    });
    const app = {
      pid: 1,
      cpu: 2,
      memory: 300 * mb,
      processes: 1,
      unreadable: 0,
      children: [],
    };
    const base = fixture.__TAURI_INTERNALS__.invoke;
    fixture.__TAURI_INTERNALS__.invoke = async (command, args) => {
      if (command === "resource_usage")
        return { cpuPercent: 95, memoryPressure: 2 };
      if (command === "process_monitor_stats") return { app, owned };
      if (command === "process_stop_tool") {
        fixture.resourceStops.push(String(args?.identity));
        owned = owned.map((row) => {
          const children = row.children.filter(
            (item) => item.identity !== args?.identity,
          );
          return { ...row, children, processes: children.length };
        });
        return;
      }
      return base(command, args);
    };
  }, MB);

  const footer = page.getByRole("contentinfo", { name: "Provider usage" });
  const chip = footer.getByRole("button", {
    name: "Process monitor",
    exact: true,
  });
  await expect(chip).toContainText("High usage", { timeout: 15_000 });
  await chip.click();
  const panel = page
    .locator("div")
    .filter({ has: page.getByText("MonoCode processes", { exact: true }) })
    .filter({ has: page.getByText(/^Resource pressure: /) })
    .last();
  await expect(panel.getByText(/^Resource pressure: /)).toBeVisible();
  // One line per chat; its processes stay folded.
  await expect(panel.getByText("10 processes")).toHaveCount(6);
  await expect(panel.getByText("npm run build")).toHaveCount(0);
  const fits = (): Promise<boolean> =>
    panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(await panel.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
    true,
  );
  const bounds = await panel.boundingBox();
  expect(bounds!.width).toBeLessThanOrEqual(560);
  expect(bounds!.height).toBeLessThan(550);
  await page.screenshot({
    path: testInfo.outputPath("resource-pressure-dark.png"),
  });

  const first = panel.getByRole("button", { name: /^(Show|Hide) processes for (?!MonoCode app)/ }).nth(0);
  await first.click();
  const stopTool = panel.getByRole("button", { name: /^Stop tool / });
  await expect(stopTool).toHaveCount(9);
  await stopTool.first().click();
  await expect(panel.getByText("9 processes")).toHaveCount(1);
  expect(
    await page.evaluate(
      () => (window as unknown as { resourceStops: string[] }).resourceStops,
    ),
  ).toEqual(["process:1"]);
  expect(await fits()).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("resource-pressure-details.png"),
  });
  await first.click();

  await page.evaluate(() =>
    document.documentElement.classList.add("theme-light"),
  );
  await page.screenshot({
    path: testInfo.outputPath("resource-pressure-light.png"),
  });

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(chip).toContainText("High usage");

  const modifier = await page.evaluate(() =>
    /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control",
  );
  await page.keyboard.press(`${modifier}+,`);
  await expect(page.locator("[data-app-settings]")).toBeVisible();
  await expect(page.locator(".approval-toast")).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  // The footer is made again after Settings, so it measures from the start.
  await expect(chip).toContainText("High usage", { timeout: 15_000 });
  await expect(page.locator(".approval-toast")).toHaveCount(0);
});
