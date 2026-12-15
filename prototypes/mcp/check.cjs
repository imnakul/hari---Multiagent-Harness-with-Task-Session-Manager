const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await b.newPage({ viewport: { width: 1060, height: 840 } });
    page.setDefaultTimeout(4000);
    page.on("pageerror", (e) => console.log(e.message));
    page.on("console", (m) => {
      if (["error", "warning"].includes(m.type()))
        console.log(m.text().slice(0, 180));
    });
    await page.goto("http://127.0.0.1:5198/prototypes/mcp/", {
      waitUntil: "networkidle",
      timeout: 30000,
    });
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    for (const i of [1, 2, 3]) {
      await page.mouse.click(550, 70);
      await page.keyboard.press(String(i));
      await page.waitForTimeout(350);
      await page.screenshot({ path: "prototypes/mcp/view" + i + ".png" });
      console.log(i, await page.getByRole("switch").count());
      const sw = page.getByRole("switch", { name: /aside · Codex/ });
      const assert = require("node:assert/strict");
      const project = page.getByLabel("Project", { exact: true });
      assert.equal(await sw.isChecked(), false);
      await sw.click();
      await project.selectOption("1");
      assert.equal(await sw.isChecked(), false);
      await project.selectOption("0");
      assert.equal(await sw.isChecked(), true);
      if (i === 1) {
        const global = page.getByRole("switch", { name: /aside · OpenCode/ });
        await global.click();
        await project.selectOption("2");
        assert.equal(await global.isChecked(), true);
        await project.selectOption("0");
      }
      if (i === 2) {
        await page.getByRole("button", { name: /Claude Code.*of/ }).click();
        await page.getByRole("tab", { name: /Available/ }).click();
        await page.getByRole("tab", { name: /All/ }).click();
        await page.getByRole("button", { name: /Codex.*of/ }).click();
      }
      if (i === 3) {
        await page.getByRole("button", { name: /gitnexus/ }).click();
        await page.getByRole("heading", { name: "gitnexus" }).waitFor();
        await page.getByRole("button", { name: /^aside / }).click();
      }
      await page.getByTitle("Edit aside · Codex").click();
      await page.locator("[name=command]").fill("aside --preview");
      await click("Save");
      await page.getByTitle("Edit aside · Codex").click();
      assert.equal(
        await page.locator("[name=command]").inputValue(),
        "aside --preview",
      );
      if (i === 1) await click("Delete");
      else {
        await click("Cancel");
        await page.getByTitle("Delete aside · Codex").click();
      }
      await click("Delete");
      await page.getByTitle("Connect aside · Codex").click();
      await click("Connect");
      await click("Reset demo");
    }
    await page.getByRole("searchbox").fill("gitnexus");
    await page.getByLabel("Project", { exact: true }).selectOption("1");
    await click("Add server");
    await page.locator("[name=name]").fill("sample-mcp");
    await page.locator("[name=command]").fill("sample");
    await click("Add");
    await page.getByText("sample-mcp").first().waitFor();
    console.log("done");
  } finally {
    await b.close();
  }
})();
