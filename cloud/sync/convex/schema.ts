import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/*
 * Hari's online sync (L-565, L-578): one person's online copy, shared by every
 * feature that plugs in. The devices lock each record and file before it
 * leaves them, so this project only sees sizes, times and feature names.
 */
export default defineSchema({
  /** One row at most: who may read and write, and the change counter. */
  copies: defineTable({ tokenHash: v.string(), rev: v.number() }),
  records: defineTable({
    /** The feature it belongs to. Learn's have none: they came before this. */
    space: v.optional(v.string()),
    /** Made from the record's kind and id with a key only the devices have. */
    key: v.string(),
    data: v.string(),
    updatedAt: v.number(),
    /** From the one counter in `copies`; each feature reads its own rows past it. */
    rev: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_space_rev", ["space", "rev"]),
  /** Locked pictures and other files, in Convex's file storage. */
  files: defineTable({ key: v.string(), storageId: v.id("_storage"), bytes: v.number() }).index("by_key", ["key"]),
});
