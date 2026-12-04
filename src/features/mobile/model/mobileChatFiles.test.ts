import { beforeEach, expect, it, vi } from "vitest";

const scratchChatFileCount = vi.fn();
const getSession = vi.fn();
vi.mock("../../../platform/tauri/fs", async (original) => ({
  ...(await original<typeof import("../../../platform/tauri/fs")>()),
  scratchChatFileCount: (cwd: string) => scratchChatFileCount(cwd),
}));
vi.mock("../../sessions/data/sessionStore", async (original) => ({
  ...(await original<typeof import("../../sessions/data/sessionStore")>()),
  getSession: (id: string) => getSession(id),
}));

const { mobileChatFiles, MOBILE_CHATS_PROJECT_ID, mobileProjectId } = await import("./mobileWorkspace");

beforeEach(() => {
  scratchChatFileCount.mockReset();
  getSession.mockReset();
});

it("counts a no-project chat's files, open or saved (L-469)", async () => {
  scratchChatFileCount.mockResolvedValue(4);
  const open = { id: "a", cwd: String.raw`C:\Users\me\.monocode\scratch\a` };
  await expect(mobileChatFiles("a", [open] as never)).resolves.toEqual({ count: 4 });
  expect(scratchChatFileCount).toHaveBeenCalledWith(open.cwd);

  getSession.mockResolvedValue({ id: "b", cwd: "/home/me/.monocode/scratch/b" });
  await expect(mobileChatFiles("b", [])).resolves.toEqual({ count: 4 });
});

it("counts nothing for a project's session or one that's gone", async () => {
  getSession.mockResolvedValueOnce({ id: "p", cwd: String.raw`E:\repo` });
  await expect(mobileChatFiles("p", [])).resolves.toEqual({ count: 0 });
  getSession.mockRejectedValueOnce(new Error("missing"));
  await expect(mobileChatFiles("x", [])).resolves.toEqual({ count: 0 });
  expect(scratchChatFileCount).not.toHaveBeenCalled();
});

it("keeps the Chats id clear of every project's id", () => {
  expect(mobileProjectId(":chats")).not.toBe(MOBILE_CHATS_PROJECT_ID);
});
