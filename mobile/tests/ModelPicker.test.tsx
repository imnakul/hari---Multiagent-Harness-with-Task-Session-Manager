import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ModelList } from "@/features/models/ModelPicker";
import {
  useForgetChoiceOnLeave,
  useSessionChoice,
} from "@/features/models/sessionChoice";
import type { ModelCatalog } from "@/features/models/types";
import type { Project } from "@/features/workspace/types";

const desktop = vi.hoisted(() => ({
  fingerprint: "model-picker-desktop",
  configure: vi.fn(),
  dismissTo: vi.fn(),
  listModels: vi.fn(),
  usage: vi.fn(),
}));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    onPress,
    accessibilityLabel,
    accessibilityRole,
    accessibilityState,
    disabled,
  }: {
    children?: ReactNode;
    onPress?: () => void;
    accessibilityLabel?: string;
    accessibilityRole?: string;
    accessibilityState?: { checked?: boolean; expanded?: boolean };
    disabled?: boolean;
  }) => (
    <button
      onClick={onPress}
      disabled={disabled}
      aria-label={accessibilityLabel}
      role={accessibilityRole}
      aria-checked={accessibilityState?.checked}
      aria-expanded={accessibilityState?.expanded}
    >
      {children}
    </button>
  ),
  ActivityIndicator: () => null,
  Switch: () => null,
  StyleSheet: { hairlineWidth: 1 },
  Alert: { alert: vi.fn() },
}));
const kept = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-sqlite/kv-store", () => ({
  default: {
    getItemSync: (key: string) => kept.get(key) ?? null,
    setItemSync: (key: string, value: string) => void kept.set(key, value),
  },
}));
vi.mock("expo-haptics", () => ({ selectionAsync: vi.fn() }));
vi.mock("expo-router", () => ({ router: { dismissTo: desktop.dismissTo } }));
vi.mock("@expo/ui", () => ({ Host: () => null, Slider: () => null }));
vi.mock("@expo/ui/swift-ui", () => ({ Host: () => null, Slider: () => null }));
vi.mock("@expo/ui/swift-ui/modifiers", () => ({
  accessibilityLabel: vi.fn(),
  tint: vi.fn(),
}));
vi.mock("@/features/connection/ConnectionProvider", () => ({
  useConnection: () => ({
    pairing: { desktop: { fingerprint: desktop.fingerprint } },
    command: desktop.usage,
  }),
}));
vi.mock("@/features/settings/defaultModel", () => ({
  useDefaultModel: () => null,
  useDefaultRuntimeMode: () => null,
}));
vi.mock("@/features/settings/SettingsUI", () => ({
  SettingsPage: ({ children }: { children?: ReactNode }) => (
    <section>{children}</section>
  ),
}));
vi.mock("@/features/sessions/ProviderLogo", () => ({
  ProviderLogo: () => null,
}));
vi.mock("@/ui/Icon", () => ({ Icon: () => null }));
vi.mock("@/ui/Collapsible", () => ({
  Collapsible: ({ open, children }: { open: boolean; children?: ReactNode }) =>
    open ? <div>{children}</div> : null,
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children?: ReactNode }) => <div>{children}</div> },
  Easing: { out: () => null, cubic: null },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (value: unknown) => ({ get: () => value, set: () => {} }),
  withTiming: (value: unknown) => value,
}));
vi.mock("@/ui/theme", () => {
  const colors = {
    content: "white",
    muted: "gray",
    accent: "blue",
    stroke: "gray",
  };
  return {
    useColors: () => colors,
    withAlpha: (color: string) => color,
    themedStyles: (create: (value: typeof colors) => object) => () =>
      create(colors),
  };
});
vi.mock("@/features/workspace/WorkspaceProvider", () => ({
  useWorkspace: () => ({
    projects: [project],
    allProjects: [project, elsewhere],
    sessions: [{ id: "existing", runtimeMode: "full-access" }],
    configureSession: desktop.configure,
    listModels: desktop.listModels,
  }),
}));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const project = { id: "project", defaultRuntimeMode: "supervised" } as Project;
// On the computer but not in this phone's workspace (a schedule can use it).
const elsewhere = { id: "elsewhere", defaultRuntimeMode: "supervised" } as Project;
const catalog: ModelCatalog = {
  harnesses: [
    { id: "codex", label: "Codex" },
    { id: "claude", label: "Claude Code" },
  ],
  models: [
    { id: "codex:gpt", harness: "codex", name: "GPT", settings: [] },
    { id: "codex:mini", harness: "codex", name: "Mini", settings: [] },
    { id: "claude:sonnet", harness: "claude", name: "Sonnet", settings: [] },
  ],
  runtimeModes: [],
  current: {
    harness: "codex",
    model: "codex:gpt",
    modelSettings: {},
    runtimeMode: "full-access",
    providerAccountId: "account-work",
  },
  accounts: [
    { id: "default", provider: "codex", label: "Personal" },
    { id: "account-work", provider: "codex", label: "Work" },
    { id: "default", provider: "claude", label: "Claude personal" },
  ],
  selectedAccounts: { codex: "default", claude: "default" },
};

