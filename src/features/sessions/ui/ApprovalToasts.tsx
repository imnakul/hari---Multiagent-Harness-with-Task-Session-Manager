import { CircleAlert } from "../../../shared/ui/icons";
import { useState } from "react";
import { createPortal } from "react-dom";
import { allowsProjectNotification } from "../../notifications/model/notificationPreferences";
import { knownNotificationProject } from "../../notifications/model/notificationProjects";
import { useProjectNotificationPreferences } from "../../notifications/hooks/useProjectNotificationPreferences";
import type {
  ApprovalDecision,
  ApprovalScope,
} from "../../../integrations/harness";
import type { PendingApprovalNotice } from "../../notifications/model/approvalToast";
import type { UnsentNotice } from "../model/unsentMessage";
import { LAYER, TOAST_TOP } from "../../../shared/lib/layers";
import {
  HARNESS_TITLE,
  sessionDisplayTitle,
  type Session,
} from "../model/session";
import { HarnessIcon } from "./HarnessIcon";

type Notice = PendingApprovalNotice & { session: Session };

type Props = {
  notices: Notice[];
  /** Fork (L-584): messages that never reached their provider. */
  unsent?: UnsentNotice[];
  onResend?: (sessionId: string) => void;
  onDismissUnsent?: (sessionId: string, blockId: string) => void;
  topOffset?: number;
  onFocusSession: (sessionId: string) => void;
  onApproval: (
    sessionId: string,
    requestId: number,
    decision: ApprovalDecision,
    scope?: ApprovalScope,
  ) => void;
};

export function ApprovalToasts({
  notices,
  onFocusSession,
  onApproval,
  unsent = [],
  onResend,
  onDismissUnsent,
  topOffset = TOAST_TOP,
}: Props) {
  useProjectNotificationPreferences();
  if (notices.length === 0 && unsent.length === 0) return null;

  return createPortal(
    <div
      aria-live="polite"
      style={{ zIndex: LAYER.toast, top: topOffset }}
      className="pointer-events-none fixed right-3 flex w-[min(360px,calc(100vw-24px))] flex-col gap-2"
    >
      {notices.map((notice) => (
        <ProjectApprovalToast
          key={`${notice.sessionId}:${notice.kind}:${notice.requestId}`}
          notice={notice}
          onFocusSession={onFocusSession}
          onApproval={onApproval}
        />
      ))}
      {unsent.map((notice) => (
        <UnsentToastCard
          key={notice.blockId}
          notice={notice}
          onFocusSession={onFocusSession}
          onResend={onResend}
          onDismiss={onDismissUnsent}
        />
      ))}
    </div>,
    document.body,
  );
}

const SECONDARY_BUTTON =
  "min-w-16 flex-1 rounded-md bg-content/10 px-2.5 py-1 text-[11px] font-medium text-content/85 hover:bg-content/20";

/**
 * Fork (L-584): stays until the message is sent again, the chat is opened or
 * it is dismissed. Muting a project does not hide it: the work never started.
 */
function UnsentToastCard({
  notice,
  onFocusSession,
  onResend,
  onDismiss,
}: {
  notice: UnsentNotice;
  onFocusSession: Props["onFocusSession"];
  onResend: Props["onResend"];
  onDismiss: Props["onDismissUnsent"];
}) {
  const { session } = notice;
  return (
    <article
      className="approval-toast pointer-events-auto overflow-hidden rounded-xl border border-content/20 border-dashed bg-content/10 shadow-xl backdrop-blur-xl"
      role="alert"
    >
      <div className="flex w-full flex-col gap-2 px-3.5 py-3">
        <span className="flex items-center gap-2">
          <HarnessIcon harness={session.harness} className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-snug text-content">
            {sessionDisplayTitle(session.title, session.harness)}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[11px] text-red-400">
            <CircleAlert className="size-3.5" strokeWidth={1.75} />
            <span>Not sent</span>
          </span>
        </span>
        {notice.text.trim() ? (
          <span className="line-clamp-2 break-words text-[12px] leading-relaxed text-content/70">
            {notice.text}
          </span>
        ) : null}
        <span className="line-clamp-2 text-[11px] text-content/50">
          {notice.reason}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-stroke px-3.5 py-2.5">
        {notice.canResend && onResend ? (
          <button
            type="button"
            className="min-w-16 flex-1 rounded-md bg-content px-2.5 py-1 text-[11px] font-medium text-background-base hover:bg-content/80"
            onClick={() => onResend(session.id)}
          >
            Resend
          </button>
        ) : null}
        <button
          type="button"
          className={SECONDARY_BUTTON}
          onClick={() => onFocusSession(session.id)}
        >
          Open chat
        </button>
        {onDismiss ? (
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => onDismiss(session.id, notice.blockId)}
          >
            Dismiss
          </button>
        ) : null}
      </div>
    </article>
  );
}

