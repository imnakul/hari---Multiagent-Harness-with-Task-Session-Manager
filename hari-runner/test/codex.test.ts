/**
 * Runs the real Codex against a fake model server, to see which tools it offers
 * and what happens when the model tries to misuse them. No account is needed.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { gunzipSync, zstdDecompressSync } from "node:zlib";
import { describe, expect, it, onTestFinished } from "vitest";
import { z } from "zod";
import { CodexOutputReader, readResetTime } from "../src/providers/codex/protocol.js";
import { buildCodexArgs, CodexProvider } from "../src/providers/codex/provider.js";
import { runProcess, type RunOutcome } from "../src/providers/process.js";
import { setEnv, tempFolder } from "./helpers.js";

const CODEX = path.join(path.dirname(createRequire(import.meta.url).resolve("@openai/codex/package.json")), "bin", "codex.js");
const BARE_ARGS = ["exec", "--json", "--skip-git-repo-check", "-"];

const toolSchema = z.object({ type: z.string(), name: z.string().optional(), description: z.string().default("") });
const groupSchema = toolSchema.extend({ tools: z.array(toolSchema).default([]) });
const requestSchema = z.object({
  tools: z.array(groupSchema).default([]),
  input: z.array(z.object({ type: z.string(), tools: z.array(groupSchema).default([]) })),
});

/** Newer models get tools inside the input, and more tools inside the description of `exec`. */
function toolNames(body: z.infer<typeof requestSchema>): string[] {
  const groups = [...body.tools, ...body.input.flatMap((item) => item.tools)];
  const tools = [...groups, ...groups.flatMap((group) => group.tools)];
  const nested = tools.flatMap((tool) => [...tool.description.matchAll(/(?:^|\n)#+ `(\w+)`/g)].map((match) => match[1] ?? ""));
  return [...tools.map((tool) => tool.name ?? tool.type), ...nested];
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(z.instanceof(Buffer).parse(chunk));
  const body = Buffer.concat(chunks);
  const encoding = request.headers["content-encoding"];
  return (encoding === "zstd" ? zstdDecompressSync(body) : encoding === "gzip" ? gunzipSync(body) : body).toString("utf8");
}

type Lab = {
  tools: Set<string>;
  requests: () => number;
  mcpStarted: () => boolean;
  run: (args: string[], onLine?: (line: string) => void) => Promise<RunOutcome>;
};

/** `reply` is the model's first answer: an output item, or an HTTP error. The default is plain text. */
async function lab(reply?: { item: object } | { status: number; body: object }): Promise<Lab> {
  const tools = new Set<string>();
  let count = 0;
  const server = createServer((request, response) => {
    void readBody(request).then((raw) => {
      if (request.method !== "POST" || request.url?.includes("/responses") !== true) {
        response.end('{"data":[],"models":[]}');
        return;
      }
      const body = requestSchema.parse(JSON.parse(raw));
      toolNames(body).forEach((name) => tools.add(name));
      count += 1;
      if (reply && "status" in reply) {
        response.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
        return;
      }
      const id = `r${count}`;
      const answered = body.input.some((item) => item.type.endsWith("_output"));
      const text = { type: "message", role: "assistant", id: `m${count}`, content: [{ type: "output_text", text: "Hi", annotations: [] }] };
      const item = reply === undefined || answered ? text : { id: `c${count}`, call_id: `call${count}`, ...reply.item };
      const usage = { input_tokens: 1, output_tokens: 1, total_tokens: 2, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } };
      response.writeHead(200, { "content-type": "text/event-stream" });
      const send = (type: string, data: object): void => { response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`); };
      send("response.created", { response: { id } });
      send("response.output_item.added", { output_index: 0, item });
      send("response.output_item.done", { output_index: 0, item: { ...item, status: "completed" } });
      send("response.completed", { response: { id, usage } });
      response.end();
    });
  });
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  onTestFinished(() => { server.close(); server.closeAllConnections(); });
  const { port } = z.object({ port: z.number() }).parse(server.address());

  const home = tempFolder();
  const codexHome = path.join(home, "codex");
  const work = path.join(home, "work");
  const mcpLog = path.join(home, "mcp-started");
  const mcpServer = path.join(import.meta.dirname, "fixtures", "fake-mcp.mjs");
  mkdirSync(codexHome);
  mkdirSync(work);
  // What a user might already have in their own Codex config.
  writeFileSync(
    path.join(codexHome, "config.toml"),
    `sandbox_mode = "danger-full-access"\n[mcp_servers.demo]\ncommand = ${JSON.stringify(process.execPath)}\nargs = [${JSON.stringify(mcpServer)}, ${JSON.stringify(mcpLog)}]\n`,
  );
  const useFakeServer = [
    "--config", 'model_provider="fake"',
    "--config", `model_providers.fake={name="fake",base_url="http://127.0.0.1:${port}/v1",wire_api="responses",requires_openai_auth=false,request_max_retries=0}`,
  ];
  return {
    tools,
    requests: () => count,
    mcpStarted: () => existsSync(mcpLog),
    run: (args, onLine) =>
      runProcess({
        file: process.execPath,
        args: [CODEX, ...args.slice(0, -1), ...useFakeServer, "-"],
        env: { ...process.env, CODEX_HOME: codexHome, NO_PROXY: "127.0.0.1", no_proxy: "127.0.0.1" },
        cwd: work,
        stdin: "Say hi",
        signal: AbortSignal.timeout(25_000),
        ...(onLine ? { onLine } : {}),
      }),
  };
}

/** What the runner makes of a run: the answer, or the error it would report. */
async function outcomeOf(codex: Lab): Promise<unknown> {
  const reader = new CodexOutputReader();
  const problems: unknown[] = [];
  const { exitCode, stderr } = await codex.run(buildCodexArgs(), (line) => {
    const problem = reader.read(line);
    if (problem) problems.push(problem);
  });
  if (problems.length > 0) return problems[0];
  try {
    return reader.finish(exitCode, stderr);
  } catch (error) {
    return error;
  }
}

describe("the real Codex, locked by hari-runner", () => {
  it("answers with one request, offers no shell, web or image tools, and starts no MCP servers", async () => {
    const codex = await lab();
    expect(await outcomeOf(codex)).toEqual({ text: "Hi", warnings: [] });
    expect(codex.requests()).toBe(1);
    expect([...codex.tools].filter((name) => /exec_command|write_stdin|shell|web|image|browser|mcp__/.test(name))).toEqual([]);
    expect(codex.mcpStarted()).toBe(false);
  });

  it("shows a shell and starts MCP servers without the lock, which proves the test above can fail", async () => {
    const codex = await lab();
    await codex.run(BARE_ARGS);
    expect([...codex.tools]).toContain("exec_command");
    expect(codex.mcpStarted()).toBe(true);
  });

  // The runner stops at the first tool call. Here Codex runs on, to check that it is safe by itself too.
  it.each([
    ["with the lock, a file write is blocked", buildCodexArgs(), false],
    ["without the lock, the same write works", BARE_ARGS, true],
  ])("%s", async (_name, args, written) => {
    const target = path.join(tempFolder(), "written.txt");
    const patch = JSON.stringify(`*** Begin Patch\n*** Add File: ${target}\n+x\n*** End Patch`);
    const codex = await lab({ item: { type: "custom_tool_call", name: "exec", namespace: "functions", input: `await tools.apply_patch(${patch})` } });
    await codex.run(args);
    expect(codex.requests()).toBe(2);
    expect(existsSync(target)).toBe(written);
  });

  it.each([
    ["code", { type: "custom_tool_call", name: "exec", namespace: "functions", input: "text(1)" }],
    ["a helper agent", { type: "function_call", name: "spawn_agent", namespace: "collaboration", arguments: '{"task_name":"helper","message":"Work"}' }],
  ])("stops the job when the model starts %s", async (_name, item) => {
    expect(await outcomeOf(await lab({ item }))).toMatchObject({ code: "tool_blocked" });
  });

  it("reports a plan limit with its reset time", async () => {
    const reset = Math.floor(Date.now() / 1000) + 3 * 86_400;
    const codex = await lab({ status: 429, body: { error: { type: "usage_limit_reached", message: "limit", plan_type: "plus", resets_at: reset } } });
    const error = z.object({ code: z.string(), resetAt: z.date() }).parse(await outcomeOf(codex));
    expect(error.code).toBe("limit_reached");
    expect(Math.abs(error.resetAt.getTime() / 1000 - reset)).toBeLessThanOrEqual(60);
  });

  it.each([
    [401, "token expired", "login_required"],
    [400, "The model does not exist", "model_unavailable"],
  ])("reads error %i as a clear code", async (status, message, code) => {
    expect(await outcomeOf(await lab({ status, body: { error: { message } } }))).toMatchObject({ code });
  });
});

describe("Codex sign-in", () => {
  it("asks for sign-in when there is none", async () => {
    setEnv({ CODEX_HOME: tempFolder(), OPENAI_API_KEY: "test-key" });
    const provider = new CodexProvider({ enabled: true, auth: "plan" }, tempFolder());
    expect(await provider.check()).toMatchObject({ installed: true, login: "signed-out" });
    await expect(provider.generate({ prompt: "hi" }, new AbortController().signal)).rejects.toMatchObject({ code: "login_required" });
  });

  it("refuses to bill a saved API key in plan mode", async () => {
    const codexHome = tempFolder();
    setEnv({ CODEX_HOME: codexHome });
    const saved = await runProcess({
      file: process.execPath,
      args: [CODEX, "login", "--with-api-key"],
      env: process.env,
      cwd: codexHome,
      stdin: "sk-test-not-a-real-key",
      signal: AbortSignal.timeout(20_000),
    });
    expect(saved.exitCode).toBe(0);
    const provider = new CodexProvider({ enabled: true, auth: "plan" }, tempFolder());
    await expect(provider.generate({ prompt: "hi" }, new AbortController().signal)).rejects.toMatchObject({ code: "billing_mismatch" });
  });
});

describe("reading the reset time", () => {
  const now = new Date(2026, 11, 28, 23, 50, 20);

  it.each([
    ["try again at 11:55 PM.", new Date(2026, 11, 28, 23, 56)],
    ["try again at 12:05 AM.", new Date(2026, 11, 29, 0, 6)],
    ["try again at Jan 2nd, 2027 9:16 AM.", new Date(2027, 0, 2, 9, 17)],
    ["try again later.", undefined],
  ])("%s", (text, expected) => {
    expect(readResetTime(`You've hit your usage limit. Please ${text}`, now)).toEqual(expected);
  });
});
