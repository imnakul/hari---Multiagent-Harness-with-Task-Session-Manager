import { isMonoSession } from "../../monos/model/mono";
import type { NoteComposerCard } from "../../notes/notes";
import {
  isSessionConversationFocused,
  pendingApprovalForSession,
} from "../../notifications/model/approvalToast";
import type { WorkspaceTab } from "../../workspace/model/layout";
import type { HandoffComposerCard } from "./handoff";
import { lastTurnRecall, lastUserTurnBlock } from "./editLastTurn";
import type {
  Attachment,
  Block,
  SecondOpinionMeta,
  Session,
  TurnIntent,
} from "./session";

/**
 * Fork (L-584): a message that certainly never reached the provider. It stays
 * marked on its own user turn, so the chat, the alert and the notification
 * all say the same thing until it is sent again.
 */
export type NotSent = {
  reason: string;
  /** What to submit again. Missing when the turn has its own retry (Build). */
  resend?: {
    text: string;
    intent?: TurnIntent;
    noteCard?: NoteComposerCard;
    handoffCard?: HandoffComposerCard;
    secondOpinion?: SecondOpinionMeta;
  };
  /** The alert was closed; the mark and Resend stay in the chat. */
  dismissed?: true;
};

/** Marks the turn that just failed. A turn the app wrote itself is left alone. */
export function markNotSent(session: Session, notSent: NotSent): Session {
  let index = session.blocks.length - 1;
  while (index >= 0) {
    const block = session.blocks[index];
    if (block.role === "user" && !block.draft) break;
    index -= 1;
  }
  const block = session.blocks[index];
  if (!block || block.internal) return session;
  const blocks = [...session.blocks];
  blocks[index] = { ...block, notSent };
  return { ...session, blocks };
}

/** The latest user turn, when it never reached the provider. */
export function unsentTurn(
  session: Session,
): (Block & { notSent: NotSent }) | null {
  if (session.busy || session.inboxAsk) return null;
  const block = lastUserTurnBlock(session.blocks);
  return block?.notSent ? { ...block, notSent: block.notSent } : null;
}

export type ResendPlan = {
  text: string;
  attachments: Attachment[];
  intent?: TurnIntent;
  noteCard?: NoteComposerCard;
  handoffCard?: HandoffComposerCard;
  secondOpinion?: SecondOpinionMeta;
};

/** Anything the agent produced means the message arrived. */
function isReply(block: Block): boolean {
  return block.role !== "system" && block.role !== "user" && block.role !== "handoff";
}

/**
 * What Resend submits for the latest user turn, or null when it should not be
 * offered: only a turn that failed with nothing to show for it can go again.
 */
export function resendPlan(session: Session): ResendPlan | null {
  if (session.busy || session.inboxAsk || session.worktreeRemoved) return null;
  const block = lastUserTurnBlock(session.blocks);
  const attachments = block?.attachments ?? [];
  if (!block) return null;
  // A Mono keeps an undelivered message in its queue, with its own Retry, and
  // anything sent while others wait would join the end of that queue.
  if (session.queuedMessages?.some((message) => message.blockId)) return null;
  if (session.queuedMessages?.length && isMonoSession(session.id)) return null;
  if (block.notSent) {
    const { resend } = block.notSent;
    return resend ? { ...resend, attachments } : null;
  }
  const after = session.blocks.slice(session.blocks.indexOf(block) + 1);
  if (after.some(isReply) || !after.some((entry) => entry.notice === "error"))
    return null;
  // These turns sent more than the chat shows, so their text alone is not
  // the message.
  if (block.noteCard || block.secondOpinion || block.ciContext) return null;
  const recall = lastTurnRecall(session);
  if (!recall) return null;
  return { ...recall, ...(block.intent ? { intent: block.intent } : {}) };
}

/** Takes the failed turn and its error out, so the new try replaces it. */
export function withoutFailedTurn(blocks: Block[], blockId: string): Block[] {
  const index = blocks.findIndex((block) => block.id === blockId);
  if (index < 0) return blocks;
  return blocks.filter(
    (block, at) => at < index || (at > index && block.notice !== "error"),
  );
}

export type UnsentNotice = {
  session: Session;
  blockId: string;
  text: string;
  reason: string;
  canResend: boolean;
};

/** Unsent messages in chats the user is not looking at right now. */
export function unsentNotices(
  sessions: Session[],
  activeTabId: string,
  tabs: WorkspaceTab[],
): UnsentNotice[] {
  const notices: UnsentNotice[] = [];
  for (const session of sessions) {
    if (session.orchestrationLeadId) continue;
    const block = unsentTurn(session);
    if (!block || block.notSent.dismissed) continue;
    if (pendingApprovalForSession(session)) continue;
    if (isSessionConversationFocused(session.id, activeTabId, tabs, true))
      continue;
    notices.push({
      session,
      blockId: block.id,
      text: block.text,
      reason: block.notSent.reason,
      canResend: !!resendPlan(session),
    });
  }
  return notices;
}

export function dismissUnsent(session: Session, blockId: string): Session {
  return {
    ...session,
    blocks: session.blocks.map((block) =>
      block.id === blockId && block.notSent
        ? { ...block, notSent: { ...block.notSent, dismissed: true as const } }
        : block,
    ),
  };
}