function ProjectApprovalToast(props: {
  notice: Notice;
  onFocusSession: Props["onFocusSession"];
  onApproval: Props["onApproval"];
}) {
  const path = props.notice.session.cwd;
  // The keyed gate stays mounted even while hidden. Resuming notifications
  // must not turn a pending request into a new popup.
  const [occurredAt] = useState(Date.now);
  const project = knownNotificationProject(path);

  if (
    !project ||
    !allowsProjectNotification({
      projectId: project.id,
      category: "agentInput",
      occurredAt,
    })
  )
    return null;
  return <ApprovalToastCard {...props} />;
}

function ApprovalToastCard({
  notice,
  onFocusSession,
  onApproval,
}: {
  notice: Notice;
  onFocusSession: (sessionId: string) => void;
  onApproval: Props["onApproval"];
}) {
  const { session, label, requestId } = notice;
  const title = sessionDisplayTitle(session.title, session.harness);
  const harness = HARNESS_TITLE[session.harness];

  const openSession = () => onFocusSession(session.id);

  return (
    <article
      className="approval-toast pointer-events-auto overflow-hidden rounded-xl border border-content/20 border-dashed bg-content/10 shadow-xl backdrop-blur-xl"
      role="status"
    >
      <button
        type="button"
        onClick={openSession}
        className="flex w-full flex-col gap-2 px-3.5 py-3 text-left hover:bg-content/5"
      >
        <span className="flex items-center gap-2">
          <HarnessIcon harness={session.harness} className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-snug text-content">
            {title}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[11px] text-amber-400">
            <CircleAlert className="size-3.5" strokeWidth={1.75} />
            <span>{notice.kind === "question" ? "Question" : "Approval"}</span>
          </span>
        </span>
        <span className="line-clamp-3 text-[12px] leading-relaxed text-content/70">
          {label}
        </span>
        <span className="text-[11px] text-content/40">{harness}</span>
      </button>
      {notice.kind === "question" ? null : (
        <div className="flex flex-wrap gap-2 border-t border-stroke px-3.5 py-2.5">
          <button
            type="button"
            className="min-w-16 flex-1 rounded-md bg-content px-2.5 py-1 text-[11px] font-medium text-background-base hover:bg-content/80 max-[319px]:basis-[calc(50%_-_0.25rem)]"
            onClick={() => onApproval(session.id, requestId, "allow")}
          >
            Allow once
          </button>
          {notice.sessionScopeHint && !notice.serverScope ? (
            <button
              type="button"
              title={notice.sessionScopeHint}
              aria-description={notice.sessionScopeHint}
              className="min-w-32 flex-1 rounded-md bg-content/10 px-2.5 py-1 text-[11px] font-medium text-content/85 hover:bg-content/20 max-[319px]:basis-[calc(50%_-_0.25rem)]"
              onClick={() =>
                onApproval(session.id, requestId, "allow", "session")
              }
            >
              Allow for this chat
            </button>
          ) : null}
          {notice.serverScope ? (
            <button
              type="button"
              title={notice.serverScope.hint}
              aria-description={notice.serverScope.hint}
              className="min-w-36 flex-1 rounded-md bg-content/10 px-2.5 py-1 text-[11px] font-medium text-content/85 hover:bg-content/20 max-[319px]:basis-[calc(50%_-_0.25rem)]"
              onClick={() =>
                onApproval(session.id, requestId, "allow", "server")
              }
            >
              Always for chat
            </button>
          ) : null}
          <button
            type="button"
            className="min-w-16 flex-1 rounded-md bg-content/10 px-2.5 py-1 text-[11px] font-medium text-content/70 hover:bg-content/20 max-[319px]:basis-[calc(50%_-_0.25rem)]"
            onClick={() => onApproval(session.id, requestId, "deny")}
          >
            Deny
          </button>
        </div>
      )}
    </article>
  );
}
