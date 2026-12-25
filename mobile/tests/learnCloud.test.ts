// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { cloudKeys, readCode, type LockedRecord } from "@/features/learn/cloudCrypto";
import {
  cleanUrl,
  connectLearnCloud,
  disconnectLearnCloud,
  getLearnCloud,
  loadLearnCloud,
  readCloudLink,
  resetLearnCloud,
  syncLearnCloud,
} from "@/features/learn/learnCloud";
import { closeLearnDb, type SyncRecord } from "@/features/learn/learnDb";
import { getLearnState, removeLearn, resetLearnStore, saveLearn } from "@/features/learn/learnStore";
import { STARTER_QUESTIONS } from "@/features/learn/shared/bank";
import type { LearnAttempt } from "@/features/learn/shared/types";

// Fork (Hari, L-565): the phone's side of Learn's online copy. The database is a
// real SQLite one in memory; Convex is a stand-in that follows cloud/learn.
const phone = vi.hoisted(() => ({
  kv: new Map<string, string>(),
  secure: new Map<string, string>(),
  db: null as unknown,
}));

vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: (key: string) => Promise.resolve(phone.secure.get(key) ?? null),
  setItemAsync: (key: string, value: string) => Promise.resolve(void phone.secure.set(key, value)),
  deleteItemAsync: (key: string) => Promise.resolve(void phone.secure.delete(key)),
}));
vi.mock("expo-sqlite/kv-store", () => ({
  default: {
    getItemSync: (key: string) => phone.kv.get(key) ?? null,
    setItemSync: (key: string, value: string) => void phone.kv.set(key, value),
    removeItemSync: (key: string) => phone.kv.delete(key),
  },
}));
vi.mock("expo-sqlite", () => ({
  openDatabaseSync: () => {
    const db = phone.db as DatabaseSync;
    return {
      execSync: (sql: string) => db.exec(sql),
      runSync: (sql: string, values: SQLInputValue[]) => db.prepare(sql).run(...values),
      getFirstSync: (sql: string, values: SQLInputValue[]) => db.prepare(sql).get(...values) ?? null,
      getAllSync: (sql: string, values: SQLInputValue[]) => db.prepare(sql).all(...values),
      withTransactionSync: (run: () => void) => {
        db.exec("BEGIN");
        try {
          run();
          db.exec("COMMIT");
        } catch (reason) {
          db.exec("ROLLBACK");
          throw reason;
        }
      },
    };
  },
}));

const shared = JSON.parse(
  readFileSync(new URL("../../src-tauri/testdata/learn_cloud.json", import.meta.url), "utf8"),
) as { code: string; token: string; records: { record: SyncRecord; locked: LockedRecord }[] };
const URL_SITE = "https://happy-otter-123.convex.site";
const keys = cloudKeys(readCode(shared.code)!);

class Cloud {
  rows = new Map<string, LockedRecord & { rev: number }>();
  rev = 0;
  copy: string | null = "copy-1";
  offline = false;
  page = 100;
  calls: { path: string; body: Record<string, unknown> }[] = [];
  /** Runs while a request is away. */
  during: (() => void | Promise<void>) | null = null;

  put(record: LockedRecord) {
    this.rev += 1;
    this.rows.set(record.key, { ...record, rev: this.rev });
  }

  fetch = async (address: string, init: { headers: Record<string, string>; body: string }) => {
    const during = this.during;
    this.during = null;
    await during?.();
    if (this.offline) throw new TypeError("Network request failed");
    const answer = (status: number, body: object) => ({ status, text: () => Promise.resolve(JSON.stringify(body)) });
    const path = address.slice(`${URL_SITE}/learn/`.length);
    const body = JSON.parse(init.body) as Record<string, unknown>;
    this.calls.push({ path, body });
    if (!this.copy) return answer(404, { error: "missing" });
    if (init.headers.authorization !== `Bearer ${shared.token}`) return answer(403, { error: "code" });
    if (path === "open") return answer(200, { copy: this.copy });
    for (const record of body.records as LockedRecord[]) {
      const before = this.rows.get(record.key);
      if (!before || before.updatedAt < record.updatedAt) this.put(record);
    }
    const found = [...this.rows.values()]
      .filter(({ rev }) => rev > (body.since as number))
      .sort((a, b) => a.rev - b.rev);
    const slice = found.slice(0, this.page);
    const more = found.length > slice.length;
    return answer(200, {
      records: slice.map(({ rev: _rev, ...record }) => record),
      rev: more ? slice.at(-1)!.rev : this.rev,
      more,
    });
  };

