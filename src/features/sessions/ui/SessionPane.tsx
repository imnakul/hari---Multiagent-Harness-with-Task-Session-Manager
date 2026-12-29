import { WorkInPicker } from "../../provider-sessions/ui/WorkInPicker";
import { continueEstimate, type ContinueChoice } from "../model/continueCard";
import {
  selectedProviderAccountId,
  supportsProviderAccounts,
} from "../../providers/model/providerAccounts";
import {
  canContinueOnAccount,
  continueAccountTargets,
} from "../../providers/model/continueOnAccount";
import type { RemoteControlControls } from "../../provider-sessions/ui/RemoteControlButton";
import { editableSessionTodo } from "../../session-board/sessionTodos";
import { composeSessionTodo } from "../../session-board/ui/SessionManagerCapture";
import {
  GripVertical,
  PanelRight,
  Terminal,
  X,
} from "../../../shared/ui/icons";
import { BrowserPanelButton } from "../../browser/ui/BrowserPanelButton";
import { useSessionSnapshot } from "../model/sessionStateStore";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Composer } from "./Composer";
import { MonoModelPicker } from "./MonoModelPicker";
import { isInteractiveClaudeSession } from "../model/steerSupport";
import { stopInteractiveBackgroundTask } from "../../../integrations/harness/providers/claude/claudeInteractive";
import type { Worktree } from "../../source-control/model/worktrees";
import {
  orchestrationCheckoutCwd,
  orchestrator,
  sameCheckout,
} from "../../orchestration/model/orchestration";
import { DiscussionEmpty } from "./DiscussionEmpty";
import { LinkedWorkItemUpdateNotice } from "../../inbox/ui/LinkedWorkItemUpdateNotice";
import { SessionReview } from "./SessionReview";
import { sessionEditPaths } from "../model/checkpointEdits";
import { PromptOutline } from "./PromptOutline";
import {
  latestTurnProcessedUsage,
  sessionProcessedUsage,
} from "../model/tokenAccounting";
import {
  canCompactHarnessContext,
  canSteerHarness,
  type ApprovalDecision,
  type ApprovalScope,
  type McpFormReply,
  type UserQuestionReply,
} from "../../../integrations/harness";
import {
  isLocalProject,
  looksLikeProject,
  sameProjectPath,
  type RecentProject,
} from "../../projects/model/recents";
import {
  sessionDisplayTitle,
  sessionDraftBlock,
  sessionWorkCwd,
  type Attachment,
  type Block,
  type HarnessId,
  type LinkedWorkItem,
  type ModelTarget,
  type PlanBuildTarget,
  type RuntimeMode,
  type Session,
  type WorkspaceMode,
  type ComposerTurnOptions,
} from "../model/session";
import { sessionHasBtwThreads, supportsBtwHarness } from "../model/btw";
import { BtwSheet, useBtwConversation } from "./BtwSheet";
import { AgentTranscript } from "./AgentTranscript";
import { PooledTranscript, type TranscriptPool } from "./TranscriptPool";
import { TranscriptFind } from "./TranscriptFind";
import {
  TranscriptJumpToBottom,
  useTranscriptJumpVisibility,
} from "./TranscriptJumpToBottom";
import {
  clearTranscriptJump,
  peekTranscriptJump,
  subscribeTranscriptJump,
} from "../model/transcriptJump";
import { EmptySession } from "./EmptySession";
import { SessionProviderStrip } from "../../provider-sessions/ui/SessionProviderStrip";
import {
  useCloudLaunch,
  type CloudLaunchOutcome,
} from "../../provider-sessions/ui/useCloudLaunch";
import { useVisualDefault, type VisualMode } from "../../visual/model/visualAnswers";
import { visualModeInThread, visualThreadStarted } from "../model/operatorCommand";
import { useNativeHistory } from "../../provider-sessions/ui/useNativeHistory";
import { isHistoryBlock } from "../../provider-sessions/model/history";
import { canHarnessRemoteControl } from "../../../integrations/harness/core/registry";
import {
  monoForSession,
  monoLook,
  monosSnapshot,
  subscribeMonos,
} from "../../monos/model/mono";
import { MonoHeader } from "../../monos/ui/MonoHeader";
import { MonoComposer } from "../../monos/ui/MonoComposer";
import type { LaunchedSessionView } from "../../monos/model/monoSpawnedSessions";
import {
  ModelControlPills,
  type ModelSwitchChoice,
} from "./ModelPicker";
import { ContextMeter } from "./ContextMeter";
import { UsageChips } from "../../../app/shell/UsageFooter";
import type { RateLimitProvider } from "../../providers/model/rateLimits";
import { MonoUsageLimitNotice } from "../../monos/ui/MonoUsageLimitNotice";
import { QuestionForm } from "./QuestionForm";
import {
  monoMessageDeliveries,
  monoPendingTranscriptBlocks,
  visibleMonoCompletionMessages,
} from "../../monos/model/monoMessaging";
import { MessageQueue } from "./MessageQueue";
import { useMonoTranscript } from "../../monos/hooks/useMonoTranscript";
import { MONO_PAGE_TURNS } from "../data/sessionStore";
import { useComposerDockMotion } from "./useComposerDockMotion";
import { MOD, SHIFT } from "../../../platform/tauri/platform";
import {
  acknowledgeQuoteRequest,
  ADD_TO_CHAT_EVENT,
  type AddToChatRequest,
  type QuoteRequest,
} from "../model/quoteDraft";
import { createTask } from "../../tasks";
import { createNote, noteTitle } from "../../notes";
import {
  loadNotesEnabled,
  subscribeNotesEnabled,
} from "../../settings/model/settings";
import {
  getComposerDraft,
  setComposerDraft,
  setComposerPendingInput,
} from "../model/draftCache";
import { resolveModel } from "../model/models";
import { isAstraModel } from "../model/astraWelcome";
import { isOpus55Model } from "../model/opusWelcome";
import { AstraWelcome } from "./AstraWelcome";
import { OpusWelcome } from "./OpusWelcome";
import { projectKey, projectName } from "../../../shared/lib/paths";
import {
  loadTabGroupColors,
  loadTabGroupCustomColors,
  resolveTabGroupColor,
} from "../../workspace/model/tabGroups";
import { useLookExperiment } from "../../settings/model/lookExperimentFlags";
import { useCentreShift } from "./useCentreShift";
import { useTurnMood } from "./useTurnMood";
import { canEditLastTurn, lastTurnRecall } from "../model/editLastTurn";
import { resendPlan } from "../model/unsentMessage";
import {
  loadProjectChatBackgroundSettings,
  projectChatBackgroundImageRevision,
  projectChatBackgroundRevision,
  subscribeProjectChatBackground,
} from "../../projects/model/projectChatBackground";
import { useProjectBackgroundEffect } from "../../projects/ui/useProjectBackgroundEffect";
import { monoChatBackground } from "../../monos/model/monoBackground";
import { GradientBlurBackground } from "../../settings/ui/GradientBlurBackground";
import {
  loadChatBackgroundPath,
  loadNewThreadBackgroundEffect,
  subscribeChatBackgroundPath,
} from "../../settings/model/appearance";
import type { SessionFolderTarget } from "../model/sessionFolders";
import { markLinkedSessionUpdateSeen } from "../../inbox/model/linkedSessionSeen";
import { type ReviewIssue } from "../../inbox/model/githubTasks";
import { RemoteSession } from "../../connections/ui/RemoteSession";
import { isRemoteProjectPath } from "../../projects/model/recents";
import type { HostSession } from "../../connections/model/protocol";
import { sessionOverviewReturnMs } from "../../settings/model/settings";
import { loadSessionMetadataFor } from "../model/sessionMetadata";
import { recordSessionSeen, sessionLastSeen } from "../model/sessionLastSeen";
import { useSessionOverviewReturn } from "./useSessionMetadata";
import { loadTasks } from "../../tasks/tasks";
import { openTaskChoices } from "../../tasks/sessionTasks";
import { PinnedStrip } from "./PinnedStrip";
import { GO_ON_DEFAULT_CAP, type GoOnRun } from "../../tasks/goOn";
import { AsideLinkBar } from "../../aside-link/ui/AsideLinkBar";
import { messageLine, SessionPanelDock, useSessionPanelView } from "./SessionPanel";
import {
  addBookmark,
  addBlockBookmark,
  pinnedBookmarks,
  setBookmarkPinned,
  type SessionBlockKind,
  openSessionOverview,
  removeBookmark,
  saveSessionPanelView,
  sessionPanelSnapshot,
  subscribeSessionPanel,
  toggleSessionPanel,
  updateSessionPanel,
} from "../model/sessionPanel";

function ignoreCloudOutcome(): void {}

