import { beforeEach, expect, it, vi } from "vitest";
import { getSakhaTranscriptPage } from "../../sessions/data/sessionStore";
import { newSession, type Block } from "../../sessions/model/session";
import { readSakhaConversation } from "./sakhaConversation";

vi.mock("../../sessions/data/sessionStore", () => ({
  getSakhaTranscriptPage: vi.fn(),
}));
beforeEach(() => vi.clearAllMocks());
const turns = (start: number, count: number): Block[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `u${start + i}`,
    role: "user",
    text: `Question ${start + i}`,
  }));
const session = () => ({
  ...newSession("codex", "/tmp"),
  blocks: turns(20, 10),
  sakhaTranscript: { before: 20, firstBlockId: "u20" },
});

it("reads the recent live exchanges without loading older history", async () => {
  const result = await readSakhaConversation(session(), {});
  expect(result.turns.map((turn) => turn.turnId)).toEqual([
    "u27",
    "u28",
    "u29",
  ]);
  expect(result.nextBefore).toBe("u27");
  expect(getSakhaTranscriptPage).not.toHaveBeenCalled();
});

it("reads archived cursors directly and retains a cursor beyond the loaded page", async () => {
  vi.mocked(getSakhaTranscriptPage).mockResolvedValue({
    blocks: turns(10, 3),
    before: 10,
    hasNewer: true,
  });
  const result = await readSakhaConversation(session(), { before: "u13" });
  expect(getSakhaTranscriptPage).toHaveBeenCalledWith(expect.any(String), {
    beforeBlockId: "u13",
  });
  expect(result.turns.map((turn) => turn.turnId)).toEqual([
    "u10",
    "u11",
    "u12",
  ]);
  expect(result.nextBefore).toBe("u10");
});

it("fills a page that crosses the edge of the writable window without mutating it", async () => {
  const current = session();
  vi.mocked(getSakhaTranscriptPage).mockResolvedValue({
    blocks: turns(10, 10),
    before: 10,
    hasNewer: true,
  });
  const result = await readSakhaConversation(current, { before: "u21" });
  expect(result.turns.map((turn) => turn.turnId)).toEqual([
    "u18",
    "u19",
    "u20",
  ]);
  expect(current.blocks).toHaveLength(10);
});

it("pages past habit-only windows and validates limits before fetching", async () => {
  const current = {
    ...session(),
    blocks: [
      { id: "habit", role: "assistant" as const, text: "Scheduled update" },
    ],
  };
  vi.mocked(getSakhaTranscriptPage).mockResolvedValue({
    blocks: turns(0, 3),
    before: null,
    hasNewer: true,
  });
  expect((await readSakhaConversation(current, {})).turns).toHaveLength(3);
  expect(getSakhaTranscriptPage).toHaveBeenCalledOnce();
  vi.clearAllMocks();
  await expect(
    readSakhaConversation(current, { before: "old", limit: 99 }),
  ).rejects.toThrow("limit");
  expect(getSakhaTranscriptPage).not.toHaveBeenCalled();
});
