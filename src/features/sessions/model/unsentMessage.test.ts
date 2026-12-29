import { expect, it, vi } from "vitest";
import type { WorkspaceTab } from "../../workspace/model/layout";
import { newSession, type Block, type Session } from "./session";
import {
  dismissUnsent,
  markNotSent,
  resendPlan,
  unsentNotices,
  withoutFailedTurn,
} from "./unsentMessage";

vi.mock("../../monos/model/mono", async (original) => ({
  ...(await original<typeof import("../../monos/model/mono")>()),
  isMonoSession: (id: string) => id === "mono",
}));

const user = (id: string, extra: Partial<Block> = {}): Block => ({
  id,
  role: "user",
  text: `message ${id}`,
  ...extra,
});
const reply = (id: string): Block => ({ id, role: "assistant", text: "Done." });
const failure = (id: string): Block => ({
  id,
  role: "system",
  text: "Claude stopped.",
  notice: "error",
});
const chat = (blocks: Block[], extra: Partial<Session> = {}): Session => ({
  ...newSession("claude", "/work"),
  id: "chat",
  blocks,
  ...extra,
});
const notSent = {
  reason: "Claude's prompt never showed the message.",
  resend: { text: "/operator message b" },
};

it("marks the message that failed and offers it again exactly as it was sent", () => {
  const picture = { id: "p", name: "a.png", path: "/a.png" } as unknown as NonNullable<
    Block["attachments"]
  >[number];
  const marked = markNotSent(
    chat([user("a"), reply("r"), user("b", { attachments: [picture] }), failure("e")]),
    notSent,
  );
  expect(marked.blocks[0].notSent).toBeUndefined();
  expect(marked.blocks[2].notSent).toEqual(notSent);
  expect(resendPlan(marked)).toEqual({
    text: "/operator message b",
    attachments: [picture],
  });
});

it("never marks an earlier message when the app wrote the failed turn itself", () => {
  const session = chat([user("a"), reply("r"), user("b", { internal: true })]);
  expect(markNotSent(session, notSent)).toBe(session);
});

it("offers Resend after an error only when the agent did nothing with the message", () => {
  expect(resendPlan(chat([user("a"), failure("e")]))).toEqual({
    text: "message a",
    attachments: [],
  });
  expect(resendPlan(chat([user("a"), reply("r"), failure("e")]))).toBeNull();
  expect(resendPlan(chat([user("a"), reply("r")]))).toBeNull();
  expect(resendPlan(chat([user("a"), failure("e")], { busy: true }))).toBeNull();
});

it("does not offer a message whose text alone is not what was sent", () => {
  const noted = user("a", { noteCard: { id: "n", slug: "n", title: "Note" } });
  expect(resendPlan(chat([noted, failure("e")]))).toBeNull();
  const build = markNotSent(chat([user("a")]), { reason: "No." });
  expect(resendPlan(build)).toBeNull();
});

it("leaves a Mono's queued message to its own Retry", () => {
  const session = chat([user("a", { notSent }), failure("e")], {
    queuedMessages: [{ id: "q", blockId: "a", text: "message a", attachments: [] }],
  });
  expect(resendPlan(session)).toBeNull();

  // Other waiting messages would go first, so Resend could not replace the turn.
  const waiting = {
    queuedMessages: [{ id: "q", text: "later", attachments: [] }],
  };
  const failed = [user("a"), failure("e")];
  expect(resendPlan(chat(failed, { ...waiting, id: "mono" }))).toBeNull();
  expect(resendPlan(chat(failed, waiting))).not.toBeNull();
});

it("takes out the failed message and its error, and nothing before them", () => {
  const blocks = [failure("old"), user("a"), reply("r"), user("b"), failure("e")];
  expect(withoutFailedTurn(blocks, "b").map((block) => block.id)).toEqual(["old", "a", "r"]);
  expect(withoutFailedTurn(blocks, "gone")).toBe(blocks);
});

it("alerts until the chat is on screen, the message is sent again or it is dismissed", () => {
  const session = chat([user("a", { notSent })]);
  const tabs = [
    { id: "tab", layout: { type: "leaf", id: "chat" }, focusedId: "chat" },
  ] as unknown as WorkspaceTab[];
  expect(unsentNotices([session], "other", tabs)).toMatchObject([
    { blockId: "a", text: "message a", reason: notSent.reason, canResend: true },
  ]);
  expect(unsentNotices([session], "tab", tabs)).toEqual([]);
  expect(unsentNotices([{ ...session, busy: true }], "other", tabs)).toEqual([]);
  const next = { ...session, blocks: [...session.blocks, user("b")] };
  expect(unsentNotices([next], "other", tabs)).toEqual([]);

  const dismissed = dismissUnsent(session, "a");
  expect(unsentNotices([dismissed], "other", tabs)).toEqual([]);
  expect(resendPlan(dismissed)).not.toBeNull();
});
