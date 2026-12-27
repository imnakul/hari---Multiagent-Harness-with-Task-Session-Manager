// @vitest-environment node
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SyncRecord } from "@/features/cloud/cloudCrypto";
import { missingNote } from "@/features/resources/missingNote";
import {
  coverMedia,
  getResourceFile,
  PART_BYTES,
  resourceLink,
  tidyResourceFiles,
} from "@/features/resources/resourceFiles";
import {
  deleteResource,
  editResource,
  getResources,
  joinComments,
  resetResources,
  resourceSource,
} from "@/features/resources/resourceStore";

// Fork (Hari, L-579): the phone's Resources library: a real SQLite database in
// memory, a stand-in for the phone's files, and a computer that answers as
// `resource_phone.rs` does.
const phone = vi.hoisted(() => ({
  db: null as unknown,
  files: new Map<string, Uint8Array>(),
  free: Number.POSITIVE_INFINITY,
  cloud: null as Map<string, Uint8Array> | null,
  asked: [] as string[],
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
vi.mock("expo-file-system", () => {
  type Part = string | { uri: string };
  const join = (parts: Part[]) => parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
  const { files } = phone;
  class Directory {
    uri: string;
    constructor(...parts: Part[]) {
      this.uri = join(parts);
    }
    get exists() {
      return [...files.keys()].some((name) => name.startsWith(`${this.uri}/`));
    }
    create() {}
    list() {
      const names = new Set(
        [...files.keys()]
          .filter((name) => name.startsWith(`${this.uri}/`))
          .map((name) => name.slice(this.uri.length + 1).split("/")[0]!),
      );
      return [...names].map((name) => ({
        name,
        delete: () => {
          for (const key of files.keys()) if (`${key}/`.startsWith(`${this.uri}/${name}/`)) files.delete(key);
        },
      }));
    }
  }
  class File {
    uri: string;
    constructor(...parts: Part[]) {
      this.uri = join(parts);
    }
    get exists() {
      return files.has(this.uri);
    }
    get size() {
      return files.get(this.uri)?.length ?? 0;
    }
    get parentDirectory() {
      return new Directory(this.uri.slice(0, this.uri.lastIndexOf("/")));
    }
    create() {
      files.set(this.uri, new Uint8Array());
    }
    write(data: Uint8Array) {
      files.set(this.uri, data);
    }
    delete() {
      files.delete(this.uri);
    }
    moveSync(target: File) {
      files.set(target.uri, files.get(this.uri)!);
      files.delete(this.uri);
    }
    open() {
      const { uri } = this;
      return {
        offset: 0,
        writeBytes(data: Uint8Array) {
          const before = files.get(uri)!;
          const next = new Uint8Array(Math.max(before.length, this.offset + data.length));
          next.set(before);
          next.set(data, this.offset);
          files.set(uri, next);
          this.offset += data.length;
        },
        close() {},
      };
    }
  }
  return {
    Directory,
    File,
    FileMode: { ReadWrite: "rw" },
    Paths: {
      cache: "cache",
      document: "docs",
      get availableDiskSpace() {
        return phone.free;
      },
    },
  };
});
vi.mock("@/features/cloud/cloudSync", () => ({
  getCloudSync: () => ({ on: phone.cloud !== null }),
  readCloudFile: (id: string) => {
    phone.asked.push(id);
    return Promise.resolve(phone.cloud?.get(id) ?? null);
  },
}));
vi.mock("@/features/share/shareModel", () => ({
  parseDownloadPiece: ({ data, size }: { data: string; size: number }) => ({
    data: new Uint8Array(Buffer.from(data, "base64")),
    size,
  }),
}));

const MIB = 1024 * 1024;
const comment = (id: string, at: number) => ({ id, text: `Comment ${id}`, at });
const json = (change: Record<string, unknown> = {}, notes = "") =>
  JSON.stringify({
    item: {
      id: "item-1",
      type: "website",
      title: "One",
      url: "https://example.com",
      tags: ["design"],
      comments: [],
      media: [],
      source: "page",
      createdAt: 1,
      updatedAt: 10,
      madeUpLater: { keep: true },
      ...change,
    },
    notes,
  });
const record = (updatedAt: number, value = json(), id = "item-1"): SyncRecord => ({
  kind: "resources/item",
  id,
  json: value,
  updatedAt,
  deleted: false,
});
const media = (file: string, bytes: number) => ({ file, bytes, localOnly: false });
const only = () => getResources().items[0]!;

/** The computer: its records, its files, and how each call went. */
class Computer {
  records = new Map<string, SyncRecord & { rev: number }>();
  files = new Map<string, Uint8Array>();
  rev = 0;
  sent: number[] = [];
  failAt: number | null = null;

  put(next: SyncRecord) {
    this.rev += 1;
    this.records.set(next.id, { ...next, rev: this.rev });
  }

  command = <T>(method: string, params: object = {}): Promise<T> => Promise.resolve(this.answer(method, params) as T);

  answer(method: string, params: object): unknown {
    if (method === "resources.sync") {
      const { since, records } = params as { since: number | null; records: SyncRecord[] };
      this.sent.push(records.length);
      for (const next of records) {
        const before = this.records.get(next.id);
        if (!before || before.updatedAt < next.updatedAt) this.put(next);
      }
      const news = [...this.records.values()].filter(({ rev }) => rev > (since ?? 0));
      return { records: news.map(({ rev: _rev, ...rest }) => rest), rev: this.rev, more: false };
    }
    const { file, offset } = params as { file: string; offset: number };
    if (this.failAt !== null && offset >= this.failAt) throw new Error("Connection lost");
    const data = this.files.get(file)!;
    return { data: Buffer.from(data.slice(offset, offset + MIB)).toString("base64"), size: data.length };
  }

  connect() {
    resourceLink.setComputer({ fingerprint: "pc", command: this.command });
  }
}

let computer: Computer;

beforeEach(() => {
  phone.db = new DatabaseSync(":memory:");
  phone.files.clear();
  phone.cloud = null;
  phone.asked = [];
  phone.free = Number.POSITIVE_INFINITY;
  resetResources();
  resourceLink.setComputer(null);
  computer = new Computer();
});

describe("the library on the phone", () => {
  it("shows the computer's items, newest first, and keeps them for offline", async () => {
    computer.put(record(10));
    computer.put(record(20, json({ id: "item-2", title: "Two", updatedAt: 20 }), "item-2"));
    computer.put(record(30, "not json", "item-3"));
    computer.connect();
    await resourceLink.sync();
    expect(getResources().items.map(({ title }) => title)).toEqual(["Two", "One"]);
    resetResources();
    resourceLink.setComputer(null);
    expect(getResources().items.map(({ title }) => title)).toEqual(["Two", "One"]);
  });

  it("sends an edit on and keeps what it doesn't know about", async () => {
    computer.put(record(10));
    computer.connect();
    await resourceLink.sync();
    editResource("item-1", { notes: "Read again", tags: ["#Design", "design", "To Read"] });
    expect(only()).toMatchObject({ notes: "Read again", tags: ["design", "to-read"] });
    await resourceLink.sync();
    const there = JSON.parse(computer.records.get("item-1")!.json) as { item: Record<string, unknown>; notes: string };
    expect(there.notes).toBe("Read again");
    expect(there.item).toMatchObject({ madeUpLater: { keep: true }, tags: ["design", "to-read"], title: "One" });
    expect(there.item.updatedAt).toBeGreaterThan(10);
  });

  it("deletes an item everywhere, and says when it is already gone", async () => {
    computer.put(record(10));
    computer.connect();
    await resourceLink.sync();
    deleteResource("item-1");
    expect(getResources().items).toEqual([]);
    await resourceLink.sync();
    expect(computer.records.get("item-1")?.deleted).toBe(true);
    expect(() => editResource("item-1", { notes: "x" })).toThrow("was deleted");
  });

  it("reads first, so an edit here and a comment there are both kept", async () => {
    computer.put(record(10, json({ comments: [comment("a", 1)] })));
    computer.connect();
    await resourceLink.sync();
    editResource("item-1", { notes: "Mine" });
    computer.put(record(11, json({ comments: [comment("a", 1), comment("b", 2)], updatedAt: 11 })));
    computer.sent = [];
    await resourceLink.sync();
    expect(computer.sent[0]).toBe(0);
    expect(only().notes).toBe("Mine");
    expect(only().comments.map(({ id }) => id)).toEqual(["a", "b"]);
    const there = computer.records.get("item-1")!;
    expect(there.json).toContain("Mine");
    expect(there.json).toContain("Comment b");
  });

  it("joins comments in order, and only when there is one to add", () => {
    const newer = json({ comments: [comment("c", 3)] }, "Newer");
    const joined = JSON.parse(joinComments(newer, json({ comments: [comment("a", 1)] }, "Older"))!) as {
      item: { comments: { id: string }[] };
      notes: string;
    };
    expect(joined.notes).toBe("Newer");
    expect(joined.item.comments.map(({ id }) => id)).toEqual(["a", "c"]);
    expect(joinComments(newer, newer)).toBeNull();
    expect(joinComments("broken", newer)).toBeNull();
  });
});

describe("files", () => {
  const bytes = (length: number) => Uint8Array.from({ length }, (_, index) => (index * 7) % 251);
  const saved = (uri: string | null) => phone.files.get(uri ?? "");
  let round = 0;
  /** A name of its own per test, as what is known about a file outlives one. */
  const clip = (length: number) => media(`local/clip${(round += 1)}.mp4`, length);

  it("picks the picture the computer makes a small copy of", () => {
    const item = { ...getItem([media("a.mp4", 1), media("b.avif", 1), media("c.png", 1), media("d.webp", 1)]) };
    expect(coverMedia(item)?.file).toBe("c.png");
    expect(coverMedia({ ...item, cover: "d.webp" })?.file).toBe("d.webp");
    expect(coverMedia(getItem([media("b.avif", 1)]))?.file).toBe("b.avif");
    expect(coverMedia(getItem([media("logo.svg", 1), media("a.pdf", 1)]))).toBeNull();
  });

  it("comes from the computer in pieces and opens under its own name", async () => {
    const file = clip(2 * MIB + 5);
    computer.files.set(file.file, bytes(file.bytes));
    computer.connect();
    const uri = await getResourceFile("item-1", file);
    expect(uri).toMatch(/\/clip\d+\.mp4$/);
    expect(Buffer.compare(saved(uri)!, bytes(file.bytes))).toBe(0);
    expect(phone.asked).toEqual([]);
  });

  it("goes on from the online copy when the computer goes away", async () => {
    const file = clip(PART_BYTES + 2 * MIB);
    const whole = bytes(file.bytes);
    computer.files.set(file.file, whole);
    computer.failAt = PART_BYTES + MIB;
    computer.connect();
    const id = `resources/item-1/${file.file}\n${file.bytes}`;
    phone.cloud = new Map([
      [id, whole.slice(0, PART_BYTES)],
      [`${id}\n1`, whole.slice(PART_BYTES)],
    ]);
    const uri = await getResourceFile("item-1", file);
    // The first part was here already.
    expect(phone.asked).toEqual([`${id}\n1`]);
    expect(Buffer.compare(saved(uri)!, whole)).toBe(0);
  });

  it("keeps nothing half done, and says so when there is no room or no source", async () => {
    const file = clip(3 * MIB);
    expect(await getResourceFile("item-1", file)).toBeNull();
    phone.free = MIB;
    computer.files.set(file.file, bytes(file.bytes));
    computer.connect();
    expect(await getResourceFile("item-1", file)).toBeNull();
    expect([...phone.files.keys()].every((name) => name.endsWith(".part"))).toBe(true);
    phone.free = Number.POSITIVE_INFINITY;
    expect(await getResourceFile("item-1", file)).not.toBeNull();
  });

  it("removes the files of items that are gone, and no others", async () => {
    const [kept, gone] = [clip(10), clip(20)];
    for (const file of [kept, gone]) computer.files.set(file.file, bytes(file.bytes));
    computer.put(record(10, json({ media: [kept] })));
    computer.connect();
    await resourceLink.sync();
    const uri = await getResourceFile("item-1", kept);
    await getResourceFile("item-1", gone);
    tidyResourceFiles();
    expect([...phone.files.keys()]).toEqual([uri]);
  });

  it("says why a link's text or video isn't here (L-580, L-581)", () => {
    const note = (change: Parameters<typeof json>[0]) => {
      resetResources();
      resourceSource.applyReply("test", 0, { records: [record(Date.now(), json(change))], rev: 1 });
      return missingNote(only());
    };
    const url = "https://youtu.be/abc";
    const video = { status: "failed", at: 1, error: "It is private." };
    expect(note({ type: "website", url: "https://a.b/post" })).toContain("Full text not saved yet");
    expect(note({ type: "video", url })).toContain("Your computer saves it");
    expect(note({ type: "video", url, content: { status: "failed", at: 1, kind: "video", video } })).toBe(
      "Video not saved. It is private.",
    );
    const kept = { status: "done", at: 1, kind: "video", video: { status: "done", at: 1, file: "a.mp4" } };
    expect(note({ type: "video", url, content: kept })).toBeNull();
  });

  function getItem(files: ReturnType<typeof media>[]) {
    resetResources();
    resourceSource.applyReply("test", 0, { records: [record(Date.now(), json({ media: files }))], rev: 1 });
    return only();
  }
});
