// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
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

const loadResources = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("../../resources/model/resourceStore", () => ({ loadResources }));
// The real page brings all of Settings with it; the card only needs its frame.
vi.mock("../../settings/ui/SettingsView", () => ({
  Group: ({ title, children }: { title: string; children: ReactNode }) => createElement("section", null, title, children),
  Row: ({ label, description, children }: { label: string; description?: string; children?: ReactNode }) =>
    createElement("div", { "data-row": label }, label, description, children),
}));

import {
  cloudLabel,
  OPEN_CLOUD_SYNC_EVENT,
  type CloudSpaceStatus,
  type CloudSyncStatus,
} from "../model/cloudSync";
import { CloudSyncButton } from "./CloudSyncButton";
import { CloudSyncSettings } from "./CloudSyncSettings";

const URL_SITE = "https://happy-otter-123.convex.site";
const space = (id: string, over: Partial<CloudSpaceStatus> = {}): CloudSpaceStatus => ({
  id,
  on: true,
  syncedAt: Date.now(),
  syncing: false,
  error: "",
  ...over,
});
const OFF: CloudSyncStatus = {
  on: false,
  url: "",
  error: "",
  spaces: [space("learn", { on: false }), space("resources", { on: false })],
};
const linked = (learn: Partial<CloudSpaceStatus> = {}, resources: Partial<CloudSpaceStatus> = {}): CloudSyncStatus => ({
  ...OFF,
  on: true,
  url: URL_SITE,
  spaces: [space("learn", learn), space("resources", { on: false, syncedAt: null, ...resources })],
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;

const status = (next: CloudSyncStatus): Promise<void> => act(async () => tauri.emit?.({ payload: next }));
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
  loadResources.mockClear();
  tauri.invoke.mockReset().mockImplementation((command: string) => {
    if (command === "cloud_sync_status") return Promise.resolve(OFF);
    if (command === "cloud_sync_code") return Promise.resolve({ code: "AAAA-BBBB", link: `harilearn1 ${URL_SITE} AAAA-BBBB` });
    return Promise.resolve();
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(createElement(CloudSyncSettings)));
  await status(OFF);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const row = (label: string): HTMLElement => document.querySelector<HTMLElement>(`[data-row="${label}"]`)!;

it("starts a new copy for both features, then shows its recovery code and phone link", async () => {
  await click("Set up");
  expect(button("Turn on sync").disabled).toBe(true);
  await type("https://", URL_SITE);
  await click("Turn on sync");
  expect(calls("cloud_sync_connect")).toEqual([{ url: URL_SITE, code: null, spaces: ["learn", "resources"] }]);
  expect(loadResources).toHaveBeenCalledOnce();
  await status(linked());
  expect(document.body.textContent).toContain("AAAA-BBBB");
  expect(document.querySelector('img[alt="Code that links your phone"]')).not.toBeNull();
  await click("Copy");
  expect(copyText).toHaveBeenCalledWith("AAAA-BBBB");
});

it("joins with a recovery code for one feature and says why it couldn't", async () => {
  await click("Set up");
  await type("https://", URL_SITE);
  await click("I have a recovery code");
  expect(button("Turn on sync").disabled).toBe(true);
  await type("XXXX", "CCCC");
  await click("Sync Resources");
  tauri.invoke.mockImplementationOnce(() => Promise.reject("This recovery code isn’t complete."));
  await click("Turn on sync");
  expect(calls("cloud_sync_connect")).toEqual([{ url: URL_SITE, code: "CCCC", spaces: ["learn"] }]);
  expect(loadResources).not.toHaveBeenCalled();
  expect(document.querySelector('[role="alert"]')?.textContent).toBe("This recovery code isn’t complete.");
  expect(button("Turn on sync").disabled).toBe(false);
});

it("turns a feature on and off by itself", async () => {
  await status(linked());
  expect(row("Learn").textContent).toContain("Synced just now");
  expect(row("Resources").textContent).not.toContain("synced");
  await click("Sync Resources");
  expect(loadResources).toHaveBeenCalledOnce();
  await click("Sync Learn");
  expect(calls("cloud_sync_set_space")).toEqual([
    { space: "resources", on: true },
    { space: "learn", on: false },
  ]);
});

it("says a feature's own trouble on it, and the connection's once", async () => {
  await status(linked({}, { on: true, error: "Resources trouble" }));
  expect(row("Resources").textContent).toContain("Resources trouble");
  expect(row("Learn").textContent).not.toContain("trouble");
  await status({ ...linked(), error: "Couldn’t reach Convex." });
  expect(document.body.textContent?.split("Couldn’t reach Convex.")).toHaveLength(2);
  expect(row("Learn").textContent).toContain("Couldn’t sync");
});

it("hides the recovery code until asked, and deletes online only after a second yes", async () => {
  await status(linked());
  expect(document.body.textContent).not.toContain("AAAA-BBBB");
  expect(calls("cloud_sync_code")).toEqual([]);
  await click("Delete online copy…");
  expect(calls("cloud_sync_disconnect")).toEqual([]);
  await click("Delete online copy");
  expect(calls("cloud_sync_disconnect")).toEqual([{ erase: true }]);
});

it("turns off on this computer without deleting the online copy", async () => {
  await status(linked());
  await click("Turn off on this computer");
  expect(calls("cloud_sync_disconnect")).toEqual([{ erase: false }]);
});

it("syncs from a feature's bar, and on opening it when the last sync is old", async () => {
  await status(linked({ syncedAt: Date.now() - 120_000 }));
  await act(async () => root.render(createElement(CloudSyncButton, { space: "learn", active: true })));
  expect(calls("cloud_sync_run")).toEqual([{ space: "learn" }]);
  await status(linked());
  await click("Synced just now");
  expect(calls("cloud_sync_run")).toHaveLength(2);
});

it("leads to Settings from the bar of a feature that doesn't sync", async () => {
  await status(linked());
  await act(async () => root.render(createElement(CloudSyncButton, { space: "resources", active: true })));
  const opened = vi.fn();
  window.addEventListener(OPEN_CLOUD_SYNC_EVENT, opened, { once: true });
  await click("Set up sync with your phone");
  expect(opened).toHaveBeenCalledOnce();
  expect(calls("cloud_sync_run")).toEqual([]);
});

it("says how fresh the copy is", () => {
  const learn = space("learn");
  expect(cloudLabel({ ...learn, syncing: true }, 0)).toBe("Syncing…");
  expect(cloudLabel({ ...learn, error: "x" }, 0)).toBe("Couldn’t sync");
  expect(cloudLabel({ ...learn, syncedAt: null }, 0)).toBe("Not synced yet");
  expect(cloudLabel({ ...learn, syncedAt: 1_000 }, 121_000)).toMatch(/^Synced 2/);
});
