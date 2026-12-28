import { recordDb } from "@/features/cloud/recordDb";

/*
 * Fork (Hari, L-565): Learn's records on this phone, in a database of their
 * own, so questions, cards and answers work without the computer.
 */

const db = recordDb("hari-learn.db");

export const { readRecords, writeRecords, readCursor, changesAfter, applyReply } = db;

/** Tests only. */
export const closeLearnDb = db.close;
