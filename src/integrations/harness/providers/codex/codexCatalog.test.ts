// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const child = vi.hoisted(() => ({
  spawnChild: vi.fn(async () => {
    throw new Error("stop here");
  }),
}));
vi.mock("../../core/child", () => ({
  resolveCodexBinary: async () => ({ path: "codex" }),
  spawnChild: child.spawnChild,
  killChild: async () => undefined,
  watchChild: () => undefined,
  unwatchChild: () => undefined,
}));
vi.mock("../../../../platform/tauri/fs", () => ({ homeDir: async () => "/home" }));

import {
  saveProviderAccount,
  setPreferredProviderAccount,
} from "../../../../features/providers/model/providerAccounts";
import { discoverCodexModels } from "./codexCatalog";

beforeEach(() => {
  localStorage.clear();
  child.spawnChild.mockClear();
});

describe("Codex model list account (L-481)", () => {
  it("uses the CLI login until another Default is chosen", async () => {
    await expect(discoverCodexModels()).rejects.toThrow("stop here");
    expect(child.spawnChild.mock.calls[0]).toEqual([
      expect.any(String),
      "codex",
      ["app-server"],
      "/home",
      undefined,
      "codex",
    ]);
  });

  it("reads the models with the Default account's sign-in", async () => {
    saveProviderAccount({ id: "account-pro", provider: "codex", label: "Pro" });
    setPreferredProviderAccount("codex", "account-pro");
    await expect(discoverCodexModels()).rejects.toThrow("stop here");
    expect(child.spawnChild.mock.calls[0][4]).toEqual({
      provider: "codex",
      id: "account-pro",
    });
  });
});
