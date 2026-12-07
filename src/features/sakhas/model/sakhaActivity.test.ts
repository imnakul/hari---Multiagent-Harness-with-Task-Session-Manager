import { expect, it } from "vitest";
import type { Block } from "../../sessions/model/session";
import {
  resolveSakhaActivity,
  type SakhaActivitySelection,
} from "./sakhaActivity";

const blocks: Block[] = [
  { id: "user", role: "user", text: "Inspect" },
  {
    id: "call",
    role: "tool",
    text: "Inspect file",
    tool: { status: "in_progress" },
  },
];
const selection: SakhaActivitySelection = {
  sessionId: "sakha",
  turnId: "user",
  blocks,
};

it("follows the selected live turn, including new steps and settled tool state", () => {
  const updated: Block[] = [
    blocks[0],
    { ...blocks[1], tool: { status: "completed" } },
    { id: "reply", role: "assistant", text: "Done" },
  ];
  expect(
    resolveSakhaActivity(selection, { id: "sakha", blocks: updated, busy: true }),
  ).toEqual({
    turnId: "user",
    blocks: updated,
    live: true,
  });
  expect(
    resolveSakhaActivity(selection, { id: "sakha", blocks: updated, busy: false })
      ?.live,
  ).toBe(false);
  expect(
    resolveSakhaActivity(selection, {
      id: "sakha",
      blocks: [
        ...updated,
        { id: "next", role: "user", text: "Another request" },
      ],
      busy: true,
    })?.live,
  ).toBe(false);
});

it("retains an archived turn without borrowing another turn or Sakha's activity", () => {
  expect(
    resolveSakhaActivity(selection, {
      id: "sakha",
      blocks: [{ id: "new", role: "user", text: "Latest" }],
      busy: true,
    }),
  ).toEqual({
    turnId: "user",
    blocks,
    live: false,
  });
  expect(
    resolveSakhaActivity(selection, { id: "another-sakha", blocks }),
  ).toBeNull();
  expect(resolveSakhaActivity(selection, undefined)).toBeNull();
  expect(resolveSakhaActivity(null, { id: "sakha", blocks })).toBeNull();
});

it("keeps completion activity separate from the previous reply before any output arrives", () => {
  const notification: Block = {
    id: "notification",
    role: "user",
    text: "Hidden completion prompt",
    internal: true,
    startedAt: 2_000,
    sakhaSessionCompletion: {
      sessionId: "worker",
      title: "Review",
      status: "completed",
    },
  };
  const session = { id: "sakha", blocks: [...blocks, notification], busy: true };
  expect(resolveSakhaActivity(selection, session)?.live).toBe(false);
  const completionSelection = {
    sessionId: "sakha",
    turnId: notification.id,
    blocks: [notification],
  };
  const step: Block = {
    id: "check-report",
    role: "tool",
    text: "Read the review session",
    tool: { status: "in_progress" },
  };
  const updated = { ...session, blocks: [...session.blocks, step] };
  expect(resolveSakhaActivity(completionSelection, updated)).toEqual({
    turnId: notification.id,
    blocks: [notification, step],
    live: true,
  });
});
