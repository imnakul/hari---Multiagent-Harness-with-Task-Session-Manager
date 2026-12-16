import { invoke } from "@tauri-apps/api/core";
import type { HelperPromptInput } from "../../core/registry";
import {
  HelperToolAttemptError,
  HelperUnavailableError,
} from "../../core/helperIsolation";
import { forgetCliSession, sendCliTurn } from "./antigravityCli";
import {
  HelperPoolStartError,
  runPooledHelperPrompt,
} from "./antigravityCliHelperPool";

/**
 * Fork (L-542): AI helpers on Antigravity run on a warm `agy acp`, a fresh
 * session per call. If that process cannot start or open a session, the call
 * falls back to the one-off process below.
 */
export async function runAntigravityCliHelperPrompt(
  input: HelperPromptInput,
): Promise<string> {
  try {
    return await runPooledHelperPrompt(input);
  } catch (error) {
    if (!(error instanceof HelperPoolStartError)) throw error;
    console.warn(
      `[antigravity-helper] warm process unavailable, using a one-off process: ${error.message}`,
    );
    return runOneOffHelperPrompt(input);
  }
}

/**
 * Fork (L-208, L-431): one short `agy acp` process in an empty helper folder,
 * stopped as soon as the reply lands, so nothing stays behind. Any tool call or
 * approval request fails the reply.
 */
export async function runOneOffHelperPrompt(
  input: HelperPromptInput,
): Promise<string> {
  let cwd: string;
  try {
    cwd = await invoke<string>("antigravity_helper_directory");
  } catch {
    throw new HelperUnavailableError("Antigravity helper folder is unavailable.");
  }
  const sessionId = `antigravity-cli-helper:${crypto.randomUUID()}`;
  let text = "";
  let fail!: (error: Error) => void;
  const failure = new Promise<never>((_resolve, reject) => {
    fail = reject;
  });
  void failure.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const turn = sendCliTurn({
      sessionId,
      cwd,
      model: input.model || "default",
      ...(input.modelSettings ? { modelSettings: input.modelSettings } : {}),
      // Never full access: any approval request fails the reply instead.
      runtimeMode: "supervised",
      ephemeral: true,
      text: input.prompt,
      onEvent: (event) => {
        if (event.type === "message.delta") text += event.text;
        else if (
          event.type === "tool.started" ||
          event.type === "tool.updated" ||
          event.type === "approval.requested" ||
          event.type === "question.asked"
        )
          fail(new HelperToolAttemptError("antigravity-cli", "tool"));
      },
    });
    timer = setTimeout(
      () => fail(new Error("Antigravity text generation timed out")),
      input.timeoutMs,
    );
    await Promise.race([turn, failure]);
  } finally {
    if (timer) clearTimeout(timer);
    await forgetCliSession(sessionId);
  }
  const reply = text.trim();
  if (!reply) throw new Error("Antigravity returned empty output.");
  return reply;
}
