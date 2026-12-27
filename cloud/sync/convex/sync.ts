import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";

/** Convex reads at most 16 MiB per call; one page stays far below it. */
const PAGE_CHARS = 3_000_000;
const PAGE_ROWS = 500;
/** Files deleted in one call. */
const PAGE_FILES = 100;

const record = v.object({ key: v.string(), data: v.string(), updatedAt: v.number() });

type Refused = { status: number; error: string };

async function copyFor(ctx: QueryCtx, tokenHash: string) {
  const copy = await ctx.db.query("copies").first();
  if (!copy) return { status: 404, error: "missing" } satisfies Refused;
  if (copy.tokenHash !== tokenHash) return { status: 403, error: "code" } satisfies Refused;
  return copy;
}

const fileFor = (ctx: QueryCtx, key: string) =>
  ctx.db
    .query("files")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();

async function deleteFile(ctx: MutationCtx, file: Doc<"files">): Promise<void> {
  // The row goes even if the file itself is gone already.
  if (await ctx.db.system.get(file.storageId)) await ctx.storage.delete(file.storageId);
  await ctx.db.delete(file._id);
}

/** Finds the online copy, or makes it: the first device to ask owns this project. */
export const open = internalMutation({
  args: { tokenHash: v.string(), create: v.boolean() },
  handler: async (ctx, { tokenHash, create }) => {
    const found = await copyFor(ctx, tokenHash);
    if ("_id" in found) return { copy: found._id };
    if (found.status !== 404 || !create) return found;
    return { copy: await ctx.db.insert("copies", { tokenHash, rev: 0 }) };
  },
});

/**
 * Takes a device's changes to one feature and gives back the ones it lacks. The
 * newer record wins, and on a tie the one already here does, so a repeated
 * request is safe.
 */
export const trade = internalMutation({
  args: {
    tokenHash: v.string(),
    copy: v.string(),
    space: v.optional(v.string()),
    since: v.number(),
    records: v.array(record),
  },
  handler: async (ctx, { tokenHash, copy: copyId, space, since, records }) => {
    const copy = await copyFor(ctx, tokenHash);
    if (!("_id" in copy)) return copy;
    // Deleted and made again since: this device's place in it means nothing now.
    if (copy._id !== copyId) return { status: 404, error: "missing" };

    let rev = copy.rev;
    const taken = new Set<string>();
    const kept = new Map<string, { key: string; data: string; updatedAt: number }>();
    for (const { key, data, updatedAt } of records) {
      const held = await ctx.db
        .query("records")
        .withIndex("by_key", (q) => q.eq("key", key))
        .unique();
      if (held && held.updatedAt >= updatedAt) {
        if (held.data !== data) kept.set(key, { key, data: held.data, updatedAt: held.updatedAt });
        continue;
      }
      rev += 1;
      if (held) await ctx.db.patch(held._id, { data, updatedAt, rev });
      else await ctx.db.insert("records", { space, key, data, updatedAt, rev });
      taken.add(key);
    }
    if (rev !== copy.rev) await ctx.db.patch(copy._id, { rev });

    const changes: { key: string; data: string; updatedAt: number }[] = [];
    let last = since;
    let rows = 0;
    let chars = 0;
    let more = false;
    const newer = ctx.db
      .query("records")
      .withIndex("by_space_rev", (q) => q.eq("space", space).gt("rev", since));
    for await (const row of newer) {
      rows += 1;
      chars += row.data.length;
      if (rows > 1 && (rows > PAGE_ROWS || chars > PAGE_CHARS)) {
        more = true;
        break;
      }
      last = row.rev;
      kept.delete(row.key);
      if (!taken.has(row.key)) changes.push({ key: row.key, data: row.data, updatedAt: row.updatedAt });
    }
    return { records: [...changes, ...kept.values()], rev: more ? last : rev, more };
  },
});

/** Whether this device may use the online copy. */
export const allowed = internalQuery({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const copy = await copyFor(ctx, tokenHash);
    return "_id" in copy ? { ok: true } : copy;
  },
});

export const findFile = internalQuery({
  args: { tokenHash: v.string(), key: v.string() },
  handler: async (ctx, { tokenHash, key }) => {
    const copy = await copyFor(ctx, tokenHash);
    if (!("_id" in copy)) return copy;
    const file = await fileFor(ctx, key);
    return file ? { storageId: file.storageId } : ({ status: 404, error: "file" } satisfies Refused);
  },
});

/** Keeps a stored file under its key. The same key again keeps the first one. */
export const addFile = internalMutation({
  args: { tokenHash: v.string(), key: v.string(), storageId: v.id("_storage"), bytes: v.number() },
  handler: async (ctx, { tokenHash, key, storageId, bytes }) => {
    const copy = await copyFor(ctx, tokenHash);
    const refused = "_id" in copy ? null : copy;
    if (refused || (await fileFor(ctx, key))) await ctx.storage.delete(storageId);
    else await ctx.db.insert("files", { key, storageId, bytes });
    return refused ?? { ok: true };
  },
});

export const dropFiles = internalMutation({
  args: { tokenHash: v.string(), keys: v.array(v.string()) },
  handler: async (ctx, { tokenHash, keys }) => {
    const copy = await copyFor(ctx, tokenHash);
    if (!("_id" in copy)) return copy;
    for (const key of keys) {
      const file = await fileFor(ctx, key);
      if (file) await deleteFile(ctx, file);
    }
    return { ok: true };
  },
});

/** Deletes part of the online copy; the last part takes the access with it. */
export const erase = internalMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const copy = await copyFor(ctx, tokenHash);
    if (!("_id" in copy)) return copy;
    let rows = 0;
    let chars = 0;
    for await (const row of ctx.db.query("records")) {
      await ctx.db.delete(row._id);
      rows += 1;
      chars += row.data.length;
      if (rows >= PAGE_ROWS || chars >= PAGE_CHARS) return { done: false };
    }
    const files = await ctx.db.query("files").take(PAGE_FILES);
    for (const file of files) await deleteFile(ctx, file);
    if (files.length === PAGE_FILES) return { done: false };
    await ctx.db.delete(copy._id);
    return { done: true };
  },
});
