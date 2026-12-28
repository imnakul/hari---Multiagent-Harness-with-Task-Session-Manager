import { httpRouter } from "convex/server";

import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";

const MAX_RECORDS = 1_000;
const MAX_BODY = 8_000_000;
/** A locked record of the largest size, with room to spare. Convex stores up to 1 MiB. */
const MAX_DATA = 700_000;
/** One part of a file, with room to spare (Hari sends 4 MB each), plus what locking adds. */
const MAX_FILE = 25 * 1024 * 1024 + 64;
const MAX_KEYS = 100;
const SPACE = /^[a-z][a-z-]{0,31}$/;
const TOKEN = /^[0-9a-f]{64}$/;
const KEY = /^[0-9a-f]{64}$/;

const reply = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Only a hash of the devices' access token is stored. */
async function tokenHash(request: Request): Promise<string | null> {
  const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token || !TOKEN.test(token)) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return null;
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    const body: unknown = JSON.parse(text);
    return isObject(body) ? body : null;
  } catch {
    return null;
  }
}

type Row = { key: string; data: string; updatedAt: number };

function readRecords(value: unknown): Row[] | null {
  if (!Array.isArray(value) || value.length > MAX_RECORDS) return null;
  const rows: Row[] = [];
  for (const row of value as unknown[]) {
    if (!isObject(row)) return null;
    const { key, data, updatedAt } = row;
    if (typeof key !== "string" || !KEY.test(key)) return null;
    if (typeof data !== "string" || !data || data.length > MAX_DATA) return null;
    if (typeof updatedAt !== "number" || !Number.isSafeInteger(updatedAt)) return null;
    rows.push({ key, data, updatedAt });
  }
  return rows;
}

const send = (result: object): Response => {
  const status = "status" in result && typeof result.status === "number" ? result.status : 200;
  return reply(result, status);
};

type Handler = (ctx: ActionCtx, request: Request, tokenHash: string) => Promise<Response>;

const http = httpRouter();

/** Every route is a POST with the devices' access token. */
function route(path: string, handler: Handler): void {
  http.route({
    path,
    method: "POST",
    handler: httpAction(async (ctx, request) => {
      const hash = await tokenHash(request);
      return hash ? handler(ctx, request, hash) : reply({ error: "code" }, 401);
    }),
  });
}

const wrong = (): Response => reply({ error: "request" }, 400);

const open: Handler = async (ctx, request, tokenHash) => {
  const body = await readBody(request);
  if (!body) return wrong();
  return send(await ctx.runMutation(internal.sync.open, { tokenHash, create: body.create === true }));
};

const trade =
  (own: boolean): Handler =>
  async (ctx, request, tokenHash) => {
    const body = await readBody(request);
    const records = readRecords(body?.records);
    const { copy, since, space } = body ?? {};
    if (!records || typeof copy !== "string" || typeof since !== "number" || !Number.isSafeInteger(since)) {
      return wrong();
    }
    if (!own) return send(await ctx.runMutation(internal.sync.trade, { tokenHash, copy, since, records }));
    if (typeof space !== "string" || !SPACE.test(space)) return wrong();
    return send(await ctx.runMutation(internal.sync.trade, { tokenHash, copy, space, since, records }));
  };

const erase: Handler = async (ctx, _request, tokenHash) => {
  for (;;) {
    const result = await ctx.runMutation(internal.sync.erase, { tokenHash });
    if ("status" in result) return send(result);
    if (result.done) return reply({ done: true });
  }
};

// Learn's own addresses, from before other features could plug in. Phones and
// computers with an older Hari still use them, so they stay.
route("/learn/open", open);
route("/learn/sync", trade(false));
route("/learn/erase", erase);

/** Any other feature's records: the body also names its `space`. */
route("/sync", trade(true));

/** Keeps one locked file: the key in the address, the file as the body. */
route("/file/put", async (ctx, request, tokenHash) => {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!KEY.test(key) || Number(request.headers.get("content-length") ?? 0) > MAX_FILE) return wrong();
  const allowed = await ctx.runQuery(internal.sync.allowed, { tokenHash });
  if ("status" in allowed) return send(allowed);
  const file = await request.blob();
  if (!file.size || file.size > MAX_FILE) return wrong();
  const storageId = await ctx.storage.store(file);
  return send(await ctx.runMutation(internal.sync.addFile, { tokenHash, key, storageId, bytes: file.size }));
});

route("/file/get", async (ctx, request, tokenHash) => {
  const key = (await readBody(request))?.key;
  if (typeof key !== "string" || !KEY.test(key)) return wrong();
  const found = await ctx.runQuery(internal.sync.findFile, { tokenHash, key });
  if ("status" in found) return send(found);
  const file = await ctx.storage.get(found.storageId);
  if (!file) return reply({ error: "file" }, 404);
  return new Response(file, {
    headers: { "content-type": "application/octet-stream", "cache-control": "no-store" },
  });
});

route("/file/drop", async (ctx, request, tokenHash) => {
  const keys = (await readBody(request))?.keys;
  if (!Array.isArray(keys) || keys.length > MAX_KEYS) return wrong();
  const known = keys.filter((key): key is string => typeof key === "string" && KEY.test(key));
  if (known.length !== keys.length) return wrong();
  return send(await ctx.runMutation(internal.sync.dropFiles, { tokenHash, keys: known }));
});

export default http;