  held(id: string): SyncRecord | undefined {
    return [...this.rows.values()].flatMap((row) => keys.unlock(row) ?? []).find((record) => record.id === id);
  }
}

const question = STARTER_QUESTIONS[0]!;
const attempt = (id: string, change: Partial<LearnAttempt> = {}): LearnAttempt => ({
  id,
  questionId: question.id,
  track: question.track,
  topic: question.topic,
  prompt: question.prompt,
  answer: `Answer ${id}`,
  createdAt: 1_000,
  ...change,
});
const locked = (value: LearnAttempt, updatedAt: number, deleted = false): LockedRecord =>
  keys.lock({ kind: "attempt", id: value.id, json: deleted ? "{}" : JSON.stringify(value), updatedAt, deleted });
const attempts = () => getLearnState().tables.attempt;
const connect = () => connectLearnCloud(URL_SITE, shared.code);

let cloud: Cloud;

beforeEach(() => {
  phone.db = new DatabaseSync(":memory:");
  phone.kv.clear();
  phone.secure.clear();
  closeLearnDb();
  resetLearnStore();
  resetLearnCloud();
  cloud = new Cloud();
  vi.stubGlobal("fetch", cloud.fetch);
});

describe("locking records", () => {
  it("matches the computer's format in both directions", () => {
    expect(keys.token).toBe(shared.token);
    expect(shared.records.length).toBeGreaterThan(0);
    for (const { record, locked: data } of shared.records) {
      expect(keys.lock(record)).toEqual(data);
      expect(keys.unlock(data)).toEqual(record);
    }
  });

  it("refuses a changed record and one from another code", () => {
    const { locked: data } = shared.records[0]!;
    expect(keys.unlock({ ...data, updatedAt: data.updatedAt + 1 })).toBeNull();
    expect(keys.unlock({ ...data, key: shared.records[1]!.locked.key })).toBeNull();
    expect(cloudKeys(new Uint8Array(20)).unlock(data)).toBeNull();
  });

  it("reads a code as people type it", () => {
    expect(readCode(` ${shared.code.toLowerCase().replaceAll("-", " ").replaceAll("0", "o").replaceAll("1", "l")}`)).toEqual(
      readCode(shared.code),
    );
    expect(readCode(shared.code.slice(1))).toBeNull();
    expect(readCode(shared.code.replace("W", "U"))).toBeNull();
  });
});

describe("linking", () => {
  it("reads only the computer's Learn sync code", () => {
    expect(readCloudLink(`harilearn1 ${URL_SITE} ${shared.code}`)).toEqual({ url: URL_SITE, code: shared.code });
    expect(readCloudLink(`harilearn2 ${URL_SITE} ${shared.code}`)).toBeNull();
    expect(readCloudLink("https://example.com")).toBeNull();
  });

  it("takes either Convex address and nothing else", () => {
    expect(cleanUrl(" https://happy-otter-123.convex.cloud/ ")).toBe(URL_SITE);
    expect(cleanUrl("happy-otter-123.convex.site")).toBe(URL_SITE);
    expect(cleanUrl("https://a.eu-west-1.convex.cloud")).toBe("https://a.eu-west-1.convex.site");
    expect(cleanUrl("http://happy-otter-123.convex.site")).toBeNull();
    expect(cleanUrl("https://happy-otter-123.convex.site.example.com")).toBeNull();
    expect(cleanUrl("https://example.com/x.convex.site")).toBeNull();
  });

  it("stays linked across a restart, with the code only in secure storage", async () => {
    await connect();
    expect(getLearnCloud()).toMatchObject({ on: true, url: URL_SITE, syncing: false, error: "" });
    expect([...phone.kv.values()].join()).not.toContain(shared.code);
    resetLearnCloud();
    await loadLearnCloud();
    expect(getLearnCloud().on).toBe(true);
    expect(getLearnCloud().syncedAt).toBeGreaterThan(0);
  });

  it("links to nothing with a wrong code", async () => {
    await expect(connectLearnCloud(URL_SITE, shared.code.replace("0W50", "1W50"))).rejects.toThrow("different recovery code");
    await expect(connectLearnCloud(URL_SITE, "short")).rejects.toThrow("isn’t complete");
    expect(getLearnCloud().on).toBe(false);
    expect(phone.secure.size).toBe(0);
  });
});

