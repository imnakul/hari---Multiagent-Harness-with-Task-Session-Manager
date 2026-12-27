#!/usr/bin/env node
// Stands in for Claude Code: checks how it is started, then prints what the real one prints.
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("2.1.358 (Claude Code)"); process.exit(0); }
if (args[0] === "auth") { console.log(JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "private@example.com" })); process.exit(0); }

const valueOf = (flag) => args[args.indexOf(flag) + 1];
let prompt = "";
for await (const chunk of process.stdin) prompt += chunk;
if (process.env.FAKE_LOG) {
  writeFileSync(process.env.FAKE_LOG, JSON.stringify({
    args, prompt, cwd: process.cwd(),
    system: readFileSync(valueOf("--system-prompt-file"), "utf8"),
    apiKey: process.env.ANTHROPIC_API_KEY ?? null,
  }));
}
const print = (record) => { console.log(JSON.stringify(record)); };
const mode = process.env.FAKE_MODE;
print({ type: "system", subtype: "init", tools: mode === "tools" ? ["Bash"] : [], mcp_servers: [], model: "fake", apiKeySource: mode === "key" ? "ANTHROPIC_API_KEY" : "none" });
if (["tools", "key", "hang"].includes(mode ?? "")) setInterval(() => undefined, 1_000);
else print({ type: "result", subtype: "success", is_error: false, stop_reason: "end_turn", result: `You said: ${prompt}` });
