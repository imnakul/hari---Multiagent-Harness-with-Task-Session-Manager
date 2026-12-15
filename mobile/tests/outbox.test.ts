import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  enqueueMessage,
  flushOutbox,
  removeQueuedMessage,
  resetOutboxForTests,
  retryQueuedMessage,
} from "@/features/sessions/outbox";

const saved = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-sqlite/kv-store", () => ({
  default: {
    getItemSync: (key: string) => saved.get(key) ?? null,
    setItem: async (key: string, value: string) => void saved.set(key, value),
    removeItem: async (key: string) => void saved.delete(key),
  },
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const stored = () =>
  JSON.parse(saved.get("hari.outbox.v1") ?? "[]") as { text: string; error?: string }[];

describe("offline outbox (L-505)", () => {
  beforeEach(() => {
    saved.clear();
    resetOutboxForTests();
  });

  it("sends a computer's messages in the order written, and only that computer's", async () => {
    enqueueMessage("pc", "chat-a", "first", []);
    enqueueMessage("other-pc", "chat-b", "elsewhere", []);
    enqueueMessage("pc", "chat-b", "second", []);
    const send = vi.fn(async () => {});
    await flushOutbox("pc", send, () => true);
    expect(send.mock.calls.map((call) => call.slice(0, 2))).toEqual([
      ["chat-a", "first"],
      ["chat-b", "second"],
    ]);
    await settle();
    expect(stored().map((item) => item.text)).toEqual(["elsewhere"]);
  });

  it("keeps a failed message in place, with why, and holds the later ones until Retry", async () => {
    enqueueMessage("pc", "chat", "one", []);
    enqueueMessage("pc", "chat", "two", []);
    const send = vi
      .fn<(conversationId: string, text: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("Desktop window did not answer"));
    await flushOutbox("pc", send, () => true);
    expect(send).toHaveBeenCalledTimes(1);
    await flushOutbox("pc", send, () => true);
    expect(send).toHaveBeenCalledTimes(1);
    await settle();
    expect(stored()[0]).toMatchObject({ text: "one", error: "Desktop window did not answer" });

    const [failed] = JSON.parse(saved.get("hari.outbox.v1")!) as { id: string }[];
    retryQueuedMessage(failed!.id);
    send.mockResolvedValue(undefined);
    await flushOutbox("pc", send, () => true);
    expect(send.mock.calls.slice(1).map((call) => call[1])).toEqual(["one", "two"]);
  });

  it("waits for the next reconnect, without a failure, when the computer goes away mid-send", async () => {
    enqueueMessage("pc", "chat", "later", []);
    await flushOutbox("pc", async () => Promise.reject(new Error("Connect your desktop first")), () => false);
    await settle();
    expect(stored()).toEqual([expect.objectContaining({ text: "later" })]);
    expect(stored()[0]!.error).toBeUndefined();
  });

  it("survives a restart, and removing one forgets it", async () => {
    enqueueMessage("pc", "chat", "kept", [
      { id: "a", name: "a.png", mimeType: "image/png", size: 3, uri: "file:///a.png", data: "AAA", preparing: false },
    ]);
    await settle();
    resetOutboxForTests();
    const send = vi.fn(async () => {});
    const [item] = JSON.parse(saved.get("hari.outbox.v1")!) as { id: string; attachments: object[] }[];
    expect(item!.attachments[0]).not.toHaveProperty("preparing");
    removeQueuedMessage(item!.id);
    await flushOutbox("pc", send, () => true);
    expect(send).not.toHaveBeenCalled();
    await settle();
    expect(saved.has("hari.outbox.v1")).toBe(false);
  });
});
