import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ writes: [] as Record<string, unknown>[] }));

vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => undefined) }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args: { item?: Record<string, unknown> }) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    if (command === "resources_init") return { root: "/lib", items: "/lib/items" };
    if (command === "resources_list") return [];
    if (command === "resources_write") {
      disk.writes.push(args.item!);
      return `/lib/items/${String(args.item!.id)}`;
    }
    return undefined;
  }),
}));

import { draftResource, findResource, removeResourceFile, saveResource, updateResource } from "./resourceStore";

const picture = { file: "page-1.png", bytes: 1, localOnly: false };
const content = { status: "done", at: 1, text: "The page", files: [picture.file] } as const;

describe("a page kept while the item is being edited (L-580)", () => {
  beforeEach(() => void (disk.writes.length = 0));

  it("survives a save from an editor that holds the older copy", async () => {
    const old = await saveResource(draftResource({ type: "website", title: "Old" }));
    // Both start before either is written.
    await Promise.all([
      updateResource(old.id, (current) => ({ ...current, media: [picture], content }), { setContent: true, keepPlace: true }),
      saveResource({ ...old, title: "New" }),
    ]);
    expect(findResource(old.id)).toMatchObject({ title: "New", content, media: [picture] });
    expect(disk.writes).toHaveLength(3);
  });

  it("doesn't bring back a picture the owner took off", async () => {
    const item = await saveResource(draftResource({ type: "website", media: [picture], content }));
    await removeResourceFile(item.id, picture.file);
    await saveResource({ ...item, media: [] });
    expect(findResource(item.id)?.media).toEqual([]);
  });

  it("is null for an item deleted meanwhile", async () => {
    expect(await updateResource("item-gone", (current) => current)).toBeNull();
  });
});
