/*
 * Runs the deployed functions with made-up records: `npm run live-check -- <address>`.
 * It needs a project without an online copy and leaves none behind; one that
 * is in use answers 403 at the first step and stays as it was.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";

const url = process.argv[2];
assert(url && /^https:\/\/[a-z0-9.-]+\.convex\.site$/.test(url), "Give the project’s https://….convex.site address");

const token = randomBytes(32).toString("hex");
const key = (name: string) => createHash("sha256").update(name).digest("hex");
type Reply = { status: number; body: any };

async function post(path: string, body: unknown, bearer: string | null = token): Promise<Reply> {
  const response = await fetch(`${url}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, body: await response.json() };
}

assert.equal((await post("learn/open", { create: false })).status, 404, "There is an online copy already");
const { status, body: opened } = await post("learn/open", { create: true });
assert.equal(status, 200);
const copy: string = opened.copy;

try {
  assert.equal((await post("learn/open", { create: true })).body.copy, copy, "Opening twice gives the same copy");
  const sync = (since: number, records: unknown[] = []) => post("learn/sync", { copy, since, records });
  const row = (name: string, data: string, updatedAt: number) => ({ key: key(name), data, updatedAt });

  // The computer sends two; it doesn't get them back.
  const first = await sync(0, [row("a", "a1", 10), row("b", "b1", 10)]);
  assert.deepEqual(first.body, { records: [], rev: 2, more: false });
  // The phone reads them, and sends one newer and one older.
  const phone = await sync(0, [row("a", "a2", 20), row("b", "b0", 5)]);
  assert.deepEqual(phone.body.records, [row("b", "b1", 10)]);
  // A tie keeps what is there; the same thing again changes nothing.
  assert.deepEqual((await sync(3, [row("a", "other", 20)])).body.records, [row("a", "a2", 20)]);
  assert.deepEqual((await sync(3, [row("a", "a2", 20)])).body, { records: [], rev: 3, more: false });
  // The computer catches up with only what it lacks.
  assert.deepEqual((await sync(first.body.rev)).body, { records: [row("a", "a2", 20)], rev: 3, more: false });

  // More than one page: 3 MB each.
  const large = "x".repeat(690_000);
  for (const part of [0, 4]) {
    const sent = await sync(3, [0, 1, 2, 3].map((n) => row(`large-${part + n}`, large, 30)));
    assert.equal(sent.status, 200);
  }
  const seen = new Set<string>();
  let since = 0;
  let pages = 0;
  for (let more = true; more; pages += 1) {
    const page = (await sync(since)).body;
    for (const record of page.records) seen.add(record.key);
    ({ rev: since, more } = page);
  }
  assert.equal(seen.size, 10);
  assert(pages > 1);

  // Another feature's records and Learn's don't meet, though they share a counter.
  const notes = (from: number, records: unknown[] = []) => post("sync", { copy, space: "check", since: from, records });
  assert.deepEqual((await notes(0, [row("note", "n1", 40)])).body.records, []);
  assert.deepEqual((await notes(0)).body.records, [row("note", "n1", 40)]);
  assert.deepEqual((await sync(since)).body.records, []);
  assert.equal((await post("sync", { copy, since: 0, records: [] })).status, 400);

  // A file comes back as it went, until it is dropped.
  const sent = randomBytes(50_000);
  const file = (path: string, body: BodyInit, bearer = token): Promise<Response> =>
    fetch(`${url}/file/${path}`, { method: "POST", headers: { authorization: `Bearer ${bearer}` }, body });
  const ask = JSON.stringify({ key: key("file") });
  assert.equal((await file("get", ask)).status, 404);
  for (let time = 0; time < 2; time += 1) assert.equal((await file(`put?key=${key("file")}`, sent)).status, 200);
  assert.deepEqual(Buffer.from(await (await file("get", ask)).arrayBuffer()), sent);
  assert.equal((await file(`put?key=${key("other")}`, sent, randomBytes(32).toString("hex"))).status, 403);
  assert.equal((await post("file/drop", { keys: [key("file")] })).status, 200);
  assert.equal((await file("get", ask)).status, 404);
  // Left for the erase below to take.
  assert.equal((await file(`put?key=${key("last")}`, sent)).status, 200);

  // Nobody else gets in, and bad requests change nothing.
  const other = randomBytes(32).toString("hex");
  for (const path of ["learn/open", "learn/sync", "learn/erase", "sync", "file/get", "file/drop"]) {
    assert.equal((await post(path, { create: true, copy, space: "check", since: 0, records: [], key: key("last"), keys: [] }, other)).status, 403);
    assert.equal((await post(path, {}, null)).status, 401);
  }
  assert.equal((await post("learn/sync", { copy, since: 0, records: [{ key: "x", data: "x", updatedAt: 1 }] })).status, 400);
  assert.equal((await post("learn/sync", { copy: "gone", since: 0, records: [] })).status, 404);
  console.log(`Works: ${pages} pages, ${seen.size} records.`);
} finally {
  assert.deepEqual((await post("learn/erase", {})).body, { done: true });
}
assert.equal((await post("learn/sync", { copy, since: 0, records: [] })).status, 404);
assert.equal((await post("learn/open", { create: false })).status, 404);
console.log("Erased: the project is empty again.");