describe("syncing online", () => {
  it("trades both sides' records, sends them locked, then has nothing left", async () => {
    saveLearn({ kind: "attempt", value: attempt("mine") });
    cloud.put(locked(attempt("theirs"), 5));
    await connect();
    expect([...attempts().keys()].sort()).toEqual(["mine", "theirs"]);
    expect(JSON.stringify(cloud.calls)).not.toContain("Answer mine");
    expect(cloud.held("mine")?.json).toContain("Answer mine");
    await syncLearnCloud();
    expect(cloud.calls.at(-1)?.body).toEqual({ copy: "copy-1", since: cloud.rev, records: [] });
  });

  it("keeps the newer copy and carries deletions both ways", async () => {
    saveLearn(
      { kind: "attempt", value: attempt("a1") },
      { kind: "attempt", value: attempt("a2") },
      { kind: "attempt", value: attempt("a3") },
    );
    cloud.put(locked(attempt("a3", { answer: "Older" }), 5));
    await connect();
    expect(attempts().get("a3")?.answer).toBe("Answer a3");
    removeLearn("attempt", "a1");
    cloud.put(locked(attempt("a2"), Date.now() + 10, true));
    await syncLearnCloud();
    expect(cloud.held("a1")?.deleted).toBe(true);
    expect(cloud.held("a3")?.json).toContain("Answer a3");
    expect([...attempts().keys()]).toEqual(["a3"]);
  });

  it("reads every page and skips a record it can't open", async () => {
    cloud.page = 2;
    for (const id of ["b1", "b2", "b3", "b4", "b5"]) cloud.put(locked(attempt(id), 5));
    cloud.put({ key: "0".repeat(64), data: "AAAA", updatedAt: 5 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await connect();
    expect(attempts().size).toBe(5);
    expect(getLearnCloud().error).toBe("");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("includes what was saved while a sync was running", async () => {
    await connect();
    let second: Promise<void> | undefined;
    cloud.during = () => {
      saveLearn({ kind: "attempt", value: attempt("late") });
      second = syncLearnCloud();
    };
    await syncLearnCloud();
    await second;
    expect(cloud.held("late")).toBeDefined();
  });

  it("keeps working offline and catches up later", async () => {
    await connect();
    cloud.offline = true;
    saveLearn({ kind: "attempt", value: attempt("a1") });
    await expect(syncLearnCloud()).rejects.toMatchObject({ kind: "later" });
    expect(getLearnCloud()).toMatchObject({ on: true, syncing: false });
    expect(getLearnCloud().error).toContain("reach Convex");
    cloud.offline = false;
    await syncLearnCloud();
    expect(getLearnCloud().error).toBe("");
    expect(cloud.held("a1")).toBeDefined();
  });

  it("turns off, keeping everything, once the online copy is deleted", async () => {
    saveLearn({ kind: "attempt", value: attempt("a1") });
    await connect();
    cloud.copy = null;
    await syncLearnCloud();
    expect(getLearnCloud()).toMatchObject({ on: false, syncing: false });
    expect(getLearnCloud().error).toContain("still on this phone");
    expect(phone.secure.size).toBe(0);
    expect(attempts().size).toBe(1);
  });

  it("takes nothing in after being turned off mid-sync", async () => {
    await connect();
    cloud.put(locked(attempt("late"), 5));
    cloud.during = () => disconnectLearnCloud();
    await syncLearnCloud();
    expect(getLearnCloud()).toMatchObject({ on: false, syncing: false });
    expect(attempts().size).toBe(0);
  });
});