describe("account picker in the model sheet", () => {
  let root: ReturnType<typeof createRoot>;
  let container: HTMLDivElement;
  let draft: ReturnType<typeof useSessionChoice>;
  function Screen({ sessionId, target = project }: { sessionId?: string; target?: Project }) {
    draft = useSessionChoice(target, undefined);
    useForgetChoiceOnLeave(target.id, undefined);
    useForgetChoiceOnLeave(target.id, "existing");
    return (
      <ModelList
        projectId={target.id}
        sessionId={sessionId}
        query=""
      />
    );
  }
  const render = (sessionId?: string, target?: Project) =>
    act(async () => {
      root.render(<Screen sessionId={sessionId} target={target} />);
      await Promise.resolve();
    });
  const click = (label: string) =>
    act(() => {
      const button = [...container.querySelectorAll("button")].find(
        (element) =>
          element.getAttribute("aria-label") === label ||
          element.textContent?.startsWith(label),
      );
      expect(button, label).toBeDefined();
      button!.click();
    });
  beforeEach(() => {
    vi.clearAllMocks();
    desktop.fingerprint = "model-picker-desktop";
    desktop.listModels.mockResolvedValue(catalog);
    desktop.usage.mockResolvedValue({
      accounts: {
        default: {
          status: { tone: "ready", label: "Ready", detail: null },
          updatedAt: 1,
          stale: false,
          meters: [
            {
              title: "5h",
              usedPercent: 30,
              percent: 30,
              label: "30% used",
              reset: "Resets in 2h",
            },
          ],
        },
      },
    });
    container = document.createElement("div");
    root = createRoot(container);
  });
  afterEach(() => act(() => root.unmount()));

  it("chooses an account for a new session and keeps choices separate across providers", async () => {
    await render();
    click("Account: Personal");
    expect(
      container
        .querySelector('[role="radio"][aria-checked="true"]')
        ?.getAttribute("aria-label"),
    ).toBe("Personal");
    click("Work");
    expect(draft.accounts.codex).toBe("account-work");
    expect(draft.chosen?.pick.harness).toBe("codex");
    // Fork (Hari, L-502): a provider is chosen after Switch.
    click("Switch from GPT");
    expect(container.textContent).toContain("Choose a provider");
    click("Claude Code");
    await act(async () => {
      click("Sonnet");
    });
    expect(
      container.querySelector('[aria-label="Account: Claude personal"]'),
    ).not.toBeNull();
    expect(draft.accounts.claude).toBeUndefined();
    expect(desktop.configure).not.toHaveBeenCalled();
    expect(desktop.dismissTo).not.toHaveBeenCalled();
  });

  it("opens a fresh conversation when changing an existing chat's pinned account", async () => {
    await render("existing");
    click("Account: Work");
    expect(container.textContent).toContain(
      "Switching accounts opens a new chat.",
    );
    click("Personal");
    expect(draft.accounts.codex).toBe("default");
    expect(draft.chosen?.pick).toEqual({
      harness: "codex",
      model: "codex:gpt",
      modelSettings: {},
    });
    expect(draft.startAccess).toBe("full-access");
    expect(desktop.configure).not.toHaveBeenCalled();
    expect(desktop.dismissTo).toHaveBeenCalledWith({
      pathname: "/project/[projectId]",
      params: { projectId: "project" },
    });
  });

  it("keeps model selection usable with an older desktop", async () => {
    desktop.listModels.mockResolvedValue({
      ...catalog,
      accounts: undefined,
      selectedAccounts: undefined,
    });
    await render();
    expect(container.textContent).toContain("GPT");
    expect(container.querySelector('[aria-label^="Account:"]')).toBeNull();
  });

  it("shows usage in the collapsed account card and refreshes without switching", async () => {
    await render();
    expect(container.textContent).toContain("30% used");
    expect(container.textContent).toContain("5h · 2h");
    await act(async () => {
      click("Refresh account usage");
    });
    expect(desktop.usage).toHaveBeenLastCalledWith("accounts.usage", {
      projectId: "project",
      provider: "codex",
      refresh: true,
    });
    expect(draft.accounts).toEqual({});
    expect(desktop.configure).not.toHaveBeenCalled();
  });

  it("shows the models from the last connection while the computer is off", async () => {
    desktop.fingerprint = "offline-desktop";
    kept.set(`hari.modelCatalog.v1:offline-desktop\nproject\n`, JSON.stringify(catalog));
    desktop.listModels.mockRejectedValue(new Error("Connect your desktop first"));
    await render();
    expect(container.textContent).toContain("GPT");
    expect(container.textContent).toContain("from the last time");
  });

  it("keeps a project's models on the phone after they load", async () => {
    await render();
    expect(kept.get(`hari.modelCatalog.v1:model-picker-desktop\nproject\n`)).toBe(
      JSON.stringify(catalog),
    );
    expect(container.textContent).not.toContain("from the last time");
  });

  it("loads the models of a project outside this phone's workspace", async () => {
    await render(undefined, elsewhere);
    expect(desktop.listModels).toHaveBeenCalledWith("elsewhere", undefined);
    expect(container.textContent).toContain("GPT");
  });

  it("says so, rather than spinning, when the project is gone", async () => {
    await render(undefined, { id: "gone", defaultRuntimeMode: "supervised" } as Project);
    expect(desktop.listModels).not.toHaveBeenCalled();
    expect(container.textContent).toContain("isn’t on your computer");
  });

  it("changes the model within the provider from the folded list under the effort", async () => {
    await render();
    const toggle = () => container.querySelector('[aria-label="Codex models, 2"]')!;
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(container.textContent).not.toContain("Mini");
    click("Codex models, 2");
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      click("Mini");
    });
    expect(draft.chosen?.pick.model).toBe("codex:mini");
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the provider's models in place when Switch picks the provider in use", async () => {
    await render();
    click("Switch from GPT");
    click("Codex, 2 models");
    expect(container.textContent).not.toContain("Choose a provider");
    expect(
      container.querySelector('[aria-label="Codex models, 2"]')!.getAttribute("aria-expanded"),
    ).toBe("true");
  });

  it("hides the previous desktop's profiles while a different desktop loads", async () => {
    await render();
    expect(
      container.querySelector('[aria-label="Account: Personal"]'),
    ).not.toBeNull();
    desktop.fingerprint = "different-desktop";
    desktop.listModels.mockReturnValue(new Promise(() => {}));
    await render();
    expect(container.querySelector('[aria-label^="Account:"]')).toBeNull();
  });
});
