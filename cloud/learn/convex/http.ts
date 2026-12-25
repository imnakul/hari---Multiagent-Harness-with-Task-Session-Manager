import { httpRouter } from "convex/server";

import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";

const MAX_RECORDS = 1_000;
const MAX_BODY = 8_000_000;
/** A locked record of Learn's largest size, with room to spare. Convex stores up to 1 MiB. */
const MAX_DATA = 700_000;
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

const http = httpRouter();

http.route({
  path: "/learn/open",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const hash = await tokenHash(request);
    if (!hash) return reply({ error: "code" }, 401);
    const body = await readBody(request);
    if (!body) return reply({ error: "request" }, 400);
    return send(await ctx.runMutation(internal.learn.open, { tokenHash: hash, create: body.create === true }));
  }),
});

http.route({
  path: "/learn/sync",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const hash = await tokenHash(request);
    if (!hash) return reply({ error: "code" }, 401);
    const body = await readBody(request);
    const records = readRecords(body?.records);
    const { copy, since } = body ?? {};
    if (!records || typeof copy !== "string" || typeof since !== "number" || !Number.isSafeInteger(since)) {
      return reply({ error: "request" }, 400);
    }
    return send(await ctx.runMutation(internal.learn.sync, { tokenHash: hash, copy, since, records }));
  }),
});

http.route({
  path: "/learn/erase",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const hash = await tokenHash(request);
    if (!hash) return reply({ error: "code" }, 401);
    for (;;) {
      const result = await ctx.runMutation(internal.learn.erase, { tokenHash: hash });
      if ("status" in result) return send(result);
      if (result.done) return reply({ done: true });
    }
  }),
});

export default http;
