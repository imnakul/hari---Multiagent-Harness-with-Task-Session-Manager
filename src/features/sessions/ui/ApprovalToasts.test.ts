// @vitest-environment happy-dom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { updateNotificationPreferences } from "../../notifications/model/notificationPreferences";
import { pendingApprovalForSession } from "../../notifications/model/approvalToast";
import { ApprovalToasts } from "./ApprovalToasts";

type Notice = ComponentProps<typeof ApprovalToasts>["notices"][number];
function notice(
  id: string,
  kind: Notice["kind"] = "approval",
  requestId = 1,
): Notice {
  return {
    sessionId: id,
    requestId,
    label: `Request ${id}`,
    kind,
    session: {
      id,
      cwd: `/projects/${id}`,
      title: id,
      harness: "codex",
      model: "",
      modelSettings: {},
      runtimeMode: "supervised",
      blocks: [],
    },
  };
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  onApproval.mockClear();
  onFocusSession.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const onApproval = vi.fn();
const onFocusSession = vi.fn();
function render(notices: Notice[]) {
  root.render(
    createElement(ApprovalToasts, { notices, onApproval, onFocusSession }),
  );
}
function visibleRequests() {
  return [...document.querySelectorAll(".approval-toast")].map(
    (item) => item.textContent,
  );
}

it("hides muted project approval popups while another project's controls remain usable", async () => {
  updateNotificationPreferences(["local:/projects/private"], {
    mutedUntil: null,
  });
  act(() => render([notice("private"), notice("work")]));
  expect(visibleRequests()).toHaveLength(1);
  expect(visibleRequests()[0]).toContain("Request work");
  const allow = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === "Allow once",
  )!;
  act(() => allow.click());
  expect(onApproval).toHaveBeenCalledWith("work", 1, "allow");
});

it("shows and forwards Allow for this chat only when the notice has a hint", async () => {
  const capable = notice("work");
  capable.session.blocks = [
    {
      id: "approval-block",
      role: "tool",
      text: "Read source",
      approval: {
        requestId: 1,
        sessionScopeHint: "Stop asking for this in this chat.",
      },
    },
  ];
  const pending = pendingApprovalForSession(capable.session);
  expect(pending?.sessionScopeHint).toBe("Stop asking for this in this chat.");
  await act(async () =>
    render([{ ...pending!, session: capable.session }]),
  );
  const sessionButton = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Allow for this chat",
  );
  expect(sessionButton?.getAttribute("title")).toBe(
    "Stop asking for this in this chat.",
  );
  expect(sessionButton?.getAttribute("aria-description")).toBe(
    "Stop asking for this in this chat.",
  );
  act(() => sessionButton?.click());
  expect(onApproval).toHaveBeenCalledWith("work", 1, "allow", "session");
});

it("prefers the verified MCP server option over tool session approval and forwards server scope", async () => {
  const capable = notice("work");
  capable.session.blocks = [
    {
      id: "approval-block",
      role: "tool",
      text: "Search docs",
      approval: {
        requestId: 1,
        sessionScopeHint: "Allow this tool for this chat.",
        serverScope: {
          serverName: "docs",
          hint: "Allow tools from docs for this chat.",
        },
      },
    },
  ];
  const pending = pendingApprovalForSession(capable.session);
  expect(pending?.serverScope?.serverName).toBe("docs");
  await act(async () => render([{ ...pending!, session: capable.session }]));
  const serverButton = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Always for chat",
  );
  expect(serverButton?.getAttribute("title")).toBe(
    "Allow tools from docs for this chat.",
  );
  const approvalButtons = [
    ...document.querySelectorAll(".approval-toast > div button"),
  ].map((button) => button.textContent);
  expect(approvalButtons).toEqual([
    "Allow once",
    "Always for chat",
    "Deny",
  ]);
  act(() => serverButton?.click());
  expect(onApproval).toHaveBeenCalledWith("work", 1, "allow", "server");
});

it("keeps one-time approvals to Allow once and Deny", async () => {
  await act(async () => render([notice("work")]));
  const approvalButtons = [...document.querySelectorAll(".approval-toast > div button")]
    .map((button) => button.textContent);
  expect(approvalButtons).toEqual(["Allow once", "Deny"]);
  expect(document.body.textContent).not.toContain("Allow for this chat");
});

it("immediately hides an existing question when its notification category is disabled", async () => {
  await act(async () => render([notice("work", "question")]));
  expect(visibleRequests()).toHaveLength(1);
  act(() =>
    updateNotificationPreferences(["local:/projects/work"], {
      disabled: ["agentInput"],
    }),
  );
  expect(visibleRequests()).toHaveLength(0);
});

it("does not replay a mounted approval after its path is resumed", async () => {
  let now = 1_800_000_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  const ids = ["local:/projects/work"];
  updateNotificationPreferences(ids, {
    mutedUntil: null,
  });
  await act(async () => render([notice("work")]));
  expect(visibleRequests()).toHaveLength(0);
  now += 1000;
  act(() =>
    updateNotificationPreferences(ids, {
      mutedUntil: undefined,
    }),
  );
  expect(visibleRequests()).toHaveLength(0);
  now += 1;
  await act(async () => render([notice("work", "approval", 2)]));
  expect(visibleRequests()).toHaveLength(1);
});

it.each(["resume", "expiry", "category"] as const)(
  "does not replay a suppressed request after %s, but shows a new request",
  async (reason) => {
    let now = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const ids = ["local:/projects/private"];
    updateNotificationPreferences(
      ids,
      reason === "category"
        ? { disabled: ["agentInput"] }
        : { mutedUntil: reason === "expiry" ? now + 60_000 : null },
    );
    await act(async () => render([notice("private", "question")]));
    expect(visibleRequests()).toHaveLength(0);
    now += 120_000;
    act(() => {
      if (reason === "resume")
        updateNotificationPreferences(ids, { mutedUntil: undefined });
      else if (reason === "category")
        updateNotificationPreferences(ids, { disabled: [] });
      else window.dispatchEvent(new Event("focus"));
    });
    expect(visibleRequests()).toHaveLength(0);
    now += 1;
    await act(async () => render([notice("private", "question", 2)]));
    expect(visibleRequests()).toHaveLength(1);
  },
);

it("shows an unsent message with Resend, Open chat and Dismiss (L-584)", () => {
  const onResend = vi.fn();
  const onDismissUnsent = vi.fn();
  const unsent = {
    session: notice("work").session,
    blockId: "b1",
    text: "Please fix the menu",
    reason: "Claude's prompt never showed the message.",
    canResend: true,
  };
  const show = (canResend: boolean) =>
    act(() =>
      root.render(
        createElement(ApprovalToasts, {
          notices: [],
          unsent: [{ ...unsent, canResend }],
          onApproval,
          onFocusSession,
          onResend,
          onDismissUnsent,
        }),
      ),
    );
  const press = (label: string) =>
    act(() =>
      [...document.querySelectorAll("button")]
        .find((item) => item.textContent === label)!
        .click(),
    );
  show(true);
  expect(visibleRequests()[0]).toContain("Please fix the menu");
  press("Resend");
  press("Open chat");
  press("Dismiss");
  expect(onResend).toHaveBeenCalledWith("work");
  expect(onFocusSession).toHaveBeenCalledWith("work");
  expect(onDismissUnsent).toHaveBeenCalledWith("work", "b1");
  show(false);
  expect(document.body.textContent).not.toContain("Resend");
});
