/**
 * Fork (L-449): a message typed in MonoCode for a chat Aside runs is sent
 * with `aside session resume` (or `queue` mid-turn). Aside shows it and runs
 * the turn through the link, so both apps hold one conversation. Nothing
 * falls back to a MonoCode-only send: when Aside can't take it, the chat says
 * so and keeps the text for Retry.
 */
import { invoke } from "@tauri-apps/api/core";
import {
  asideSendMessage,
  clearAsideSendProblem,
  setAsideSendProblem,
} from "./asideSendState";

type Pending = { sessionId: string; text: string; delivered: boolean; timer: number };

/** Aside should call the link within this; otherwise the chat says it hasn't. */
const DELIVERY_LIMIT_MS = 60_000;
const pending = new Map<string, Pending>();

export const ASIDE_UNAVAILABLE =
  "Aside hasn't picked up the message. Open Aside, then Retry.";

function fail(sessionId: string, text: string, message: string): void {
  setAsideSendProblem(sessionId, { message, text });
}

/** Resolves true once Aside's CLI started; false (with the reason shown) when it couldn't. */
export async function resumeInAside(
  sessionId: string,
  chat: string,
  text: string,
  queue: boolean,
): Promise<boolean> {
  clearAsideSendProblem(sessionId);
  const previous = pending.get(chat);
  if (previous) window.clearTimeout(previous.timer);
  const entry: Pending = {
    sessionId,
    text,
    delivered: false,
    timer: window.setTimeout(() => {
      if (pending.get(chat) !== entry || entry.delivered) return;
      fail(sessionId, text, ASIDE_UNAVAILABLE);
    }, DELIVERY_LIMIT_MS),
  };
  pending.set(chat, entry);
  try {
    await invoke("aside_link_resume", { chat, text, queue });
    return true;
  } catch (error) {
    window.clearTimeout(entry.timer);
    pending.delete(chat);
    fail(sessionId, text, asideSendMessage(error));
    return false;
  }
}

/** Aside called the link for this chat: the message got through. */
export function asideTurnArrived(chat: string): void {
  const entry = pending.get(chat);
  if (!entry) return;
  entry.delivered = true;
  window.clearTimeout(entry.timer);
  clearAsideSendProblem(entry.sessionId);
}

export type ResumeExit = { chat: string; code: number | null; error: string };

/** The CLI ended. A failure counts only when Aside never called the link. */
export function asideResumeExited({ chat, code, error }: ResumeExit): void {
  const entry = pending.get(chat);
  if (!entry) return;
  if (code === 0 && !entry.delivered) return; // queued: Aside calls once its step ends
  pending.delete(chat);
  window.clearTimeout(entry.timer);
  if (entry.delivered || code === 0) return;
  fail(entry.sessionId, entry.text, error ? asideSendMessage(error) : ASIDE_UNAVAILABLE);
}
