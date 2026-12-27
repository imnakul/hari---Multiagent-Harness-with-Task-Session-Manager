// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { cloudKeys, readCode, type LockedRecord, type SyncRecord } from "@/features/cloud/cloudCrypto";
import {
  cleanUrl,
  connectCloudSync,
  disconnectCloudSync,
  getCloudSync,
  loadCloudSync,
  readCloudFile,
  readCloudLink,
  resetCloudSync,
  spaceState,
  syncCloudSpace,
} from "@/features/cloud/cloudSync";
import { CLOUD_SPACES, type CloudSpace } from "@/features/cloud/cloudSpaces";
import { closeLearnDb } from "@/features/learn/learnDb";
import { getLearnState, removeLearn, resetLearnStore, saveLearn } from "@/features/learn/learnStore";
import { STARTER_QUESTIONS } from "@/features/learn/shared/bank";
import type { LearnAttempt } from "@/features/learn/shared/types";
import { resetResources } from "@/features/resources/resourceStore";

// Fork (Hari, L-565): the phone's side of Learn's online copy. The database is a
// real SQLite one in memory; Convex is a stand-in that follows cloud/sync.
const phone = vi.hoisted(() => ({
  kv: new Map<string, string>(),
  secure: new Map<string, string>(),
  dbs: new Map<string, unknown>(),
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
  openDatabaseSync: (name: string) => {
    const db = (phone.dbs.get(name) ?? new DatabaseSync(":memory:")) as DatabaseSync;
    phone.dbs.set(name, db);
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
  readFileSync(new URL("../../src-tauri/testdata/cloud_sync.json", import.meta.url), "utf8"),
) as {
  code: string;
  token: string;
  records: { record: SyncRecord; locked: LockedRecord }[];
  files: { id: string; key: string; content: string; data: string }[];
};
const URL_SITE = "https://happy-otter-123.convex.site";
const keys = cloudKeys(readCode(shared.code)!);

class Cloud {
  rows = new Map<string, LockedRecord & { rev: number; space: string }>();
  files = new Map<string, Uint8Array>();
  rev = 0;
  copy: string | null = "copy-1";
  offline = false;
  /** Has the address every feature after Learn uses. */
  deployed = true;
  page = 100;
  calls: { path: string; body: Record<string, unknown> }[] = [];
  /** Runs while a request is away. */
  during: (() => void | Promise<void>) | null = null;

  put(record: LockedRecord, space = "learn") {
    this.rev += 1;
    this.rows.set(record.key, { ...record, rev: this.rev, space });
  }

  fetch = async (address: string, init: { headers: Record<string, string>; body: string }) => {
    const during = this.during;
    this.during = null;
    await during?.();
    if (this.offline) throw new TypeError("Network request failed");
    const plain = (status: number, data: string | Uint8Array) => ({
      status,
      arrayBuffer: () => Promise.resolve(new Uint8Array(typeof data === "string" ? Buffer.from(data) : data).buffer),
    });
    const answer = (status: number, body: object) => plain(status, JSON.stringify(body));
    const path = address.slice(`${URL_SITE}/`.length);
    const body = JSON.parse(init.body) as Record<string, unknown>;
    this.calls.push({ path, body });
    if (!this.copy) return answer(404, { error: "missing" });
    if (init.headers.authorization !== `Bearer ${shared.token}`) return answer(403, { error: "code" });
    if (path === "learn/open") return answer(200, { copy: this.copy });
    if (path !== "learn/sync" && !this.deployed) return plain(404, "No matching routes found");
    if (path === "file/get") {
      const file = this.files.get(body.key as string);
      return file ? plain(200, file) : answer(404, { error: "file" });
    }
    const space = (body.space as string | undefined) ?? "learn";
    for (const record of body.records as LockedRecord[]) {
      const before = this.rows.get(record.key);
      if (!before || before.updatedAt < record.updatedAt) this.put(record, space);
    }
    const found = [...this.rows.values()]
      .filter((row) => row.space === space && row.rev > (body.since as number))
      .sort((a, b) => a.rev - b.rev);
    const slice = found.slice(0, this.page);
    const more = found.length > slice.length;
    return answer(200, {
      records: slice.map(({ rev: _rev, space: _space, ...record }) => record),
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
const learn = CLOUD_SPACES[0]!;
const learnState = () => ({ on: getCloudSync().on, ...spaceState(getCloudSync(), "learn") });
const attempts = () => getLearnState().tables.attempt;
const connect = () => connectCloudSync(URL_SITE, shared.code);

let cloud: Cloud;

beforeEach(() => {
  phone.dbs.clear();
  phone.kv.clear();
  phone.secure.clear();
  closeLearnDb();
  resetLearnStore();
  resetResources();
  resetCloudSync();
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
  it("reads only the computer's online sync code", () => {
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
    expect(getCloudSync()).toMatchObject({ on: true, url: URL_SITE, error: "" });
    expect([...phone.kv.values()].join()).not.toContain(shared.code);
    resetCloudSync();
    await loadCloudSync();
    expect(getCloudSync().on).toBe(true);
    expect(learnState().syncedAt).toBeGreaterThan(0);
  });

  it("links to nothing with a wrong code", async () => {
    await expect(connectCloudSync(URL_SITE, shared.code.replace("0W50", "1W50"))).rejects.toThrow("different recovery code");
    await expect(connectCloudSync(URL_SITE, "short")).rejects.toThrow("isn’t complete");
    expect(getCloudSync().on).toBe(false);
    expect(phone.secure.size).toBe(0);
  });
});

describe("another feature", () => {
  const notes = (): CloudSpace & { shown: SyncRecord[]; at: Record<string, { pulled: number | null; pushed: number }> } => {
    const at: Record<string, { pulled: number | null; pushed: number }> = {};
    const shown: SyncRecord[] = [];
    const mine: SyncRecord = { kind: "notes/item", id: "n1", json: '{"text":"Mine"}', updatedAt: 5, deleted: false };
    return {
      id: "notes",
      label: "Notes",
      at,
      shown,
      readCursor: (cursor) => at[cursor] ?? { pulled: null, pushed: 0 },
      changesAfter: (pushed) => ({ records: pushed < 1 ? [mine] : [], last: 1 }),
      applyReply: (cursor, sent, reply) => {
        at[cursor] = { pulled: reply.rev, pushed: sent };
        return { taken: [...reply.records], pending: false };
      },
      showSynced: (records) => void shown.push(...records),
      onWrite: () => () => undefined,
    };
  };

  it("plugs in with its own records, name and time", async () => {
    await connect();
    const space = notes();
    await syncCloudSpace(space);
    expect(cloud.calls.at(-1)).toMatchObject({ path: "sync", body: { space: "notes", since: 0 } });
    expect(cloud.held("n1")?.json).toContain("Mine");
    expect(space.shown.map(({ id }) => id)).toEqual(["n1"]);
    expect(space.at["cloud:copy-1"]).toEqual({ pulled: cloud.rev, pushed: 1 });
    expect(spaceState(getCloudSync(), "notes").syncedAt).toBeGreaterThan(0);
  });

  it("says when the project needs the newer functions, and leaves Learn working", async () => {
    await connect();
    cloud.deployed = false;
    await expect(syncCloudSpace(notes())).rejects.toThrow("npm run deploy");
    expect(spaceState(getCloudSync(), "notes").error).toContain("npm run deploy");
    await syncCloudSpace(learn);
    expect(learnState()).toMatchObject({ on: true, error: "" });
  });
});

describe("files online", () => {
  const { id, key, content, data } = shared.files[0]!;
  const bytes = (text: string) => new Uint8Array(Buffer.from(text, "base64"));

  it("opens the computer's files, and only in their own place", async () => {
    expect(keys.fileKey(id)).toBe(key);
    expect(keys.unlockFile(key, bytes(data))).toEqual(bytes(content));
    expect(keys.unlockFile(keys.fileKey("resources/other/shot.png\n5"), bytes(data))).toBeNull();
    expect(await readCloudFile(id)).toBeNull();
    await connect();
    expect(await readCloudFile(id)).toBeNull();
    cloud.files.set(key, bytes(data));
    expect(await readCloudFile(id)).toEqual(bytes(content));
  });

  it("says why a file couldn't come", async () => {
    await connect();
    cloud.deployed = false;
    await expect(readCloudFile(id)).rejects.toThrow("npm run deploy");
    cloud.offline = true;
    await expect(readCloudFile(id)).rejects.toMatchObject({ kind: "later" });
  });
});

describe("a feature the computer turns on", () => {
  const space = (sent: SyncRecord[]): CloudSpace => {
    let at: { pulled: number | null; pushed: number } = { pulled: null, pushed: 0 };
    const mine: SyncRecord = { kind: "x/item", id: "x1", json: "{}", updatedAt: 5, deleted: false };
    return {
      id: "x",
      label: "X",
      readsFirst: true,
      waitsForOthers: true,
      readCursor: () => at,
      changesAfter: (pushed) => {
        if (pushed < 1) sent.push(mine);
        return { records: pushed < 1 ? [mine] : [], last: 1 };
      },
      applyReply: (_place, last, reply) => {
        at = { pulled: reply.rev, pushed: last };
        return { taken: [], pending: last < 1 };
      },
      showSynced: () => undefined,
      onWrite: () => () => undefined,
    };
  };

  it("sends nothing until something is online, then reads before it sends", async () => {
    await connect();
    cloud.calls = [];
    const sent: SyncRecord[] = [];
    const x = space(sent);
    await syncCloudSpace(x);
    expect(sent).toEqual([]);
    expect(cloud.held("x1")).toBeUndefined();
    cloud.put(keys.lock({ kind: "x/item", id: "x2", json: "{}", updatedAt: 1, deleted: false }), "x");
    await syncCloudSpace(x);
    expect(cloud.calls.map(({ body }) => (body.records as unknown[]).length)).toEqual([0, 0, 1]);
    expect(cloud.held("x1")).toBeDefined();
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
    await syncCloudSpace(learn);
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
    await syncCloudSpace(learn);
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
    expect(learnState().error).toBe("");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("includes what was saved while a sync was running", async () => {
    await connect();
    let second: Promise<void> | undefined;
    cloud.during = () => {
      saveLearn({ kind: "attempt", value: attempt("late") });
      second = syncCloudSpace(learn);
    };
    await syncCloudSpace(learn);
    await second;
    expect(cloud.held("late")).toBeDefined();
  });

  it("keeps working offline and catches up later", async () => {
    await connect();
    cloud.offline = true;
    saveLearn({ kind: "attempt", value: attempt("a1") });
    await expect(syncCloudSpace(learn)).rejects.toMatchObject({ kind: "later" });
    expect(learnState()).toMatchObject({ on: true, syncing: false });
    expect(learnState().error).toContain("reach Convex");
    cloud.offline = false;
    await syncCloudSpace(learn);
    expect(learnState().error).toBe("");
    expect(cloud.held("a1")).toBeDefined();
  });

  it("turns off, keeping everything, once the online copy is deleted", async () => {
    saveLearn({ kind: "attempt", value: attempt("a1") });
    await connect();
    cloud.copy = null;
    await syncCloudSpace(learn);
    expect(learnState()).toMatchObject({ on: false, syncing: false });
    expect(getCloudSync().error).toContain("still on this phone");
    expect(phone.secure.size).toBe(0);
    expect(attempts().size).toBe(1);
  });

  it("takes nothing in after being turned off mid-sync", async () => {
    await connect();
    cloud.put(locked(attempt("late"), 5));
    cloud.during = () => disconnectCloudSync();
    await syncCloudSpace(learn);
    expect(learnState()).toMatchObject({ on: false, syncing: false });
    expect(attempts().size).toBe(0);
  });
});
