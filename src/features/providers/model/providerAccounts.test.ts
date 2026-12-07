// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  catalogProviderAccount,
  DEFAULT_PROVIDER_ACCOUNT_ID,
  newProviderAccount,
  preferredProviderAccountId,
  providerAccountsDefaultFirst,
  setPreferredProviderAccount,
  providerAccountLabel,
  providerAccountExists,
  providerAccounts,
  removeProviderAccount,
  renameProviderAccount,
  saveProviderAccount,
  selectedProviderAccountId,
  selectProviderAccount,
  supportsAccountProfiles,
} from "./providerAccounts";

beforeEach(() => {
  localStorage.clear();
});

describe("provider accounts", () => {
  it("always exposes the provider-owned default account", () => {
    expect(providerAccounts("claude")).toEqual([
      {
        id: DEFAULT_PROVIDER_ACCOUNT_ID,
        provider: "claude",
        label: "Default account",
        isDefault: true,
      },
    ]);
  });

  it("lists Devin with only its CLI login and refuses named profiles", () => {
    expect(supportsAccountProfiles("devin")).toBe(false);
    expect(supportsAccountProfiles("codex")).toBe(true);
    saveProviderAccount({ id: "account-work", provider: "devin", label: "Work" });
    // Stale storage from elsewhere is ignored too.
    localStorage.setItem(
      "monocode.providerAccounts.v1",
      JSON.stringify({ devin: [{ id: "account-old", provider: "devin", label: "Old" }] }),
    );
    expect(providerAccounts("devin").map((account) => account.id)).toEqual([
      DEFAULT_PROVIDER_ACCOUNT_ID,
    ]);
    expect(renameProviderAccount("devin", "default", "Personal")?.label).toBe("Personal");
    expect(providerAccountLabel("devin", "default")).toBe("Personal");
  });

  it("stores named profiles separately per provider", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
      "00000000-0000-4000-8000-000000000001",
    );
    const work = newProviderAccount("claude", "  Work   account  ");
    saveProviderAccount(work);

    expect(providerAccounts("claude").map((account) => account.label)).toEqual([
      "Default account",
      "Work account",
    ]);
    expect(providerAccounts("codex")).toHaveLength(1);
    expect(providerAccountLabel("claude", work.id)).toBe("Work account");
  });

  it("falls back to the default account for malformed stored profiles", () => {
    localStorage.setItem(
      "monocode.providerAccounts.v1",
      JSON.stringify({ claude: { id: "not-an-array" } }),
    );

    expect(providerAccounts("claude").map((account) => account.id)).toEqual([
      DEFAULT_PROVIDER_ACCOUNT_ID,
    ]);
  });

  it("falls back when the stored root is not a record", () => {
    for (const malformed of ["null", "[]", "42"]) {
      localStorage.setItem("monocode.providerAccounts.v1", malformed);
      expect(providerAccounts("claude").map((account) => account.id)).toEqual([
        DEFAULT_PROVIDER_ACCOUNT_ID,
      ]);
    }

    localStorage.setItem("monocode.providerAccountSelections.v1", "null");
    expect(selectedProviderAccountId("claude", "/repo")).toBe(
      DEFAULT_PROVIDER_ACCOUNT_ID,
    );
  });

  it("replaces malformed provider storage when saving an account", () => {
    localStorage.setItem(
      "monocode.providerAccounts.v1",
      JSON.stringify({ codex: "not-an-array" }),
    );

    expect(() =>
      saveProviderAccount({
        id: "account-work",
        provider: "codex",
        label: "Work",
      }),
    ).not.toThrow();
    expect(providerAccounts("codex").map((account) => account.label)).toEqual([
      "Default account",
      "Work",
    ]);
  });

  it("discards malformed account entries when saving an account", () => {
    localStorage.setItem(
      "monocode.providerAccounts.v1",
      JSON.stringify({
        codex: [
          null,
          42,
          { id: "account-missing-label", provider: "codex" },
          { id: "account-keep", provider: "codex", label: "Keep" },
        ],
      }),
    );

    expect(() =>
      saveProviderAccount({
        id: "account-work",
        provider: "codex",
        label: "Work",
      }),
    ).not.toThrow();
    expect(providerAccounts("codex").map((account) => account.label)).toEqual([
      "Default account",
      "Keep",
      "Work",
    ]);
  });

  it("remembers a selection per project and ignores unknown ids", () => {
    const work = {
      id: "account-work",
      provider: "codex" as const,
      label: "Work",
    };
    saveProviderAccount(work);
    selectProviderAccount("codex", "/repo/one", work.id);

    expect(selectedProviderAccountId("codex", "/repo/one")).toBe(work.id);
    expect(selectedProviderAccountId("codex", "/repo/two")).toBe(
      DEFAULT_PROVIDER_ACCOUNT_ID,
    );
    selectProviderAccount("codex", "/repo/one", "missing");
    expect(selectedProviderAccountId("codex", "/repo/one")).toBe(work.id);
  });

  it("renames a named account without changing its identity or order", () => {
    saveProviderAccount({
      id: "account-work",
      provider: "codex",
      label: "Wrk",
    });
    saveProviderAccount({
      id: "account-personal",
      provider: "codex",
      label: "Personal",
    });

    expect(
      renameProviderAccount("codex", "account-work", "  Work   account  "),
    ).toEqual({
      id: "account-work",
      provider: "codex",
      label: "Work account",
    });
    expect(providerAccounts("codex").map((account) => account.id)).toEqual([
      DEFAULT_PROVIDER_ACCOUNT_ID,
      "account-work",
      "account-personal",
    ]);
  });

  it("removes named account metadata and every project selection", () => {
    const work = {
      id: "account-work",
      provider: "claude" as const,
      label: "Work",
    };
    saveProviderAccount(work);
    selectProviderAccount("claude", "/repo/one", work.id);
    selectProviderAccount("claude", "/repo/two", work.id);

    expect(removeProviderAccount("claude", work.id)).toBe(true);
    expect(providerAccountExists("claude", work.id)).toBe(false);
    expect(selectedProviderAccountId("claude", "/repo/one")).toBe(
      DEFAULT_PROVIDER_ACCOUNT_ID,
    );
    expect(selectedProviderAccountId("claude", "/repo/two")).toBe(
      DEFAULT_PROVIDER_ACCOUNT_ID,
    );
  });

  it("renames but does not remove the provider-owned default account", () => {
    expect(renameProviderAccount("codex", "default", "  Personal  ")).toEqual({
      id: DEFAULT_PROVIDER_ACCOUNT_ID,
      provider: "codex",
      label: "Personal",
      isDefault: true,
    });
    expect(removeProviderAccount("codex", "default")).toBe(false);
    expect(providerAccounts("codex")[0]?.label).toBe("Personal");
  });

  it("preserves a custom default name when named profiles change", () => {
    renameProviderAccount("claude", "default", "Primary");
    saveProviderAccount({
      id: "account-work",
      provider: "claude",
      label: "Work",
    });
    removeProviderAccount("claude", "account-work");

    expect(providerAccounts("claude")[0]?.label).toBe("Primary");
  });
});

