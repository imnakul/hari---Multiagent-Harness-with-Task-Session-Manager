// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newProviderAccount, saveProviderAccount } from "../../providers/model/providerAccounts";
import { OPEN_PROVIDER_SETTINGS_EVENT } from "../../providers/ui/ProviderCheckIndicator";
import { agentFor, type LearnAgent } from "../model/prefs";
import { AccountChoice } from "./AccountChoice";
import { LearnPageContext } from "./learnPage";

let root: Root;
let host: HTMLElement;
const setAgent = vi.fn();

const show = (agent: LearnAgent): Promise<void> =>
  act(async () =>
    root.render(
      createElement(
        LearnPageContext.Provider,
        {
          value: {
            active: true,
            bank: [],
            agent,
            setAgent,
            notify: vi.fn(),
            save: () => Promise.resolve(true),
            remove: vi.fn(),
            openQuestion: vi.fn(),
          },
        },
        createElement(AccountChoice),
      ),
    ),
  );
const trigger = (): HTMLButtonElement | null => host.querySelector('[aria-haspopup="menu"]');
const rows = (): HTMLButtonElement[] => [
  ...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("Learn account choice", () => {
  it("shows with a single account, says Interactive, and leads to Settings", async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_PROVIDER_SETTINGS_EVENT, opened, { once: true });
    await show(agentFor("claude"));
    expect(trigger()?.textContent).toContain("Interactive");
    await act(async () => trigger()!.click());
    expect(rows()).toHaveLength(1);
    const add = document.querySelector<HTMLButtonElement>('[role="menuitem"]')!;
    await act(async () => add.click());
    expect(opened).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(0);
  });

  it("lists an account added while the page is open and switches to it", async () => {
    const agent = agentFor("claude");
    await show(agent);
    const second = newProviderAccount("claude", "Work");
    await act(async () => saveProviderAccount(second));
    await act(async () => trigger()!.click());
    expect(rows()).toHaveLength(2);
    await act(async () => rows().find((row) => row.textContent === "Work")!.click());
    expect(setAgent).toHaveBeenCalledWith({ ...agent, accountId: second.id });
  });

  it("is not Interactive for Codex and is absent for Antigravity", async () => {
    await show(agentFor("codex"));
    expect(trigger()?.textContent).not.toContain("Interactive");
    await show(agentFor("antigravity-cli"));
    expect(trigger()).toBeNull();
  });
});
