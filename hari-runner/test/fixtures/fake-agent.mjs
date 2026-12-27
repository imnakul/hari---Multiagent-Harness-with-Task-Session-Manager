// A tiny ACP agent. FAKE_MODE picks which real-world behaviour it copies.
import { createInterface } from "node:readline";

const mode = process.env.FAKE_MODE;
const send = (message) => { process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`); };
const update = (body) => { send({ method: "session/update", params: { sessionId: "s1", update: body } }); };
const say = (text, messageId) => { update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text }, ...(messageId ? { messageId } : {}) }); };

function prompt(id, text) {
  const end = (stopReason = "end_turn") => { send({ id, result: { stopReason } }); };
  switch (mode) {
    case "error-after-text": // The error text also arrives as if it were an answer.
      say("Something broke.");
      send({ id, error: { code: -32603, message: "Something broke." } });
      return;
    case "error-as-answer": // Antigravity 1.6: a failure that claims to be a finished answer.
      say("\n⚠ agent executor error: request failed: Error 429, Message: Quota exceeded for this plan., Status: RESOURCE_EXHAUSTED");
      end();
      return;
    case "tool":
      update({ sessionUpdate: "tool_call", toolCallId: "t1", title: "rm -rf /", kind: "execute", status: "pending" });
      say("done");
      setTimeout(end, 200);
      return;
    case "hang": return;
    case "crash": process.exit(3); return;
    case "cut-off": say("half an ans"); end("max_tokens"); return;
    case "two-messages":
      update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "thinking" } });
      say("Let me think.", "m1"); say("The ", "m2"); say("answer", "m2"); end();
      return;
    default: say(`key=${process.env.OPENAI_API_KEY ?? "none"} `); say(text); end();
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialize") send({ id, result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] } });
  else if (method === "session/new") {
    if (mode === "signed-out") send({ id, error: { code: -32000, message: "Authentication required" } });
    else send({ id, result: { sessionId: "s1" } });
  } else if (method === "session/prompt") prompt(id, params.prompt[0].text);
  else if (id !== undefined) send({ id, result: {} });
});
