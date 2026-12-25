import { v } from "convex/values";

import { internalMutation, type MutationCtx } from "./_generated/server";

/** Convex reads at most 16 MiB per call; one page stays far below it. */
const PAGE_CHARS = 3_000_000;
const PAGE_ROWS = 500;

const record = v.object({ key: v.string(), data: v.string(), updatedAt: v.number() });

type Refused = { status: number; error: string };

async function copyFor(ctx: MutationCtx, tokenHash: string) {
  const copy = await ctx.db.query("copies").first();
  if (!copy) return { status: 404, error: "missing" } satisfies Refused;
  if (copy.tokenHash !== tokenHash) return { status: 403, error: "code" } satisfies Refused;
  return copy;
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
 * Takes a device's changes and gives back the ones it lacks. The newer record
 * wins, and on a tie the one already here does, so a repeated request is safe.
 */
export const sync = internalMutation({
  args: { tokenHash: v.string(), copy: v.string(), since: v.number(), records: v.array(record) },
  handler: async (ctx, { tokenHash, copy: copyId, since, records }) => {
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
      else await ctx.db.insert("records", { key, data, updatedAt, rev });
      taken.add(key);
    }
    if (rev !== copy.rev) await ctx.db.patch(copy._id, { rev });

    const changes: { key: string; data: string; updatedAt: number }[] = [];
    let last = since;
    let rows = 0;
    let chars = 0;
    let more = false;
    for await (const row of ctx.db.query("records").withIndex("by_rev", (q) => q.gt("rev", since))) {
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
    await ctx.db.delete(copy._id);
    return { done: true };
  },
});
