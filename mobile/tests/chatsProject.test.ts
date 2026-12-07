import { expect, it, vi } from "vitest";
import { selectedWorkspace } from "@/features/connection/selection";
import { deleteWarning } from "@/features/sessions/deleteWarning";
import { CHATS_PROJECT_ID } from "@/features/workspace/chats";

const catalog = {
  projects: [
    { id: "b", name: "B" },
    { id: CHATS_PROJECT_ID, name: "Chats", chats: true },
    { id: "a", name: "A" },
  ],
  sakhas: [],
  sessions: [
    { id: "1", projectId: "a" },
    { id: "2", projectId: CHATS_PROJECT_ID },
    { id: "3", projectId: "b" },
  ],
};

it("always shows Chats first, even with nothing picked (L-469)", () => {
  expect(
    selectedWorkspace(catalog, null).projects.map((project) => project.id),
  ).toEqual([CHATS_PROJECT_ID]);
  const picked = selectedWorkspace(catalog, {
    projectIds: ["a", CHATS_PROJECT_ID],
    sakhaIds: [],
  });
  expect(picked.projects.map((project) => project.id)).toEqual([
    CHATS_PROJECT_ID,
    "a",
  ]);
  expect(picked.sessions.map((session) => session.id)).toEqual(["1", "2"]);
});

it("warns about a chat's files before it is deleted (L-469)", async () => {
  const command = vi.fn(async () => ({ count: 4 }));
  await expect(
    deleteWarning(command as never, { id: "2", projectId: CHATS_PROJECT_ID }),
  ).resolves.toBe(
    "Its folder on your computer has 4 files, which are deleted too. This can’t be undone.",
  );
  expect(command).toHaveBeenCalledWith("session.chatFiles", {
    conversationId: "2",
  });
  await expect(
    deleteWarning(vi.fn(async () => ({ count: 1 })) as never, {
      id: "2",
      projectId: CHATS_PROJECT_ID,
    }),
  ).resolves.toContain("has 1 file, which is deleted too");
  await expect(
    deleteWarning(vi.fn(async () => ({ count: 10_000 })) as never, {
      id: "2",
      projectId: CHATS_PROJECT_ID,
    }),
  ).resolves.toContain("10,000 or more files");
});

it("keeps the plain warning for projects, empty folders and older desktops", async () => {
  const plain = "This can’t be undone.";
  const command = vi.fn(async () => ({ count: 4 }));
  await expect(
    deleteWarning(command as never, { id: "1", projectId: "a" }),
  ).resolves.toBe(plain);
  expect(command).not.toHaveBeenCalled();
  await expect(
    deleteWarning(vi.fn(async () => ({ count: 0 })) as never, {
      id: "2",
      projectId: CHATS_PROJECT_ID,
    }),
  ).resolves.toBe(plain);
  await expect(
    deleteWarning(
      vi.fn(async () => Promise.reject(new Error("unknown method"))) as never,
      {
        id: "2",
        projectId: CHATS_PROJECT_ID,
      },
    ),
  ).resolves.toBe(plain);
});
