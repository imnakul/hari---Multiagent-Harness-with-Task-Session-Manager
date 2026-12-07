import type { ApprovalDecision } from "../../../integrations/harness";
import type { Attachment, Session } from "../../sessions/model/session";
import type { UserQuestionReply } from "../../sessions/model/userQuestion";
import { displayAttachments } from "../../sessions/model/attachments";
import { listSakhas, sakhaLook, sakhaState, type SakhaStatus } from "./sakha";
import { pixelLayers } from "../../projects/model/pixelMascots";

export const FLOATING_SAKHA_CHANGED = "sakha_chat_changed";
export const FLOATING_SAKHA_REQUEST = "sakha_chat_request";
export type FloatingSakhaEntry = {
  id: string;
  name: string;
  mascot: string;
  color: string;
  sessionId: string | null;
  status: SakhaStatus;
};
export type FloatingSakhaView = {
  sakhas: FloatingSakhaEntry[];
  sakhaId: string | null;
  session: Session | null;
  error: string | null;
};
export type FloatingSakhaAction =
  | { kind: "open" }
  | { kind: "submit"; text: string; attachments: Attachment[] }
  | { kind: "stop" }
  | { kind: "create" }
  | { kind: "approval"; requestId: number; decision: ApprovalDecision }
  | { kind: "question"; requestId: number; reply: UserQuestionReply }
  | { kind: "questionInteraction"; requestId: number }
  | { kind: "reveal" }
  | { kind: "openFile"; path: string }
  | { kind: "openArtifact"; id: string }
  | { kind: "resume" };
export type FloatingSakhaRequest = {
  id: number;
  sakhaId: string;
  action: FloatingSakhaAction;
};

export function floatingSakhaRoster(
  enabled: boolean,
  sessions: readonly Session[] = [],
): FloatingSakhaEntry[] {
  return enabled
    ? listSakhas().map((sakha) => {
        const session = sessions.find((s) => s.id === sakha.sessionId);
        return {
          id: sakha.id,
          ...sakhaLook(sakha),
          sessionId: sakha.sessionId ?? null,
          status: session ? sakhaState(session).status : "idle",
        };
      })
    : [];
}

/** Draw the same portraits in AppKit without a second set of mascot assets. */
export function floatingSakhaMenuMascots(sakhas: FloatingSakhaEntry[]) {
  return sakhas.map((sakha) => {
    const { body, open } = pixelLayers(sakha.mascot, sakha.color);
    return { sakhaId: sakha.id, rects: [...body, ...open] };
  });
}

/** Blob URLs belong to their webview; send attachment bytes/paths instead. */
export function floatingSakhaSession(session: Session): Session {
  return {
    ...session,
    blocks: session.blocks.map((block) =>
      block.attachments?.length
        ? { ...block, attachments: floatingSakhaAttachments(block.attachments) }
        : block,
    ),
    queuedMessages: session.queuedMessages?.map((message) => ({
      ...message,
      attachments: floatingSakhaAttachments(message.attachments),
    })),
  };
}

export function floatingSakhaAttachments(
  attachments: Attachment[],
): Attachment[] {
  return displayAttachments(attachments).map(
    ({ previewUrl: _preview, ...file }) => file,
  );
}

export type FloatingSakhaHost = {
  open(sakhaId: string): Promise<Session | undefined>;
  submit(
    sessionId: string,
    text: string,
    attachments: Attachment[],
  ): boolean | void;
  stop(sessionId: string): void;
  approval(
    sessionId: string,
    requestId: number,
    decision: ApprovalDecision,
  ): void;
  question(
    sessionId: string,
    requestId: number,
    reply: UserQuestionReply,
  ): void;
  questionInteraction(sessionId: string, requestId: number): void;
  reveal(sakhaId: string): Promise<void>;
  openFile(path: string): void | Promise<void>;
  openArtifact?(sakhaId: string, id: string): void | Promise<void>;
  resume(sessionId: string): void;
  /** Add a Sakha and show it in place of the chat that asked. */
  create?(fromSakhaId: string): Promise<void>;
};

/** Preparation may await disk; recheck the receipt before mutating a session. */
export async function deliverFloatingSakhaRequest(
  request: FloatingSakhaRequest,
  host: FloatingSakhaHost,
  accept: () => Promise<boolean>,
): Promise<Session | undefined> {
  const session = await host.open(request.sakhaId);
  if (!session) throw new Error("That Sakha is no longer available.");
  if (!(await accept())) return undefined;
  const action = request.action;
  switch (action.kind) {
    case "open":
      break;
    case "submit":
      if (host.submit(session.id, action.text, action.attachments) === false)
        throw new Error(
          "The message could not be sent. Try again in a moment.",
        );
      break;
    case "stop":
      host.stop(session.id);
      break;
    case "approval":
      host.approval(session.id, action.requestId, action.decision);
      break;
    case "question":
      host.question(session.id, action.requestId, action.reply);
      break;
    case "questionInteraction":
      host.questionInteraction(session.id, action.requestId);
      break;
    case "reveal":
      await host.reveal(request.sakhaId);
      break;
    case "openFile":
      await host.openFile(action.path);
      break;
    case "openArtifact":
      if (!host.openArtifact) throw new Error("Artifacts are unavailable.");
      await host.openArtifact(request.sakhaId, action.id);
      break;
    case "resume":
      host.resume(session.id);
      break;
    case "create":
      if (!host.create) throw new Error("New Sakhas are unavailable here.");
      await host.create(request.sakhaId);
      break;
    default:
      throw new Error("Unknown chat action.");
  }
  return session;
}
