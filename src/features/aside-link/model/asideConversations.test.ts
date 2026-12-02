import { describe, expect, it } from "vitest";
import {
  asideChatFor,
  conversationKey,
  findAsideChat,
  findConversation,
  rememberAsideChat,
  rememberConversation,
  type KeyValueStore,
} from "./asideConversations";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

describe("Aside conversations", () => {
  it("finds the session from the texts before the newest one", async () => {
    const store = memoryStore();
    const first = await conversationKey("claude", ["hello"]);
    rememberConversation(store, first, "session-1");
    expect(findConversation(store, await conversationKey("claude", ["hello"]))).toBe("session-1");
    expect(findConversation(store, await conversationKey("command-code", ["hello"]))).toBeUndefined();
    expect(findConversation(store, await conversationKey("claude", ["hello!"]))).toBeUndefined();
  });

  it("keeps the newest 500 and survives damaged storage", async () => {
    const store = memoryStore();
    for (let index = 0; index < 501; index += 1)
      rememberConversation(store, `k${index}`, `s${index}`);
    expect(findConversation(store, "k0")).toBeUndefined();
    expect(findConversation(store, "k500")).toBe("s500");
    store.data.set("monocode.asideLink.conversations", "{not json");
    expect(findConversation(store, "k500")).toBeUndefined();
  });
});

describe("Aside chats (L-449)", () => {
  it("finds a session by chat and model, and the chat by session", () => {
    const store = memoryStore();
    rememberAsideChat(store, { chat: "c1", model: "claude/opus", sessionId: "s1", seen: 1 });
    rememberAsideChat(store, { chat: "c1", model: "codex/gpt", sessionId: "s2", seen: 1 });
    rememberAsideChat(store, { chat: "c1", model: "claude/opus", sessionId: "s1", seen: 3 });
    expect(findAsideChat(store, "c1", "claude/opus")).toMatchObject({ sessionId: "s1", seen: 3 });
    expect(findAsideChat(store, "c1", "codex/gpt")?.sessionId).toBe("s2");
    expect(asideChatFor(store, "s2")?.model).toBe("codex/gpt");
    expect(asideChatFor(store, "s3")).toBeUndefined();
    store.setItem("monocode.asideLink.chats", "not json");
    expect(findAsideChat(store, "c1", "claude/opus")).toBeUndefined();
  });
});
