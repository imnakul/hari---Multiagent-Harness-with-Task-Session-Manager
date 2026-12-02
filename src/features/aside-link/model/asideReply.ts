/**
 * Fork (L-274): an Aside turn's reply, read from the MonoCode session it runs
 * in. Each call returns only what is new since the last one, so the reply
 * streams to Aside as the session fills in.
 */
import {
  isHiddenTool,
  isIncompleteTool,
  toolCallLabel,
  toolCallState,
} from "../../sessions/model/transcriptActivity";
import type { Block, Session } from "../../sessions/model/session";

export type ReplyCursor = {
  /** Characters already sent, per assistant or reasoning block. */
  sent: Record<string, number>;
  /** Tool and notice blocks already reported. */
  reported: string[];
  /** Some answer text has gone out, so the next block starts a paragraph. */
  wroteText: boolean;
  /** The last thing sent was this step line, so a repeat of it is skipped (L-449). */
  lastStep?: string;
  /** The session was busy with this turn at some point. */
  sawBusy: boolean;
};

export type ReplyStep = {
  content: string;
  reasoning: string;
  cursor: ReplyCursor;
  done: boolean;
};

const MAX_STEP = 140;

export const NEW_CURSOR: ReplyCursor = { sent: {}, reported: [], wroteText: false, sawBusy: false };

/** This turn's blocks: after its user message, up to the next one. */
function turnBlocks(session: Session, requestId: string): Block[] | undefined {
  const start = session.blocks.findIndex(
    (block) => block.role === "user" && block.appRequestId === requestId,
  );
  if (start < 0) return undefined;
  const rest = session.blocks.slice(start + 1);
  const end = rest.findIndex((block) => block.role === "user" && !block.internal);
  return end < 0 ? rest : rest.slice(0, end);
}

export function replyProgress(session: Session, requestId: string, cursor: ReplyCursor): ReplyStep {
  const blocks = turnBlocks(session, requestId);
  const next: ReplyCursor = {
    sent: { ...cursor.sent },
    reported: [...cursor.reported],
    wroteText: cursor.wroteText,
    sawBusy: cursor.sawBusy || (!!blocks && !!session.busy),
  };
  let content = "";
  let reasoning = "";
  // Steps are list lines in the answer: Aside shows reasoning only as a
  // "Thinking…" row that opens to nothing for these models (L-449).
  const step = (label: string) => {
    if (next.lastStep === label) return;
    content += `${next.lastStep !== undefined ? "\n" : next.wroteText ? "\n\n" : ""}- ${label}`;
    next.lastStep = label;
    next.wroteText = true;
  };
  const text = (fresh: string, first: boolean) => {
    content += first && next.wroteText ? `\n\n${fresh}` : fresh;
    next.lastStep = undefined;
    next.wroteText = true;
  };
  const list = (blocks ?? []).filter((block) => !block.internal && !block.draft);
  list.forEach((block, index) => {
    if (block.role === "assistant" || block.role === "reasoning") {
      const sent = next.sent[block.id] ?? 0;
      if (block.text.length <= sent) return;
      const fresh = block.text.slice(sent);
      next.sent[block.id] = block.text.length;
      if (block.role === "reasoning") reasoning += fresh;
      else text(fresh, sent === 0);
      return;
    }
    if (next.reported.includes(block.id)) return;
    if (block.role === "tool") {
      if (isHiddenTool(block)) return;
      const label = toolCallLabel(block, session.cwd).replace(/\s+/g, " ").trim();
      // Wait for a running tool's full label while it is still the newest block.
      const settling =
        index === list.length - 1 &&
        !!session.busy &&
        isIncompleteTool(block, label, toolCallState(block));
      if (!label || settling) return;
      next.reported.push(block.id);
      step(label.length > MAX_STEP ? `${label.slice(0, MAX_STEP - 1)}…` : label);
    } else if (block.role === "approval" && !block.approval?.decided) {
      next.reported.push(block.id);
      step("Waiting for your approval in MonoCode");
    } else if (block.role === "system" && block.notice === "error" && block.text.trim()) {
      next.reported.push(block.id);
      text(`⚠ ${block.text.trim()}`, true);
    }
  });
  // A turn is over once its message is in and the session went quiet after it.
  const done =
    !!blocks && !session.busy && (next.sawBusy || blocks.some((block) => block.role === "assistant"));
  return { content, reasoning, cursor: next, done };
}