describe("default account (L-481)", () => {
  it("uses the chosen default for new chats without a project pick", () => {
    const work = { id: "account-work", provider: "claude" as const, label: "Work" };
    const home = { id: "account-home", provider: "claude" as const, label: "Home" };
    saveProviderAccount(work);
    saveProviderAccount(home);
    expect(preferredProviderAccountId("claude")).toBe(DEFAULT_PROVIDER_ACCOUNT_ID);

    setPreferredProviderAccount("claude", home.id);
    expect(preferredProviderAccountId("claude")).toBe(home.id);
    expect(selectedProviderAccountId("claude", "/repo/one")).toBe(home.id);
    expect(providerAccountsDefaultFirst("claude").map((a) => a.id)).toEqual([
      home.id,
      DEFAULT_PROVIDER_ACCOUNT_ID,
      work.id,
    ]);
    // Other providers keep their own default.
    expect(preferredProviderAccountId("codex")).toBe(DEFAULT_PROVIDER_ACCOUNT_ID);

    // A project's own pick still wins.
    selectProviderAccount("claude", "/repo/one", work.id);
    expect(selectedProviderAccountId("claude", "/repo/one")).toBe(work.id);
    expect(selectedProviderAccountId("claude", "/repo/two")).toBe(home.id);
  });

  it("ignores unknown accounts and falls back when the default is removed", () => {
    const work = { id: "account-work", provider: "codex" as const, label: "Work" };
    saveProviderAccount(work);
    setPreferredProviderAccount("codex", "missing");
    expect(preferredProviderAccountId("codex")).toBe(DEFAULT_PROVIDER_ACCOUNT_ID);

    setPreferredProviderAccount("codex", work.id);
    removeProviderAccount("codex", work.id);
    expect(preferredProviderAccountId("codex")).toBe(DEFAULT_PROVIDER_ACCOUNT_ID);
    expect(providerAccountsDefaultFirst("codex")[0].id).toBe(DEFAULT_PROVIDER_ACCOUNT_ID);
  });

  it("choosing the CLI login again clears the stored default", () => {
    const work = { id: "account-work", provider: "codex" as const, label: "Work" };
    saveProviderAccount(work);
    setPreferredProviderAccount("codex", work.id);
    setPreferredProviderAccount("codex", DEFAULT_PROVIDER_ACCOUNT_ID);
    expect(localStorage.getItem("monocode.providerAccountDefault.v1")).toBe("{}");
    expect(preferredProviderAccountId("codex")).toBe(DEFAULT_PROVIDER_ACCOUNT_ID);
  });
});

describe("model list account (L-481)", () => {
  it("reads models with the chosen Default, or the CLI login", () => {
    expect(catalogProviderAccount("codex")).toBeUndefined();
    saveProviderAccount({ id: "account-pro", provider: "codex", label: "Pro" });
    setPreferredProviderAccount("codex", "account-pro");
    expect(catalogProviderAccount("codex")).toEqual({ provider: "codex", id: "account-pro" });
    expect(catalogProviderAccount("claude")).toBeUndefined();
  });
});