export type SessionPaneProps = {
  session: Session;
  workspaceSwitchingSessionId?: string;
  reviewUndoLocked?: boolean;
  visible: boolean;
  focused: boolean;
  addToChatTarget?: boolean;
  inSplit: boolean;
  composerFocused: boolean;
  composerFocusToken?: number;
  onShowMonoActivity?: (
    sessionId: string,
    turnId: string,
    blocks: Block[],
  ) => void;
  monoActivityTurnId?: string;
  onShowMonoSessions?: (sessionId: string, turnId: string, blocks: Block[]) => void;
  monoSessionsTurnId?: string;
  /** Open a session a Mono's turn launched, in the Mono's sidebar. */
  onOpenMonoSession?: (
    sessionId: string,
    turnId: string,
    blocks: Block[],
    launchedId: string,
  ) => void;
  /** Live status of the sessions this Mono launched, by id. */
  monoLaunchedSessions?: ReadonlyMap<string, LaunchedSessionView>;
  /** The launched session open in the Mono's sidebar. */
  openMonoSessionId?: string;
  /** Shows plan usage by a Mono's composer; off where a footer shows it. */
  monoComposerUsage?: boolean;
  /**
   * Fork (L-233): the composer's Terminal button shows or hides the project
   * terminal of this chat's project.
   */
  onToggleChatTerminal?: (sessionId: string) => void;
  /** The project whose terminal is showing, if any. */
  terminalOpenProject?: string;
  recents: RecentProject[];
  hideProjectPicker?: boolean;
  onFocus: (sessionId: string) => void;
  onClose: (sessionId: string) => void;
  onCwdChange: (sessionId: string, cwd: string) => void;
  onBranchChange: (sessionId: string) => void;
  onWorktreeChange?: (sessionId: string, tree: Worktree) => Promise<void>;
  onRemoteSnapshot?: (shellId: string, snapshot?: HostSession) => void;
  onWorkspaceModeChange: (
    sessionId: string,
    mode: WorkspaceMode,
    base?: string,
  ) => void;
  onWorktreeBaseChange: (sessionId: string, base: string) => void;
  onManageWorktrees?: () => void;
  /** Fork (L-385): opens the sidebar's Changes tab. */
  onShowChanges?: () => void;
  onModelChange: (
    sessionId: string,
    harness: HarnessId,
    model: string,
    switchChoice?: ModelSwitchChoice,
  ) => void;
  onModelSettingsChange: (
    sessionId: string,
    settings: Record<string, string>,
  ) => void;
  onRuntimeModeChange: (sessionId: string, mode: RuntimeMode) => void;
  onSubmit: (
    sessionId: string,
    text: string,
    attachments: Attachment[],
    options?: ComposerTurnOptions,
  ) => boolean | void;
  onSaveDraft: (
    sessionId: string,
    text: string,
    attachments: Attachment[],
  ) => boolean | void;
  onRemoveDraft: (sessionId: string, draftBlockId: string) => boolean | void;
  /** Fork (L-584): sends the latest message again after it failed. */
  onResendTurn?: (sessionId: string) => void;
  /** Edit an unsent draft session in the Edit Draft composer. */
  onEditDraft?: (sessionId: string) => void;
  onStop: (sessionId: string) => void;
  onCompactContext: (sessionId: string) => boolean;
  onPlaceSessionInFolder: (
    sessionId: string,
    target: SessionFolderTarget,
  ) => void;
  onDeleteQueuedMessage: (sessionId: string, messageId: string) => void;
  onEditQueuedMessage: (
    sessionId: string,
    messageId: string,
    text: string,
    attachments?: Attachment[],
  ) => void;
  onQueuedMessageEditingChange: (sessionId: string, messageId?: string) => void;
  onSteerQueuedMessage: (sessionId: string, messageId: string) => void;
  onResumeQueue: (sessionId: string) => void;
  onUsageLimitResume: (sessionId: string) => void;
  onUsageLimitResumeAtReset: (sessionId: string, enabled: boolean) => void;
  onUsageLimitDismiss: (sessionId: string) => void;
  onUsageLimitAccountChange?: (sessionId: string, accountId: string) => void;
  /** Model picker account choice (fork, L-96). */
  onProviderAccountChange?: (sessionId: string, accountId: string) => void;
  onContinueOnAccount?: (sessionId: string, accountId: string) => Promise<void>;
  onInboxCardDismiss?: (sessionId: string) => void;
  onLinkedWorkItemUpdateCardDismiss?: (sessionId: string) => void;
  onNoteCardDismiss?: (sessionId: string) => void;
  onOpenArtifact?: (sessionId: string, id: string) => void;
  onHandoffCardDismiss?: (sessionId: string) => void;
  /** Continue mode (L-189): stop waiting for the helper and use the Quick card. */
  onUseQuickCard?: (sessionId: string) => void;
  onOpenLinkedWorkItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => Promise<boolean>;
  onDeleteSession?: (sessionId: string) => Promise<boolean>;
  onApproval: (
    sessionId: string,
    requestId: number,
    decision: ApprovalDecision,
    scope?: ApprovalScope,
  ) => void;
  onReviewFix?: (sessionId: string, issue: ReviewIssue) => void;
  onQuestionReply: (
    sessionId: string,
    requestId: number,
    reply: UserQuestionReply,
  ) => void;
  onFormReply: (
    sessionId: string,
    requestId: number,
    reply: McpFormReply,
  ) => void;
  onQuestionInteraction?: (sessionId: string, requestId: number) => void;
  onOpenFile: (path: string) => void;
  onOpenDiff: (
    path?: string,
    session?: { sessionId: string; cwd: string },
  ) => void;
  /** Offer committing a settled turn's changes from its review card. */
  onCommitChanges?: (session: { sessionId: string; cwd: string }) => void;
  onOpenPlan: (sessionId: string, blockId: string) => void;
  onBuildPlan: (
    sessionId: string,
    blockId: string,
    target?: PlanBuildTarget,
  ) => void;
  onSecondOpinion?: (
    sessionId: string,
    target: ModelTarget,
    turn: Block[],
  ) => void;
  onBranch?: (sessionId: string, turn: Block[]) => void;
  onSidechat?: (sessionId: string, turn: Block[]) => void;

  onHandoff?: (sessionId: string, target: ModelTarget, turn: Block[]) => void;
  onContinue?: (sessionId: string, choice: ContinueChoice, turn: Block[]) => void;
  onBtwSubmit?: (
    sessionId: string,
    turn: Block[],
    threadId: string,
    messageId: string,
    text: string,
    model?: string,
    modelSettings?: Record<string, string>,
  ) => boolean | void;
  onBtwRetry?: (sessionId: string, turn: Block[], threadId: string) => void;
  onBtwDelete?: (sessionId: string, turn: Block[], threadId: string) => void;
  onBtwStop?: (sessionId: string, turn: Block[], threadId: string) => void;
  onBtwModelChange?: (
    sessionId: string,
    turn: Block[],
    threadId: string,
    model: string,
    modelSettings: Record<string, string>,
  ) => void;
  onNewTerminal: (sessionId: string) => void;
  /** Saved per-chat Claude Remote Control choices. */
  remoteControlDesired?: ReadonlySet<string>;
  onRemoteControlChange?: (sessionId: string, enabled: boolean) => void;
  onOperatorDisable?: (sessionId: string) => void;
  /** Fork (L-437): switches Tasks mode for a chat. */
  onTasksToggle?: (sessionId: string, enabled: boolean) => void;
  /** Fork (L-478): switches Visual answers for a chat. */
  onVisualMode?: (sessionId: string, mode: VisualMode) => void;
  /** Fork (L-439): saves a draft as a task of this chat; true when it was saved. */
  onSendAsTask?: (
    sessionId: string,
    input: { text: string; attachments: Attachment[]; parentTaskId?: string },
  ) => Promise<boolean>;
  /** Fork (L-440): Go on runs and caps per chat, and their handlers. */
  goOnRuns?: Readonly<Record<string, GoOnRun>>;
  goOnCaps?: Readonly<Record<string, number>>;
  onGoOnToggle?: (sessionId: string, enabled: boolean) => void;
  onGoOnCap?: (sessionId: string, cap: number) => void;
  /** A Cloud launch from this session's composer started a task (or could not save its record). */
  onCloudLaunchOutcome?: (outcome: CloudLaunchOutcome) => void;

  onPaneDragStart?: (event: ReactPointerEvent<HTMLElement>) => void;
  /** Keeps this transcript mounted after the pane closes. */
  transcriptPool?: TranscriptPool;
};

type Props = SessionPaneProps & {
  /** The session runtime is on another machine. */
  remoteSession?: boolean;
  remoteFeatures?: { attachments: boolean; plan: boolean; draft: boolean };
  /** An opened host conversation whose transcript has not arrived yet. */
  remoteSessionLoading?: boolean;
  remoteSessionStarted?: boolean;
  allowedModelHarnesses?: readonly HarnessId[];
};

export const SessionPane = memo(function SessionPane(input: SessionPaneProps) {
  const session = useSessionSnapshot(input.session, input.visible);
  const props = session === input.session ? input : { ...input, session };
  // Sessions in a project on another machine render this same pane, backed by
  // the host instead of this computer's session runtime.
  if (isRemoteProjectPath(props.session.cwd))
    return (
      <RemoteSession
        shell={props.session}
        visible={props.visible}
        onSnapshot={props.onRemoteSnapshot}
        onOpenFile={props.onOpenFile}
        onOpenDiff={props.onOpenDiff}
        onOpenPlan={props.onOpenPlan}
        render={(remote) => <LocalSessionPane {...props} {...remote} />}
      />
    );
  return <LocalSessionPane {...props} />;
});

