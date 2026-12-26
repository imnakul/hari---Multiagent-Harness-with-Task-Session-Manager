import type { BuiltinSkill } from "../../skills/model/skills";
import type { VisualMode } from "../../visual/model/visualAnswers";
import type { Block, Session } from "./session";

export const OPERATOR_COMMAND: BuiltinSkill = {
  kind: "builtin",
  name: "operator",
  invocation: "operator",
  description:
    "Give this thread access to MonoCode sessions, Session Manager Todos, folders, notes, and Task Manager.",
  scope: "builtin",
  source: "monocode",
};

/**
 * Fork (L-394): the composer's Whiteboard item. It turns on app access like
 * /operator and asks the agent to draw its answer with whiteboard.draw.
 */
export const WHITEBOARD_COMMAND: BuiltinSkill = {
  kind: "builtin",
  name: "whiteboard",
  invocation: "whiteboard",
  description: "Draw the answer as a visual on a new Whiteboard sheet.",
  scope: "builtin",
  source: "monocode",
};

/**
 * Fork (L-535): `/resources` turns on app access like /operator and tells the
 * agent how to search, read, save and update the Resources library. Aside's
 * chats send through the same path, so it works there too.
 */
export const RESOURCES_COMMAND: BuiltinSkill = {
  kind: "builtin",
  name: "resources",
  invocation: "resources",
  description: "Find, read or save items in your Resources library.",
  scope: "builtin",
  source: "monocode",
};

/**
 * Fork (L-437): the composer's Tasks item. It switches Tasks mode on or off for
 * the chat; the chat then reads and writes the task list and nothing else.
 */
export const TASKS_COMMAND: BuiltinSkill = {
  kind: "builtin",
  name: "tasks",
  invocation: "tasks",
  description: "Give this chat a task list that you and Claude both edit.",
  scope: "builtin",
  source: "monocode",
};

/**
 * Fork (L-478): the composer's Visual item. It switches Visual answers on or off
 * for the chat; replies may then carry `openui` blocks the chat draws as UI.
 */
export const VISUAL_COMMAND: BuiltinSkill = {
  kind: "builtin",
  name: "visual",
  invocation: "visual",
  description: "Let Claude add cards, tables and charts to its answers.",
  scope: "builtin",
  source: "monocode",
};

/** Activate app access with a leading composer command. */
export function consumeOperatorCommand(text: string): {
  text: string;
  matched: boolean;
  /** /whiteboard: app access plus the instruction to draw on the Whiteboard. */
  whiteboard: boolean;
  /** /resources: app access plus the Resources library instructions (L-535). */
  resources: boolean;
} {
  // Keep the old spellings as unlisted aliases for existing drafts and threads.
  const match = text.match(
    /^\s*\/(operator|mono|monocode|whiteboard|resources)(?=\s|$)\s*/i,
  );
  if (!match)
    return { text, matched: false, whiteboard: false, resources: false };
  const name = match[1]?.toLowerCase();
  return {
    text: text.slice(match[0].length),
    matched: true,
    whiteboard: name === WHITEBOARD_COMMAND.name,
    resources: name === RESOURCES_COMMAND.name,
  };
}

const LEGACY_COMMAND = /^\s*\/(?:mono|monocode)(?=\s|$)\s*/i;

/** A submitted /operator turn keeps CLI access available in later turns. */
export function isOperatorUserTurn(block: Block): boolean {
  return (
    block.role === "user" &&
    !block.draft &&
    !block.internal &&
    // This persisted field keeps its original name for saved session compatibility.
    (block.monocode === true || LEGACY_COMMAND.test(block.text))
  );
}

/** Old command messages remain enabled and render without their old prefix. */
export function operatorUserPrompt(block: Block): string {
  const legacy = block.text.match(LEGACY_COMMAND);
  if (!legacy) return block.text;
  return (
    block.text.slice(legacy[0].length).trim() ||
    "Explain what you can do in MonoCode with the app CLI."
  );
}

/** Fork (L-437): whether the latest `tasksAccess` marker of the chat switched Tasks mode on. */
export function tasksEnabledInThread(blocks: Block[]): boolean {
  let enabled = false;
  for (const block of blocks)
    if (block.role === "system" && typeof block.tasksAccess === "boolean")
      enabled = block.tasksAccess;
  return enabled;
}

/**
 * Fork (L-478, L-575): the Visual answers mode of a chat. The latest marker
 * wins: `visuals` on the first message or on a later switch, or the on/off
 * marker of older chats. Until its first message a chat follows the choice made
 * in its composer, or else `fallback` (the default for new chats). A chat that
 * was already going without a marker stays off.
 */
export function visualModeInThread(
  session: Pick<Session, "blocks" | "visualChoice" | "providerSessionId">,
  fallback: VisualMode,
): VisualMode {
  let mode: VisualMode | null = null;
  for (const block of session.blocks) {
    if (block.visuals) mode = block.visuals;
    else if (block.role === "system" && typeof block.visualAccess === "boolean")
      mode = block.visualAccess ? "on" : "off";
  }
  if (mode) return mode;
  if (visualThreadStarted(session)) return "off";
  return session.visualChoice ?? fallback;
}

/** Whether the chat has had a turn, here or natively before it was opened here. */
export function visualThreadStarted(
  session: Pick<Session, "blocks" | "providerSessionId">,
): boolean {
  return (
    !!session.providerSessionId ||
    session.blocks.some((block) => block.role === "user" && !block.draft)
  );
}

export function operatorEnabledInThread(blocks: Block[]): boolean {
  let enabled = false;
  for (const block of blocks) {
    if (block.role === "system" && typeof block.operatorAccess === "boolean")
      enabled = block.operatorAccess;
    else if (isOperatorUserTurn(block)) enabled = true;
  }
  return enabled;
}
