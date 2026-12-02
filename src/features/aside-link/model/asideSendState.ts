/**
 * Fork (L-449): a message typed in MonoCode for a chat Aside runs goes back
 * through Aside. When Aside can't take it, the chat shows why with the text
 * kept for Retry, until a send succeeds or the user dismisses it.
 */

export type AsideSendProblem = { message: string; text: string };

const problems = new Map<string, AsideSendProblem>();
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

export function subscribeAsideSend(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function asideSendProblem(sessionId: string): AsideSendProblem | undefined {
  return problems.get(sessionId);
}

export function setAsideSendProblem(sessionId: string, problem: AsideSendProblem): void {
  problems.set(sessionId, problem);
  changed();
}

export function clearAsideSendProblem(sessionId: string): void {
  if (problems.delete(sessionId)) changed();
}

/** Aside's CLI error as one short line. */
export function asideSendMessage(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error)).trim();
  const line = text.split(/\r?\n/).filter((part) => part.trim()).pop() ?? "";
  return line.slice(0, 300) || "Aside didn't take the message.";
}