const LocalSessionPane = memo(function LocalSessionPane({
  remoteSession = false,
  remoteFeatures,
  remoteSessionLoading = false,
  remoteSessionStarted = false,
  allowedModelHarnesses,
  session,
  workspaceSwitchingSessionId,
  reviewUndoLocked = false,
  visible,
  focused,
  addToChatTarget = focused,
  inSplit,
  composerFocused,
  composerFocusToken,
  recents,
  hideProjectPicker,
  onFocus,
  onClose,
  onCwdChange,
  onBranchChange,
  onWorktreeChange,
  onWorkspaceModeChange,
  onWorktreeBaseChange,
  onManageWorktrees,
  onShowChanges,
  onModelChange,
  onModelSettingsChange,
  onRuntimeModeChange,
  onSaveDraft,
  onRemoveDraft,
  onResendTurn,
  onEditDraft,
  onSubmit,
  onStop,
  onCompactContext,
  onPlaceSessionInFolder,
  onDeleteQueuedMessage,
  onEditQueuedMessage,
  onQueuedMessageEditingChange,
  onSteerQueuedMessage,
  onResumeQueue,
  onUsageLimitResume,
  onUsageLimitResumeAtReset,
  onUsageLimitDismiss,
  onUsageLimitAccountChange,
  onProviderAccountChange,
  onContinueOnAccount,
  onInboxCardDismiss,
  onLinkedWorkItemUpdateCardDismiss,
  onNoteCardDismiss,
  onOpenArtifact,
  onHandoffCardDismiss,
  onUseQuickCard,
  onOpenLinkedWorkItem,
  onArchiveSession,
  onDeleteSession,
  onApproval,
  onReviewFix,
  onQuestionReply,
  onFormReply,
  onQuestionInteraction,
  onOpenFile,
  onOpenDiff,
  onCommitChanges,
  onShowMonoActivity,
  onShowMonoSessions,
  monoSessionsTurnId,
  monoActivityTurnId,
  onOpenMonoSession,
  monoLaunchedSessions,
  openMonoSessionId,
  monoComposerUsage = true,
  onToggleChatTerminal,
  terminalOpenProject,
  onOpenPlan,
  onBuildPlan,
  onSecondOpinion,
  onHandoff,
  onContinue,
  onBranch,
  onSidechat,
  onBtwSubmit,
  onBtwRetry,
  onBtwDelete,
  onBtwStop,
  onBtwModelChange,
  onNewTerminal,
  remoteControlDesired,
  onRemoteControlChange,
  onOperatorDisable,
  onTasksToggle,
  onVisualMode,
  onSendAsTask,
  goOnRuns,
  goOnCaps,
  onGoOnToggle,
  onGoOnCap,
  onCloudLaunchOutcome,
  onPaneDragStart,
  transcriptPool,
}: Props) {
  const orchestrationRuns = useSyncExternalStore(
    orchestrator.subscribe,
    orchestrator.snapshot,
    orchestrator.snapshot,
  );
  const managed = orchestrationRuns.some(
    (run) =>
      (run.status === "active" || run.status === "paused") &&
      sameCheckout(orchestrationCheckoutCwd(run), sessionWorkCwd(session)),
  );
  const title = sessionDisplayTitle(session.title, session.harness);
  // Earlier provider history is display-only: it makes the pane a transcript,
  // but it is never part of `session.blocks` (not saved, sent or counted).
  const representedNativeIds = useMemo(
    () =>
      new Set(
        session.blocks.flatMap((block) =>
          block.externalTurnId
            ? [block.providerMessageId ?? block.externalTurnId]
            : [],
        ),
      ),
    [session.blocks],
  );
  const history = useNativeHistory({
    sessionId: session.id,
    harness: session.harness,
    providerAccountId: session.providerAccountId,
    enabled:
      visible &&
      !remoteSession &&
      !session.inboxAsk &&
      !monoForSession(session.id),
    representedNativeIds,
    localBlocks: session.blocks,
    cutoffMs: session.blocks.find(
      (block) => block.role === "user" && block.startedAt !== undefined,
    )?.startedAt,
  });
  const isEmpty = session.blocks.length === 0 && history.blocks.length === 0;
  const recallLastTurnRef = useRef<(() => void) | null>(null);
  const remote = remoteSession;
  const cloudLaunch = useCloudLaunch({
    draftId: session.id,
    harness: session.harness,
    cwd: session.cwd,
    providerAccountId: session.providerAccountId,
    blocksCount: session.blocks.length,
    inboxAsk: !!session.inboxAsk,
    remote: remoteSession,
    nativeResume: !!session.providerSessionId || !!session.sidechat,
    disabledReason:
      session.workspaceMode === "worktree" ||
      !!session.worktreeCwd ||
      session.worktreeRemoved
        ? "Switch to Current checkout before starting a cloud task. Local worktree choices are not cloud environments."
        : undefined,
    onOutcome: onCloudLaunchOutcome ?? ignoreCloudOutcome,
  });
  const showRemoteControl =
    !remote &&
    !!onRemoteControlChange &&
    session.harness === "claude" &&
    session.modelSettings?.claudeExecution !== "interactive" &&
    !session.inboxAsk &&
    !session.worktreeRemoved &&
    canHarnessRemoteControl("claude");
  // Remote Control lives in the composer's "Work in" (not the top strip).
  const remoteControlControls: RemoteControlControls | undefined =
    showRemoteControl
      ? {
          desired: remoteControlDesired?.has(session.id) ?? false,
          status: session.remoteControlStatus,
          url: session.remoteControlUrl,
          message: session.remoteControlMessage,
          onChange: (enabled) => onRemoteControlChange?.(session.id, enabled),
        }
      : undefined;
  const historyNotice =
    !remote &&
    history.state.status !== "none" &&
    history.state.status !== "loading"
      ? history.state
      : undefined;
  const editLastTurnSupported =
    !remote && !monoForSession(session.id) && canEditLastTurn(session);
  const editedPaths = useMemo(
    () => (session.busy ? undefined : sessionEditPaths(session.blocks)),
    [session.blocks, session.busy],
  );
  const messageDeliveries = useMemo(
    () => monoMessageDeliveries(session),
    [session.queuedMessages, session.queueStatus],
  );

  const turnRecall = editLastTurnSupported ? lastTurnRecall(session) : null;
  const canResend = useMemo(
    () => !remote && resendPlan(session) !== null,
    [remote, session],
  );
  const draftBlock = sessionDraftBlock(session);
  useSyncExternalStore(
    subscribeProjectChatBackground,
    projectChatBackgroundRevision,
    projectChatBackgroundRevision,
  );
  const globalBackgroundPath = useSyncExternalStore(
    subscribeChatBackgroundPath,
    loadChatBackgroundPath,
    loadChatBackgroundPath,
  );
  const globalBackgroundEffect = useSyncExternalStore(
    subscribeChatBackgroundPath,
    loadNewThreadBackgroundEffect,
    loadNewThreadBackgroundEffect,
  );
  // Renames, instructions and mascot picks re-render the agent's look.
  useSyncExternalStore(subscribeMonos, monosSnapshot);
  const mono = monoForSession(session.id);
  const visualDefault = useVisualDefault();
  const agent = mono ? monoLook(mono) : undefined;
  const paneRow = useRef<HTMLDivElement>(null);
  // Session overview (L-191, L-192): docked right; not for Monos, inbox asks or remote chats.
  const panelEnabled = !agent && !session.inboxAsk && !remote;
  const panelView = useSessionPanelView();
  // Coming back to a chat after the chosen wait opens the overview on its
  // Summary, once the chat has one (L-192; replaces the idle cover).
  const overviewReturnChoice = useSessionOverviewReturn();
  useEffect(() => {
    if (!visible) return;
    let left = false;
    const wait = sessionOverviewReturnMs(overviewReturnChoice);
    const seen = sessionLastSeen(session.id);
    if (panelEnabled && wait !== null && seen !== null && Date.now() - seen >= wait)
      // Loads the map first when the app has just started.
      void loadSessionMetadataFor(session.id)
        .then((metadata) => {
          if (!left && metadata?.notes.trim()) openSessionOverview();
        })
        .catch(() => undefined);
    const recordSeen = (): void => recordSessionSeen(session.id, Date.now());
    recordSeen();
    // Quitting the app with this chat open counts as leaving it.
    window.addEventListener("pagehide", recordSeen);
    return () => {
      left = true;
      window.removeEventListener("pagehide", recordSeen);
      recordSeen();
    };
    // Only arriving at the chat counts; a settings change mid-visit does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, session.id]);
  const subscribePanel = useCallback(
    (listener: () => void) =>
      panelEnabled ? subscribeSessionPanel(session.id, listener) : () => {},
    [panelEnabled, session.id],
  );
  const panelData = useSyncExternalStore(
    subscribePanel,
    () => sessionPanelSnapshot(session.id),
    () => sessionPanelSnapshot(session.id),
  ).data;
  // Whole-reply bookmarks only: a saved quote doesn't mark its reply as set.
  const bookmarkedBlockIds = useMemo(
    () =>
      new Set(
        panelData.bookmarks
          .filter((bookmark) => !bookmark.quote)
          .map((bookmark) => bookmark.blockId),
      ),
    [panelData.bookmarks],
  );
  const bookmarkTurn = useCallback(
    (turn: Block[]) => {
      const first = turn[0];
      if (!first) return;
      const ids = new Set(turn.map((block) => block.id));
      const marked = panelData.bookmarks.filter(
        (bookmark) => !bookmark.quote && ids.has(bookmark.blockId),
      );
      const saved = updateSessionPanel(session.id, (current) =>
        marked.length > 0
          ? marked.reduce((next, bookmark) => removeBookmark(next, bookmark.id), current)
          : addBookmark(current, first.id, messageLine(first), Date.now()),
      );
      saved.catch((error: unknown) => console.warn("Couldn't save the bookmark", error));
      if (marked.length === 0) saveSessionPanelView({ open: true, tab: "bookmarks" });
    },
    [panelData.bookmarks, session.id],
  );
  const pinnedItems = useMemo(() => pinnedBookmarks(panelData), [panelData]);
  const unpinBookmark = useCallback(
    (id: string) => {
      updateSessionPanel(session.id, (current) => setBookmarkPinned(current, id, false)).catch(
        (error: unknown) => console.warn("Couldn't unpin the bookmark", error),
      );
    },
    [session.id],
  );
  const bookmarkBlock = useCallback(
    async (kind: SessionBlockKind, content: string, blockId?: string) => {
      const title =
        kind === "image" ? "Image" : (content.trim().split(/\r?\n/, 1)[0] ?? "").slice(0, 80);
      const stored =
        kind === "image" ? (/\]\((.+)\)\s*$/.exec(content.trim())?.[1] ?? content) : content;
      await updateSessionPanel(session.id, (current) =>
        addBlockBookmark(current, blockId ?? "", kind, stored, title, Date.now()),
      );
      saveSessionPanelView({ open: true, tab: "bookmarks" });
    },
    [session.id],
  );
  const bookmarkQuote = useCallback(
    async (quote: string, blockId?: string) => {
      await updateSessionPanel(session.id, (current) =>
        addBookmark(current, blockId ?? "", "", Date.now(), quote),
      );
      saveSessionPanelView({ open: true, tab: "bookmarks" });
    },
    [session.id],
  );
  // A Mono shows only its own background, never the project's or the app's.
  const projectBackground = mono
    ? monoChatBackground(mono.id)
    : loadProjectChatBackgroundSettings(projectKey(session.cwd));
  const projectBackgroundUrl = useProjectBackgroundEffect(
    projectBackground?.path ?? null,
    projectBackground?.effect ?? "none",
    projectChatBackgroundImageRevision(),
  );
  const projectBackgroundStyle = projectBackground
    ? ({
        "--chat-background-image": projectBackgroundUrl
          ? `url(${JSON.stringify(projectBackgroundUrl)})`
          : "none",
        "--chat-background-empty-opacity": String(
          projectBackground.emptyOpacity,
        ),
        "--chat-background-session-opacity": String(
          projectBackground.sessionOpacity,
        ),
      } as CSSProperties)
    : undefined;
  // Fork (L-443): look experiments. The mood drives the working edge and the
  // finish ripple; the working edge takes the project's colour.
  const workingEdgeOn = useLookExperiment("workingEdge");
  const finishMomentsOn = useLookExperiment("finishMoments");
  // Fork (L-518): with one chat open, centre its column on the window.
  const centreChatOn = useLookExperiment("centreChat");
  const chatColumn = useRef<HTMLDivElement>(null);
  const centreChat = centreChatOn && !inSplit;
  const chatCentreShift = useCentreShift(chatColumn, centreChat);
  const turnMood = useTurnMood(!!session.busy, session.blocks, workingEdgeOn || finishMomentsOn);
  const projectAccent =
    workingEdgeOn
      ? resolveTabGroupColor(
          projectKey(session.cwd),
          loadTabGroupColors(),
          loadTabGroupCustomColors(),
          projectName(session.cwd),
        )
      : null;
  const paneStyle = projectAccent
    ? // A custom property; CSSProperties has no index for `--` names.
      ({ ...projectBackgroundStyle, "--project-accent": projectAccent } as CSSProperties)
    : projectBackgroundStyle;
  const estimateContinue = useCallback(
    (choice: ContinueChoice) =>
      continueEstimate(session.blocks, session.worktreeCwd || session.cwd, choice),
    [session.blocks, session.worktreeCwd, session.cwd],
  );
  const approve = useCallback(
    (requestId: number, decision: ApprovalDecision, scope?: ApprovalScope) =>
      onApproval(session.id, requestId, decision, scope),
    [onApproval, session.id],
  );
  const fixReviewIssue = useCallback(
    (issue: ReviewIssue) => onReviewFix?.(session.id, issue),
    [onReviewFix, session.id],
  );
  const branchTurn = useCallback(
    (turn: Block[]) => {
      if (!turn.some(isHistoryBlock)) onBranch?.(session.id, turn);
    },
    [onBranch, session.id],
  );
  const askSidechat = useCallback(
    (turn: Block[]) => {
      if (!turn.some(isHistoryBlock)) onSidechat?.(session.id, turn);
    },
    [onSidechat, session.id],
  );
  const replyQuestion = useCallback(
    (requestId: number, reply: UserQuestionReply) =>
      onQuestionReply(session.id, requestId, reply),
    [onQuestionReply, session.id],
  );
  const replyForm = useCallback(
    (requestId: number, reply: McpFormReply) =>
      onFormReply(session.id, requestId, reply),
    [onFormReply, session.id],
  );
  const openPlan = useCallback(
    (blockId: string) => onOpenPlan(session.id, blockId),
    [onOpenPlan, session.id],
  );
  const buildPlan = useCallback(
    (blockId: string, target?: PlanBuildTarget) =>
      onBuildPlan(session.id, blockId, target),
    [onBuildPlan, session.id],
  );
  const jumpToBottomRef = useRef<(() => void) | null>(null);
  const transcriptScope = useRef<HTMLDivElement>(null);
  const [transcriptScroller, setTranscriptScroller] =
    useState<HTMLDivElement | null>(null);
  const focusPane = useCallback(
    () => onFocus(session.id),
    [onFocus, session.id],
  );
  const quoteRequestId = useRef(0);
  const jumpVisibility = useTranscriptJumpVisibility();
  const [editingLastTurn, setEditingLastTurn] = useState(false);
  useEffect(() => {
    setEditingLastTurn(false);
  }, [session.id, editLastTurnSupported]);
  const modelWelcomeSequence = useRef(0);
  const [modelWelcome, setModelWelcome] = useState<{
    kind: "astra" | "opus";
    run: number;
  } | null>(null);
  const dismissModelWelcome = useCallback(() => setModelWelcome(null), []);
  useEffect(() => {
    if (!visible) setModelWelcome(null);
  }, [visible]);
  // Restore a saved run for this lead; its agents render on the sidebar card.
  useEffect(() => {
    if (!remote && !session.inboxAsk && !session.worktreeRemoved)
      void orchestrator.hydrate(session.id).catch(console.error);
  }, [remote, session.id, session.inboxAsk, session.worktreeRemoved]);
  const [quoteRequest, setQuoteRequest] = useState<QuoteRequest>();
  const btw = useBtwConversation({
    available:
      !remote &&
      !isEmpty &&
      !managed &&
      !session.inboxAsk &&
      !session.worktreeRemoved &&
      !!onBtwSubmit &&
      !!onBtwRetry &&
      (supportsBtwHarness(session.harness) ||
        sessionHasBtwThreads(session.blocks)),
    blocks: session.blocks,
    harness: session.harness,
    managed,
    model: session.model,
    modelSettings: session.modelSettings,
    onSubmit: (turn, threadId, messageId, text, model, modelSettings) =>
      onBtwSubmit?.(
        session.id,
        turn,
        threadId,
        messageId,
        text,
        model,
        modelSettings,
      ),
    onRetry: (turn, threadId) => onBtwRetry?.(session.id, turn, threadId),
    onDelete: (turn, threadId) => onBtwDelete?.(session.id, turn, threadId),
    onStop: (turn, threadId) => onBtwStop?.(session.id, turn, threadId),
    onModelChange: (turn, threadId, model, modelSettings) =>
      onBtwModelChange?.(session.id, turn, threadId, model, modelSettings),
  });
  const onJumpToBottomReady = useCallback((jump: () => void) => {
    jumpToBottomRef.current = jump;
  }, []);
  const monoTranscript = useMonoTranscript(
    session,
    !!monoForSession(session.id),
  );
  const revealBlockRef = useRef<((blockId: string) => boolean) | null>(null);
  const onRevealReady = useCallback((reveal: (blockId: string) => boolean) => {
    revealBlockRef.current = reveal;
  }, []);
  const revealBlock = useCallback(
    (blockId: string) => revealBlockRef.current?.(blockId) ?? false,
    [],
  );
  const navigateBlockRef = useRef<
    ((blockId: string | null, query?: string, quote?: string) => boolean) | null
  >(null);
  const [navigatorReady, setNavigatorReady] = useState(false);
  const onNavigateReady = useCallback(
    (
      navigate: (blockId: string | null, query?: string, quote?: string) => boolean,
    ) => {
      navigateBlockRef.current = navigate;
      setNavigatorReady(true);
    },
    [],
  );
  const navigateBlock = useCallback(
    async (blockId: string | null, query?: string, quote?: string) => {
      if (navigateBlockRef.current?.(blockId, query, quote)) return true;
      if (!blockId) return false;
      if (!(await monoTranscript.reveal(blockId))) return false;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      return navigateBlockRef.current?.(blockId, query, quote) ?? false;
    },
    [monoTranscript.reveal],
  );
  const jumpRequest = useSyncExternalStore(
    subscribeTranscriptJump,
    () => peekTranscriptJump(session.id),
    () => null,
  );
  useEffect(() => {
    if (!visible || !navigatorReady || !jumpRequest) return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      void navigateBlock(jumpRequest.blockId, jumpRequest.query)
        .then((found) => {
          if (found && !cancelled)
            clearTranscriptJump(session.id, jumpRequest.token);
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [visible, navigatorReady, jumpRequest, navigateBlock, session.id]);
  const addSelectionToChat = useCallback(
    (text: string, mode?: QuoteRequest["mode"]) => {
      quoteRequestId.current += 1;
      setQuoteRequest({ id: quoteRequestId.current, text, mode });
    },
    [],
  );
  const acknowledgeQuote = useCallback((handledId: number) => {
    setQuoteRequest((current) => acknowledgeQuoteRequest(current, handledId));
  }, []);
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
    () => true,
  );
  const saveNote = useCallback(
    async (text: string) => {
      const sessionTitle = sessionDisplayTitle(session.title, session.harness);
      await createNote({
        title:
          sessionTitle && sessionTitle !== "New session"
            ? sessionTitle
            : noteTitle(text),
        body: text,
        sourceSessionId: session.id,
        sourceCwd: session.cwd,
      });
    },
    [session.cwd, session.harness, session.id, session.title],
  );
  const saveSelectionNote = useCallback(
    async (text: string) => {
      await createNote({
        title: noteTitle(text),
        body: text,
        sourceSessionId: session.id,
        sourceCwd: session.cwd,
      });
    },
    [session.cwd, session.id],
  );

  const saveSelectionTask = useCallback(
    async (text: string, blockId?: string) => {
      await createTask({
        body: text,
        status: "todo",
        projectCwd: looksLikeProject(session.cwd) ? session.cwd : undefined,
        sourceSessionId: session.id,
        sourceBlockId: blockId,
      });
    },
    [session.cwd, session.id],
  );

  useEffect(() => {
    if (!addToChatTarget) return;
    const onAdd = (event: Event) => {
      const detail = (event as CustomEvent<AddToChatRequest>).detail;
      if (!detail?.text) return;
      addSelectionToChat(detail.text, detail.mode);
    };
    window.addEventListener(ADD_TO_CHAT_EVENT, onAdd);
    return () => window.removeEventListener(ADD_TO_CHAT_EVENT, onAdd);
  }, [addSelectionToChat, addToChatTarget]);
  const workCwd = sessionWorkCwd(session);
  const reviewHidden =
    remote ||
    !!session.inboxAsk ||
    !!session.worktreeRemoved ||
    monoTranscript.viewingOlderPage ||
    !!draftBlock;
  const showDeckProjectPicker = isEmpty && !looksLikeProject(session.cwd);
  // The agent's input always sits at the bottom, like a chat.
  const dockComposer =
    remoteSessionLoading ||
    (!draftBlock && (!isEmpty || inSplit || !!session.inboxAsk || !!agent));
  const composerDockMotion = useComposerDockMotion(dockComposer);
  const draftRef = useRef<string | undefined>(getComposerDraft(session.id));
  const turnUsage = useMemo(
    () => latestTurnProcessedUsage(session.blocks, session.liveTurnUsage),
    [session.blocks, session.liveTurnUsage],
  );
  const sessionUsage = useMemo(
    () => sessionProcessedUsage(session.blocks),
    [session.blocks],
  );
  const composer = (
    <Composer
      key={session.id}
      disabled={workspaceSwitchingSessionId === session.id}
      remoteSession={remoteSession}
      remoteFeatures={remoteFeatures}
      allowedModelHarnesses={allowedModelHarnesses}
      enabled={visible}
      focused={focused && composerFocused && !btw.open}
      focusToken={composerFocusToken}
      hotkeys={focused && !btw.open}
      shell={!dockComposer}
      harness={session.harness}
      model={session.model}
      modelSettings={session.modelSettings}
      nativeSessionBound={Boolean(session.providerSessionId)}
      runtimeMode={session.runtimeMode}
      cwd={session.cwd}
      executionCwd={workCwd}
      sessionId={session.id}
      compactSupported={canCompactHarnessContext(session.harness)}
      canSteer={canSteerHarness(session.harness)}
      recents={recents}
      hideProjectPicker={
        !!session.inboxAsk ||
        (hideProjectPicker ? !showDeckProjectPicker : false)
      }
      hideBranchPicker={!!session.inboxAsk || managed}
      hideTopBar={!!session.inboxAsk}
      context={session.context}
      blocks={session.blocks}
      turnUsage={turnUsage}
      sessionUsage={sessionUsage}
      quoteRequest={quoteRequest}
      initialDraft={
        draftRef.current ??
        (session.inboxCard || session.noteCard || session.handoffCard
          ? undefined
          : session.composerSeed)
      }
      onPendingInputChange={(pending) =>
        setComposerPendingInput(session.id, pending)
      }
      onDraftChange={(text) => {
        draftRef.current = text;
        setComposerDraft(session.id, text);
      }}
      inboxCard={session.inboxCard}
      noteCard={session.noteCard}
      handoffCard={session.handoffCard}
      question={session.pendingQuestion}
      form={session.pendingForm}
      onQuoteRequestConsumed={acknowledgeQuote}
      onInboxCardDismiss={() => onInboxCardDismiss?.(session.id)}
      onNoteCardDismiss={() => onNoteCardDismiss?.(session.id)}
      onHandoffCardDismiss={() => onHandoffCardDismiss?.(session.id)}
      onUseQuickCard={onUseQuickCard ? () => onUseQuickCard(session.id) : undefined}
      onQuestionReply={replyQuestion}
      onFormReply={replyForm}
      onQuestionInteraction={(id) => onQuestionInteraction?.(session.id, id)}
      onFocus={() => onFocus(session.id)}
      onCwdChange={(cwd) => onCwdChange(session.id, cwd)}
      onBranchChange={() => onBranchChange(session.id)}
      onWorktreeChange={
        onWorktreeChange
          ? (tree) => onWorktreeChange(session.id, tree)
          : undefined
      }
      draftWorkspace={
        !session.inboxAsk &&
        !session.worktreeRemoved &&
        !managed &&
        (remote
          ? !remoteSessionStarted
          : (isEmpty || !!session.workspaceMode) && !session.worktreeCwd)
      }
      workspaceMode={session.workspaceMode}
      worktreeBase={session.worktreeBase}
      onWorkspaceModeChange={(mode, base) =>
        onWorkspaceModeChange(session.id, mode, base)
      }
      onWorktreeBaseChange={(base) => onWorktreeBaseChange(session.id, base)}
      worktreeRemoved={session.worktreeRemoved}
      onManageWorktrees={onManageWorktrees}
      onShowChanges={onShowChanges}
      onNewTerminal={() => onNewTerminal(session.id)}
      providerAccount={
        onProviderAccountChange && supportsProviderAccounts(session.harness)
          ? {
              accountId:
                session.providerAccountId ??
                selectedProviderAccountId(session.harness, session.cwd),
              // L-455: a provider switch not sent yet starts fresh anyway.
              opensNewChat:
                !session.pendingSwitch &&
                (session.blocks.length > 0 || !!session.busy),
              onSelect: (accountId) =>
                onProviderAccountChange(session.id, accountId),
            }
          : undefined
      }
      onModelChange={(harness, model, switchChoice) => {
        onModelChange(session.id, harness, model, switchChoice);
        const selected = resolveModel(harness, model);
        // A new key restarts the animation and its cleanup timer on every pick.
        const kind = isAstraModel(selected)
          ? "astra"
          : isOpus55Model(selected)
            ? "opus"
            : null;
        setModelWelcome(kind && { kind, run: ++modelWelcomeSequence.current });
      }}
      onModelSettingsChange={(settings) =>
        onModelSettingsChange(session.id, settings)
      }
      onRuntimeModeChange={(mode) => onRuntimeModeChange(session.id, mode)}
      onTasksToggle={
        onTasksToggle ? (enabled) => onTasksToggle(session.id, enabled) : undefined
      }
      visualMode={visualModeInThread(
        session,
        mono || session.inboxAsk || session.sidechat ? "off" : visualDefault,
      )}
      visualChoosing={isEmpty && !mono && !session.sidechat && !visualThreadStarted(session)}
      onVisualMode={
        onVisualMode ? (mode) => onVisualMode(session.id, mode) : undefined
      }
      onSendAsTask={
        onSendAsTask ? (input) => onSendAsTask(session.id, input) : undefined
      }
      goOnActive={goOnRuns?.[session.id]?.status === "running"}
      goOnCap={goOnCaps?.[session.id] ?? GO_ON_DEFAULT_CAP}
      onGoOnToggle={
        onGoOnToggle ? (enabled) => onGoOnToggle(session.id, enabled) : undefined
      }
      onGoOnCap={onGoOnCap ? (cap) => onGoOnCap(session.id, cap) : undefined}
      loadTaskChoices={() => loadTasks().then((rows) => openTaskChoices(rows, session.id))}
      onOperatorDisable={
        onOperatorDisable ? () => onOperatorDisable(session.id) : undefined
      }
      externalTurnActive={!!session.externalTurnId}
      canSaveDraft={
        (!remote || !!remoteFeatures?.draft) &&
        !session.busy &&
        !draftBlock &&
        !session.inboxAsk &&
        !session.inboxCard &&
        !session.noteCard &&
        !session.handoffCard
      }
      onSaveDraft={(text, attachments) =>
        onSaveDraft(session.id, text, attachments)
      }
      onSubmit={(text, attachments, options) => {
        if (!dockComposer) composerDockMotion.captureLaunch();
        return onSubmit(session.id, text, attachments, options);
      }}
      onBtwCommand={btw.openWith}
      onStop={() => onStop(session.id)}
      onCompactContext={() => onCompactContext(session.id)}
      onPlaceInFolder={(target) => onPlaceSessionInFolder(session.id, target)}
      queuedMessages={session.queuedMessages}
      queueStatus={session.queueStatus}
      queueHoldReason={session.queueHoldReason}
      onDeleteQueuedMessage={(messageId) =>
        onDeleteQueuedMessage(session.id, messageId)
      }
      onEditQueuedMessage={(messageId, text, attachments) =>
        onEditQueuedMessage(session.id, messageId, text, attachments)
      }
      onSaveSelectionNote={notesEnabled ? saveSelectionNote : undefined}
      onQueuedMessageEditingChange={(messageId) =>
        onQueuedMessageEditingChange(session.id, messageId)
      }
      onSteerQueuedMessage={(messageId) =>
        onSteerQueuedMessage(session.id, messageId)
      }
      onResumeQueue={() => onResumeQueue(session.id)}
      usageLimit={session.usageLimit}
      usageLimitContinue={
        onContinueOnAccount && canContinueOnAccount(session)
          ? {
              accounts: continueAccountTargets(
                session.providerAccountId ??
                  selectedProviderAccountId("claude", session.cwd),
              ),
              onContinue: (accountId) =>
                void onContinueOnAccount(session.id, accountId),
            }
          : undefined
      }
      onUsageLimitResume={() => onUsageLimitResume(session.id)}
      onUsageLimitResumeAtReset={(enabled) =>
        onUsageLimitResumeAtReset(session.id, enabled)
      }
      onUsageLimitDismiss={() => onUsageLimitDismiss(session.id)}
      providerAccountId={session.providerAccountId}
      onUsageLimitAccountChange={
        onUsageLimitAccountChange
          ? (accountId) => onUsageLimitAccountChange(session.id, accountId)
          : undefined
      }
      onOpenFile={onOpenFile}
      busy={!!session.busy}
      editLastTurnSupported={editLastTurnSupported}
      lastTurnRecall={turnRecall}
      onRecallLastTurnReady={(recall) => {
        recallLastTurnRef.current = recall;
      }}
      onEditingLastTurnChange={setEditingLastTurn}
      cloudLaunch={onCloudLaunchOutcome ? cloudLaunch : undefined}
      workIn={
        <WorkInPicker
          started={session.blocks.some(
            (block) => block.role === "user" && !block.draft,
          )}
          enabled={visible && !session.busy}
          cloud={onCloudLaunchOutcome ? cloudLaunch : undefined}
          remote={remoteControlControls}
        />
      }
      trailing={
        panelEnabled ? (
          <>
          {onToggleChatTerminal && isLocalProject(session.cwd) ? (
            <ChatTerminalButton
              open={
                !!terminalOpenProject &&
                sameProjectPath(terminalOpenProject, session.cwd)
              }
              onToggle={() => onToggleChatTerminal(session.id)}
            />
          ) : null}
          <BrowserPanelButton />
          <button
            type="button"
            onClick={toggleSessionPanel}
            aria-pressed={panelView.open}
            aria-label="Session overview"
            title={`${panelView.open ? "Hide" : "Show"} Session overview (${MOD}${SHIFT}O)`}
            className={`flex size-6 items-center justify-center rounded-md transition-colors duration-100 hover:bg-content/5 hover:text-content ${
              panelView.open ? "text-accent" : "text-content/50"
            }`}
          >
            <PanelRight aria-hidden className="size-3.5" strokeWidth={1.75} />
          </button>
          </>
        ) : undefined
      }
    />
  );

  return (
    <div
      data-session-drop={session.id}
      data-session-empty={isEmpty}
      data-project-chat-background={!!projectBackground}
      data-project-background-effect={projectBackground?.effect}
      data-project-background-scope={projectBackground?.scope}
      data-turn-mood={turnMood === "idle" ? undefined : turnMood}
      data-project-accent={projectAccent ? "" : undefined}
      style={paneStyle}
      className={`${
        agent && !projectBackground ? "" : "chat-pane-background "
      }relative isolate flex h-full min-h-0 min-w-0 flex-1 flex-col`}
      onMouseDown={() => onFocus(session.id)}
    >
      {projectBackground?.effect === "gradient-blur" ||
      (!agent &&
        !projectBackground &&
        globalBackgroundPath &&
        globalBackgroundEffect === "gradient-blur") ? (
        <GradientBlurBackground />
      ) : null}
      {modelWelcome && visible ? (
        modelWelcome.kind === "astra" ? (
          <AstraWelcome key={modelWelcome.run} onDone={dismissModelWelcome} />
        ) : (
          <OpusWelcome key={modelWelcome.run} onDone={dismissModelWelcome} />
        )
      ) : null}
      {inSplit ? (
        <div
          data-split-header=""
          className={`flex h-9 shrink-0 touch-none items-center gap-1.5 border-b border-stroke px-2 select-none ${
            onPaneDragStart ? "cursor-grab active:cursor-grabbing" : ""
          }`}
          onPointerDown={(event) => {
            if (event.button !== 0 || !onPaneDragStart) return;
            if (
              (event.target as HTMLElement | null)?.closest("[data-no-drag]")
            ) {
              return;
            }
            onPaneDragStart(event);
          }}
        >
          {onPaneDragStart ? (
            <GripVertical
              className="size-3.5 shrink-0 text-content/35"
              strokeWidth={1.75}
            />
          ) : null}
          <span
            className={`size-2 shrink-0 rounded-full ${focused ? "bg-accent" : "bg-transparent"}`}
          />
          <span
            className="min-w-0 flex-1 truncate text-xs text-content"
            title={title}
          >
            {title}
          </span>
          <button
            type="button"
            title={`Close Pane (${MOD}W)`}
            aria-label="Close pane"
            data-no-drag
            className="grid size-5 shrink-0 place-items-center rounded text-content/50 hover:bg-content/10 hover:text-content"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose(session.id);
            }}
          >
            <X className="size-3" strokeWidth={1.75} />
          </button>
        </div>
      ) : null}
      <div
        ref={paneRow}
        className="relative flex min-h-0 min-w-0 flex-1"
      >
        <div
          ref={chatColumn}
          style={
            centreChat
              ? ({ "--chat-centre-shift": `${chatCentreShift}px` } as CSSProperties)
              : undefined
          }
          className="relative flex min-h-0 min-w-0 flex-1 flex-col"
        >
          {visible && historyNotice ? (
            <SessionProviderStrip
              history={
                historyNotice
                  ? {
                      status: historyNotice.status,
                      sourceLabel:
                        historyNotice.status === "ready" &&
                        history.blocks.length > 0
                          ? historyNotice.provider === "claude"
                            ? "Claude Code"
                            : "Codex"
                          : undefined,
                      message:
                        historyNotice.status === "error"
                          ? historyNotice.message
                          : historyNotice.status === "ready"
                            ? historyNotice.earlierError
                            : undefined,
                      canShowEarlier:
                        historyNotice.status === "ready" &&
                        (historyNotice.visible < historyNotice.items.length ||
                          historyNotice.hasEarlier),
                      loadingEarlier:
                        historyNotice.status === "ready" &&
                        historyNotice.loadingEarlier,
                      onShowEarlier: history.showEarlier,
                      onRetry: history.retry,
                    }
                  : undefined
              }
            />
          ) : null}
          <div
            ref={transcriptScope}
            className={`relative min-h-0 flex-1${
              dockComposer && !agent ? " transcript-composer-fade" : ""
            }`}
          >
            {visible && focused && !session.inboxAsk ? (
              <LinkedWorkItemUpdateNotice
                sessionId={session.id}
                card={session.linkedWorkItemUpdateCard}
                onAcknowledge={() => {
                  const updatedAt = session.linkedWorkItemUpdateCard?.updatedAt;
                  if (updatedAt != null) {
                    markLinkedSessionUpdateSeen(session.id, updatedAt);
                  }
                }}
                onDismiss={() =>
                  onLinkedWorkItemUpdateCardDismiss?.(session.id)
                }
                onOpenDiscussion={() => {
                  if (session.linkedWorkItem) {
                    onOpenLinkedWorkItem?.(session.linkedWorkItem, session.id);
                  }
                }}
                onAddToChat={(text) => addSelectionToChat(text, "plain")}
                onArchiveSession={
                  onArchiveSession
                    ? () => onArchiveSession(session.id, true)
                    : undefined
                }
                onDeleteSession={
                  onDeleteSession
                    ? () => onDeleteSession(session.id)
                    : undefined
                }
              />
            ) : null}
            {remoteSessionLoading ? null : isEmpty ? (
              agent ? (
                <div className="scrollbar-none h-full min-h-0 overflow-y-auto">
                  <MonoHeader agent={agent} greeting />
                </div>
              ) : session.inboxAsk ? (
                <div className="scrollbar-none h-full min-h-0 overflow-y-auto">
                  <DiscussionEmpty message="Explore this item with your agent." />
                </div>
              ) : (
                <EmptySession
                  cwd={session.cwd}
                  hasChatBackground={Boolean(
                    projectBackground || globalBackgroundPath,
                  )}
                  composer={
                    dockComposer ? undefined : (
                      <div
                        ref={composerDockMotion.centeredRef}
                        data-session-composer
                      >
                        {composer}
                      </div>
                    )
                  }
                />
              )
            ) : (
              <>
                <PooledTranscript
                  pool={transcriptPool}
                  sessionId={session.id}
                  onMouseDown={focusPane}
                >
                  <AgentTranscript
                    blocks={
                      agent && !monoTranscript.viewingOlderPage
                        ? monoPendingTranscriptBlocks(
                            session,
                            monoTranscript.blocks,
                          )
                        : agent
                          ? monoTranscript.blocks
                          : history.transcriptBlocks
                    }
                    sessionId={remoteSession ? undefined : session.id}
                    historicalBlockIds={monoTranscript.historicalBlockIds}
                    initialTurns={agent ? MONO_PAGE_TURNS : undefined}
                    pageSize={agent ? MONO_PAGE_TURNS : undefined}
                    hasEarlier={monoTranscript.hasEarlier}
                    loadEarlierOnScroll={!!agent}
                    onLoadEarlier={
                      agent ? monoTranscript.loadEarlier : undefined
                    }
                    onReturnToLatest={
                      monoTranscript.viewingOlderPage
                        ? monoTranscript.latest
                        : undefined
                    }
                    busy={!!session.busy && !monoTranscript.viewingOlderPage}
                    externalTurnId={session.externalTurnId}
                    visible={visible}
                    cwd={workCwd}
                    agentName={agent?.name}
                    onOpenArtifact={
                      onOpenArtifact
                        ? (id) => onOpenArtifact(session.id, id)
                        : undefined
                    }
                    agentMascot={agent}
                    bottomAligned={!!agent}
                    inlineWork={!!agent}
                    messageDeliveries={agent ? messageDeliveries : undefined}
                    onRetryMessage={
                      agent ? () => onResumeQueue(session.id) : undefined
                    }
                    onSendMessageNow={
                      agent && session.busy
                        ? (messageId) =>
                            onSteerQueuedMessage(session.id, messageId)
                        : undefined
                    }
                    onShowWork={
                      agent && onShowMonoActivity
                        ? (turnId, blocks) =>
                            onShowMonoActivity(session.id, turnId, blocks)
                        : undefined
                    }
                    activeWorkTurnId={monoActivityTurnId}
                    onShowSessions={agent && onShowMonoSessions ? (turnId, blocks) => onShowMonoSessions(session.id, turnId, blocks) : undefined}
                    activeSessionsTurnId={monoSessionsTurnId}
                    onOpenSession={
                      agent && onOpenMonoSession
                        ? (turnId, blocks, launchedId) =>
                            onOpenMonoSession(
                              session.id,
                              turnId,
                              blocks,
                              launchedId,
                            )
                        : undefined
                    }
                    launchedSessions={monoLaunchedSessions}
                    openSessionId={openMonoSessionId}
                    // A Mono's turn keeps copy, save as note and the time.
                    daySeparators={!!agent}
                    hideTurnMetrics={!!agent}
                    harness={session.harness}
                    model={session.model}
                    modelSettings={session.modelSettings}
                    pendingQuestion={!!session.pendingQuestion}
                    backgroundTasks={session.backgroundTasks}
                    onStopBackgroundTask={
                      isInteractiveClaudeSession(session) && !session.worktreeRemoved
                        ? (task) =>
                            // Fork (L-490): end it here directly; ask Claude
                            // only when its process can't be matched.
                            void stopInteractiveBackgroundTask(session.id, task).then(
                              (stopped) => {
                                if (!stopped)
                                  onSubmit(
                                    session.id,
                                    `Stop the background task "${task}" now. Don't start anything else.`,
                                    [],
                                  );
                              },
                            )
                        : undefined
                    }
                    onApproval={session.worktreeRemoved ? undefined : approve}
                    onReviewFix={onReviewFix ? fixReviewIssue : undefined}
                    onAddToSessionManager={
                      remote
                        ? undefined
                        : (text) =>
                            composeSessionTodo({
                              prompt: text,
                              cwd: session.cwd,
                              harness: session.harness,
                              model: session.model,
                              modelSettings: session.modelSettings,
                              runtimeMode: session.runtimeMode,
                              workspaceMode: "current",
                              ...(session.worktreeCwd
                                ? { worktreeCwd: session.worktreeCwd }
                                : {}),
                              reveal: false,
                            })
                    }
                    onSidechat={onSidechat ? askSidechat : undefined}
                    onBookmarkTurn={panelEnabled ? bookmarkTurn : undefined}
                    onBookmarkQuote={panelEnabled ? bookmarkQuote : undefined}
                    onBookmarkBlock={panelEnabled ? bookmarkBlock : undefined}
                    bookmarkedBlockIds={panelEnabled ? bookmarkedBlockIds : undefined}
                    onBranch={onBranch ? branchTurn : undefined}
                    onSaveSelectionTask={saveSelectionTask}
                    onAddToChat={addSelectionToChat}
                    onSaveNote={notesEnabled ? saveNote : undefined}
                    onSendDraft={
                      draftBlock
                        ? (block) =>
                            onSubmit(
                              session.id,
                              block.text,
                              block.attachments ?? [],
                              {
                                draftBlockId: block.id,
                                ...(block.intent
                                  ? { intent: block.intent }
                                  : {}),
                                ...(block.appRequestId
                                  ? { appRequestId: block.appRequestId }
                                  : {}),
                              },
                            )
                        : undefined
                    }
                    onRemoveDraft={
                      draftBlock
                        ? (block) => onRemoveDraft(session.id, block.id)
                        : undefined
                    }
                    onEditDraft={
                      draftBlock &&
                      onEditDraft &&
                      !remote &&
                      editableSessionTodo(session)
                        ? () => onEditDraft(session.id)
                        : undefined
                    }
                    onSaveSelectionNote={
                      notesEnabled ? saveSelectionNote : undefined
                    }
                    onOpenFile={onOpenFile}
                    onOpenDiff={onOpenDiff}
                    onOpenPlan={openPlan}
                    onBuildPlan={
                      session.worktreeRemoved ? undefined : buildPlan
                    }
                    planBuildTargets={!remote}
                    onSecondOpinion={
                      !agent &&
                      !session.inboxAsk &&
                      !session.worktreeRemoved &&
                      onSecondOpinion
                        ? (target, turn) => {
                            if (!turn.some(isHistoryBlock))
                              onSecondOpinion(session.id, target, turn);
                          }
                        : undefined
                    }
                    onHandoff={
                      !agent &&
                      !session.inboxAsk &&
                      !session.worktreeRemoved &&
                      onHandoff
                        ? (target, turn) => {
                            if (!turn.some(isHistoryBlock))
                              onHandoff(session.id, target, turn);
                          }
                        : undefined
                    }
                    onContinue={
                      !agent &&
                      !session.inboxAsk &&
                      !session.worktreeRemoved &&
                      onContinue
                        ? (choice, turn) => {
                            if (!turn.some(isHistoryBlock))
                              onContinue(session.id, choice, turn);
                          }
                        : undefined
                    }
                    continueProjectCwd={session.cwd}
                    continueEstimate={estimateContinue}
                    onJumpToBottomChange={jumpVisibility.setVisible}
                    onJumpToBottomReady={onJumpToBottomReady}
                    onRevealReady={onRevealReady}
                    onNavigateReady={onNavigateReady}
                    onScrollerChange={setTranscriptScroller}
                    editingLastTurn={editingLastTurn}
                    onResendTurn={
                      canResend && onResendTurn
                        ? () => onResendTurn(session.id)
                        : undefined
                    }
                    onEditLastTurn={
                      editLastTurnSupported && !monoTranscript.viewingOlderPage
                        ? () => {
                            onFocus(session.id);
                            recallLastTurnRef.current?.();
                          }
                        : undefined
                    }
                    latestTurnAccessory={
                      reviewHidden || agent ? undefined : (
                        <SessionReview
                          sessionId={session.id}
                          editedPaths={editedPaths}
                          cwd={workCwd}
                          enabled={visible}
                          busy={!!session.busy}
                          undoLocked={
                            reviewUndoLocked ||
                            orchestrationRuns.some(
                              (run) =>
                                (run.status === "active" ||
                                  run.status === "paused") &&
                                (run.leadId === session.id ||
                                  run.tasks.some(
                                    (task) => task.sessionId === session.id,
                                  )),
                            )
                          }
                          onOpenDiff={onOpenDiff}
                          onCommit={onCommitChanges}
                        />
                      )
                    }
                  />
                </PooledTranscript>
                {panelEnabled && pinnedItems.length > 0 ? (
                  <PinnedStrip pins={pinnedItems} onUnpin={unpinBookmark} />
                ) : null}
                {!session.inboxAsk ? (
                  <TranscriptFind
                    blocks={session.blocks}
                    visible={visible}
                    focused={focused}
                    onNavigate={navigateBlock}
                    onSearch={monoTranscript.search}
                    side={
                      session.linkedWorkItemUpdateCard &&
                      session.linkedWorkItemUpdateCard.status !== "loading"
                        ? "left"
                        : "right"
                    }
                  />
                ) : null}
                {/* One mark per message would crowd a Mono's endless chat. */}
                {agent ? null : (
                  <PromptOutline
                    blocks={session.blocks}
                    scope={transcriptScope}
                    scroller={transcriptScroller}
                    visible={visible}
                    revealBlock={revealBlock}
                  />
                )}
                <TranscriptJumpToBottom
                  visibility={jumpVisibility}
                  onJump={() => {
                    if (monoTranscript.viewingOlderPage) {
                      monoTranscript.latest();
                      requestAnimationFrame(() => jumpToBottomRef.current?.());
                    } else jumpToBottomRef.current?.();
                  }}
                />
              </>
            )}
          </div>
          {dockComposer ? (
            <div
              ref={composerDockMotion.dockedRef}
              data-session-composer
              inert={btw.open}
              className="chat-centre mx-auto w-full max-w-4xl shrink-0"
            >
              {agent ? (
                <>
                  <MessageQueue
                    messages={visibleMonoCompletionMessages(session)}
                    status={session.queueStatus}
                    sendingId={session.sendingQueuedMessageId}
                    onDelete={(messageId) =>
                      onDeleteQueuedMessage(session.id, messageId)
                    }
                    onResume={() => onResumeQueue(session.id)}
                    variant="messages"
                  />
                  {session.pendingQuestion ? (
                    <QuestionForm
                      prompt={session.pendingQuestion}
                      onReply={replyQuestion}
                      onInteraction={(id) =>
                        onQuestionInteraction?.(session.id, id)
                      }
                    />
                  ) : null}
                  {session.usageLimit ? (
                    <MonoUsageLimitNotice
                      session={session}
                      onModelChange={(harness, model) =>
                        onModelChange(session.id, harness, model)
                      }
                      onAccountChange={
                        onUsageLimitAccountChange
                          ? (accountId) =>
                              onUsageLimitAccountChange(session.id, accountId)
                          : undefined
                      }
                      onResume={() => onUsageLimitResume(session.id)}
                      onResumeAtReset={(enabled) =>
                        onUsageLimitResumeAtReset(session.id, enabled)
                      }
                    />
                  ) : null}
                  <MonoComposer
                    key={session.id}
                    sessionId={session.id}
                    name={agent.name}
                    enabled={visible}
                    quoteRequest={quoteRequest}
                    onQuoteRequestConsumed={acknowledgeQuote}
                    onDraftChange={(text) => {
                      draftRef.current = text;
                    }}
                    focusToken={
                      focused && composerFocused
                        ? composerFocusToken
                        : undefined
                    }
                    onFocus={() => onFocus(session.id)}
                    onSubmit={(text, attachments) =>
                      onSubmit(session.id, text, attachments)
                    }
                    onStop={
                      session.busy ? () => onStop(session.id) : undefined
                    }
                    // The plan's usage, as the session footer shows it,
                    // which a Mono in full view covers. Its account moves
                    // with the usage-limit notice, not here. A narrow chat
                    // drops it first, then shows the model controls as icons.
                    tools={
                      monoComposerUsage ? (
                        <div className="flex shrink-0 items-center gap-0.5 text-[11px] text-content/55 @max-md:hidden">
                          <UsageChips
                            providers={monoUsageProviders(session.harness)}
                            session={{
                              id: session.id,
                              harness: session.harness,
                              model: session.model,
                              providerAccountId: session.providerAccountId,
                            }}
                            project={session.cwd}
                            accountPicker={false}
                            variant="composer"
                          />
                        </div>
                      ) : undefined
                    }
                    controls={
                      <>
                        <MonoModelPicker
                          sessionId={session.id}
                          busy={!!session.busy}
                          harness={session.harness}
                          model={session.model}
                          values={session.modelSettings}
                          allowedHarnesses={allowedModelHarnesses}
                          project={workCwd}
                          hideSettings
                          hotkeys={focused && !btw.open}
                          variant="text"
                          labelClassName="@max-sm:hidden"
                          onChange={(harness, model, choice) =>
                            onModelChange(session.id, harness, model, choice)
                          }
                          onSettingsChange={(settings) =>
                            onModelSettingsChange(session.id, settings)
                          }
                        />
                        <ModelControlPills
                          harness={session.harness}
                          model={session.model}
                          values={session.modelSettings}
                          variant="text"
                          labelClassName="@max-sm:hidden"
                          onSettingsChange={(settings) =>
                            onModelSettingsChange(session.id, settings)
                          }
                        />
                        {/* A Mono is one long conversation; this is how full
                            its current thread is. It rotates threads itself,
                            so there is nothing to compact here. */}
                        <div className="grid size-6.5 place-items-center rounded-md transition-colors hover:bg-content/8">
                          <ContextMeter
                            usage={session.context}
                            empty={isEmpty}
                          />
                        </div>
                      </>
                    }
                  />
                </>
              ) : (
                <>
                  <AsideLinkBar sessionId={session.id} busy={!!session.busy} />
                  {composer}
                </>
              )}
            </div>
          ) : null}
          <BtwSheet
            btw={btw}
            cwd={workCwd}
            visible={visible}
            origin={() =>
              composerDockMotion.dockedRef.current?.querySelector<HTMLElement>(
                "[data-composer-box]",
              ) ?? null
            }
            onSaveNote={notesEnabled ? saveNote : undefined}
            onOpenFile={onOpenFile}
            onOpenDiff={onOpenDiff}
          />
        </div>
        {panelEnabled && visible ? (
          <SessionPanelDock
            session={session}
            blocks={history.transcriptBlocks}
            title={title}
            row={paneRow}
            onNavigate={(blockId, quote) => navigateBlock(blockId, undefined, quote)}
            onOpenFile={onOpenFile}
            recents={recents}
          />
        ) : null}
      </div>
    </div>
  );
});

/** The providers whose plan usage a Mono on `harness` shows by its composer. */
function monoUsageProviders(harness: HarnessId): RateLimitProvider[] {
  return harness === "claude" ||
    harness === "codex" ||
    harness === "opencode" ||
    harness === "devin" ||
    harness === "command-code"
    ? [harness]
    : [];
}

/** Fork (L-233): shows or hides the chat's project terminal from the composer. */
function ChatTerminalButton({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}): ReactNode {
  const label = `${open ? "Hide" : "Show"} terminal`;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={open}
      aria-label="Terminal"
      title={label}
      className={`flex size-6 items-center justify-center rounded-md transition-colors duration-100 hover:bg-content/5 hover:text-content ${
        open ? "text-accent" : "text-content/50"
      }`}
    >
      <Terminal aria-hidden className="size-3.5" strokeWidth={1.75} />
    </button>
  );
}
