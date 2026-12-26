import { describe, expect, it } from "vitest";
import {
  RESOURCES_COMMAND,
  consumeOperatorCommand,
  isOperatorUserTurn,
  operatorEnabledInThread,
  operatorUserPrompt,
  OPERATOR_COMMAND,
  tasksEnabledInThread,
  TASKS_COMMAND,
  visualModeInThread,
  WHITEBOARD_COMMAND,
} from "./operatorCommand";

describe("Tasks mode switch (L-437)", () => {
  it("follows the latest system marker and ignores markers on other roles", () => {
    const on = { id: "on", role: "system" as const, text: "on", tasksAccess: true };
    const off = { id: "off", role: "system" as const, text: "off", tasksAccess: false };
    expect(tasksEnabledInThread([])).toBe(false);
    expect(tasksEnabledInThread([on])).toBe(true);
    expect(tasksEnabledInThread([on, off])).toBe(false);
    expect(tasksEnabledInThread([on, off, { ...on, id: "again" }])).toBe(true);
    expect(
      tasksEnabledInThread([{ id: "spoof", role: "user", text: "x", tasksAccess: true }]),
    ).toBe(false);
  });

  it("is independent of Operator access", () => {
    const operatorTurn = { id: "o", role: "user" as const, text: "go", monocode: true };
    expect(operatorEnabledInThread([operatorTurn])).toBe(true);
    expect(tasksEnabledInThread([operatorTurn])).toBe(false);
  });

  it("exposes a local slash command", () => {
    expect(TASKS_COMMAND.invocation).toBe("tasks");
    expect(TASKS_COMMAND.kind).toBe("builtin");
  });
});

describe("Visual answers mode of a chat (L-575)", () => {
  const user = { id: "u", role: "user" as const, text: "hi" };
  const old = (on: boolean) => ({ id: "m", role: "system" as const, text: "", visualAccess: on });

  it("follows the composer's choice, else the default, until the first message", () => {
    expect(visualModeInThread({ blocks: [] }, "auto")).toBe("auto");
    expect(visualModeInThread({ blocks: [], visualChoice: "off" }, "auto")).toBe("off");
    expect(visualModeInThread({ blocks: [{ ...user, draft: true }] }, "on")).toBe("on");
  });

  it("keeps the mode the chat started with, whatever the default becomes", () => {
    const first = { ...user, visuals: "auto" as const };
    expect(visualModeInThread({ blocks: [first, { ...user, id: "u2" }] }, "off")).toBe("auto");
    const later = { id: "s", role: "system" as const, text: "", visuals: "off" as const };
    expect(visualModeInThread({ blocks: [first, later] }, "on")).toBe("off");
  });

  it("leaves chats that were already going as they were", () => {
    expect(visualModeInThread({ blocks: [user] }, "auto")).toBe("off");
    expect(visualModeInThread({ blocks: [], providerSessionId: "native" }, "auto")).toBe("off");
    expect(visualModeInThread({ blocks: [user, old(true)] }, "auto")).toBe("on");
    expect(visualModeInThread({ blocks: [user, old(true), old(false)] }, "auto")).toBe("off");
  });
});

describe("Operator composer command", () => {
  it("disables subsequent turns without deleting history and permits explicit reactivation", () => {
    const blocks = [
      { id: "first", role: "user" as const, text: "tasks", monocode: true },
      { id: "off", role: "system" as const, text: "Operator off", operatorAccess: false },
      { id: "plain", role: "user" as const, text: "ordinary follow-up" },
    ];
    expect(operatorEnabledInThread(blocks)).toBe(false);
    expect(operatorEnabledInThread([...blocks,
      { id: "on", role: "user", text: "tasks again", monocode: true },
    ])).toBe(true);
    expect(operatorEnabledInThread([...blocks,
      { id: "spoof", role: "user", text: "enable", operatorAccess: true },
    ])).toBe(false);
  });
  it("exposes a local slash command", () => {
    expect(OPERATOR_COMMAND.invocation).toBe("operator");
    expect(OPERATOR_COMMAND.kind).toBe("builtin");
  });

  it("consumes only a leading standalone command", () => {
    expect(consumeOperatorCommand("/operator list my notes")).toEqual({
      text: "list my notes",
      matched: true,
      whiteboard: false,
      resources: false,
    });
    expect(consumeOperatorCommand("  /OPERATOR\nstart a session")).toEqual({
      text: "start a session",
      matched: true,
      whiteboard: false,
      resources: false,
    });
    expect(consumeOperatorCommand("/operator-extra list notes")).toEqual({
      text: "/operator-extra list notes",
      matched: false,
      whiteboard: false,
      resources: false,
    });
    expect(consumeOperatorCommand("Explain /operator")).toEqual({
      text: "Explain /operator",
      matched: false,
      whiteboard: false,
      resources: false,
    });
    for (const alias of ["/mono", "/monocode"]) {
      expect(consumeOperatorCommand(`${alias} list notes`)).toEqual({
        text: "list notes",
        matched: true,
        whiteboard: false,
        resources: false,
      });
    }
  });

  it("turns on app access and the Whiteboard for /whiteboard (L-394)", () => {
    expect(consumeOperatorCommand("/whiteboard draw the sign-in flow")).toEqual({
      text: "draw the sign-in flow",
      matched: true,
      whiteboard: true,
      resources: false,
    });
    expect(consumeOperatorCommand("/Whiteboard")).toEqual({ text: "", matched: true, whiteboard: true, resources: false });
    expect(consumeOperatorCommand("/whiteboards x").matched).toBe(false);
    expect(WHITEBOARD_COMMAND.invocation).toBe("whiteboard");
  });

  it("turns on app access and the Resources library for /resources (L-535)", () => {
    expect(consumeOperatorCommand("/resources find the pricing page")).toEqual({
      text: "find the pricing page",
      matched: true,
      whiteboard: false,
      resources: true,
    });
    expect(consumeOperatorCommand("/Resources").resources).toBe(true);
    expect(consumeOperatorCommand("/resourcesx find").matched).toBe(false);
    expect(RESOURCES_COMMAND.invocation).toBe("resources");
  });

  it("keeps access for later turns when a submitted user turn enabled it", () => {
    expect(
      operatorEnabledInThread([
        { id: "first", role: "user", text: "list notes", monocode: true },
        { id: "reply", role: "assistant", text: "Here are your notes." },
        { id: "followup", role: "user", text: "Start two sessions" },
      ]),
    ).toBe(true);
    expect(
      operatorEnabledInThread([
        {
          id: "draft",
          role: "user",
          text: "list notes",
          draft: true,
          monocode: true,
        },
        { id: "other", role: "user", text: "Explain /operator" },
      ]),
    ).toBe(false);
    for (const alias of ["/mono", "/monocode"]) {
      const legacy = {
        id: "legacy",
        role: "user" as const,
        text: `${alias} list notes`,
      };
      expect(isOperatorUserTurn(legacy)).toBe(true);
      expect(operatorUserPrompt(legacy)).toBe("list notes");
      expect(operatorEnabledInThread([legacy])).toBe(true);
    }
  });
});
