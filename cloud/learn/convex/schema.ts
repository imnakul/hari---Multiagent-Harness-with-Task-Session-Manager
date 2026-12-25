import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/*
 * Hari's Learn sync (L-565): one person's online copy. The devices lock each
 * record before it leaves them, so this project only sees sizes and times.
 */
export default defineSchema({
  /** One row at most: who may read and write, and the change counter. */
  copies: defineTable({ tokenHash: v.string(), rev: v.number() }),
  records: defineTable({
    /** Made from the record's kind and id with a key only the devices have. */
    key: v.string(),
    data: v.string(),
    updatedAt: v.number(),
    rev: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_rev", ["rev"]),
});
