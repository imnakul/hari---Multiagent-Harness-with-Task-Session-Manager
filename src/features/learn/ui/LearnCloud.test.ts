// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const tauri = vi.hoisted(() => ({
  invoke: vi.fn(),
  emit: null as ((event: { payload: unknown }) => void) | null,
}));
const copyText = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@tauri-apps/api/core", () => ({ invoke: tauri.invoke, isTauri: () => true }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: (_name: string, take: (event: { payload: unknown }) => void) => {
    tauri.emit = take;
    return Promise.resolve(() => undefined);
  },
}));
vi.mock("../../../platform/tauri/clipboard", () => ({ copyText }));
vi.mock("qrcode", () => ({ default: { toDataURL: () => Promise.resolve("data:image/png;base64,AA==") } }));

import { cloudLabel, type LearnCloudStatus } from "../model/learnCloud";
import { LearnCloudButton, LearnCloudSetting } from "./LearnCloud";

const URL_SITE = "https://happy-otter-123.convex.site";
const OFF: LearnCloudStatus = { on: false, url: "", syncedAt: null, syncing: false, error: "" };
const ON: LearnCloudStatus = { ...OFF, on: true, url: URL_SITE, syncedAt: Date.now() };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;

const status = (next: LearnCloudStatus): Promise<void> => act(async () => tauri.emit?.({ payload: next }));
function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find(
    (entry) => entry.getAttribute("aria-label") === name || entry.textContent?.trim() === name,
  );
  if (!found) throw new Error(`No button "${name}" in: ${document.body.textContent}`);
  return found;
}
const click = (name: string): Promise<void> => act(async () => button(name).click());
const type = (placeholder: string, value: string): Promise<void> =>
  act(async () => {
    const field = [...document.querySelectorAll("input")].find((entry) => entry.placeholder.startsWith(placeholder))!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const calls = (name: string): unknown[] => tauri.invoke.mock.calls.filter(([command]) => command === name).map(([, args]) => args);

beforeEach(async () => {
  tauri.invoke.mockReset().mockImplementation((command: string) => {
    if (command === "learn_cloud_status") return Promise.resolve(OFF);
    if (command === "learn_cloud_code") return Promise.resolve({ code: "AAAA-BBBB", link: `harilearn1 ${URL_SITE} AAAA-BBBB` });
    return Promise.resolve();
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(createElement(LearnCloudSetting)));
  await status(OFF);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it("starts a new copy, then shows its recovery code and phone link", async () => {
  await click("Set up");
  expect(button("Turn on sync").disabled).toBe(true);
  await type("https://", URL_SITE);
  await click("Turn on sync");
  expect(calls("learn_cloud_connect")).toEqual([{ url: URL_SITE, code: null }]);
  await status(ON);
  expect(document.body.textContent).toContain("AAAA-BBBB");
  expect(document.querySelector('img[alt="Code that links your phone"]')).not.toBeNull();
  await click("Copy");
  expect(copyText).toHaveBeenCalledWith("AAAA-BBBB");
});

it("joins with a recovery code and says why it couldn't", async () => {
  await click("Set up");
  await type("https://", URL_SITE);
  await click("I have a recovery code");
  expect(button("Turn on sync").disabled).toBe(true);
  await type("XXXX", "CCCC");
  tauri.invoke.mockImplementationOnce(() => Promise.reject("This recovery code isn’t complete."));
  await click("Turn on sync");
  expect(calls("learn_cloud_connect")).toEqual([{ url: URL_SITE, code: "CCCC" }]);
  expect(document.querySelector('[role="alert"]')?.textContent).toBe("This recovery code isn’t complete.");
  expect(button("Turn on sync").disabled).toBe(false);
});

it("hides the recovery code until asked, and deletes online only after a second yes", async () => {
  await status(ON);
  await click("Manage");
  expect(document.body.textContent).not.toContain("AAAA-BBBB");
  expect(calls("learn_cloud_code")).toEqual([]);
  await click("Delete online copy…");
  expect(calls("learn_cloud_disconnect")).toEqual([]);
  await click("Delete online copy");
  expect(calls("learn_cloud_disconnect")).toEqual([{ erase: true }]);
});

it("turns off on this computer without deleting the online copy", async () => {
  await status(ON);
  await click("Manage");
  await click("Turn off on this computer");
  expect(calls("learn_cloud_disconnect")).toEqual([{ erase: false }]);
});

it("syncs from Learn's bar, and on opening Learn when the last sync is old", async () => {
  await status({ ...ON, syncedAt: Date.now() - 120_000 });
  await act(async () => root.render(createElement(LearnCloudButton, { active: true })));
  expect(calls("learn_cloud_sync")).toHaveLength(1);
  await status(ON);
  await click("Synced just now");
  expect(calls("learn_cloud_sync")).toHaveLength(2);
});

it("says how fresh the copy is", () => {
  expect(cloudLabel({ ...ON, syncing: true }, 0)).toBe("Syncing…");
  expect(cloudLabel({ ...ON, error: "x" }, 0)).toBe("Couldn’t sync");
  expect(cloudLabel({ ...ON, syncedAt: null }, 0)).toBe("Not synced yet");
  expect(cloudLabel({ ...ON, syncedAt: 1_000 }, 121_000)).toMatch(/^Synced 2/);
});
