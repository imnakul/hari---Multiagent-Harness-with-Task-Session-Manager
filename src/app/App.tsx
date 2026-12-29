import {
  HarnessNeedsAttentionError,
  PromptNotSentError,
} from "../integrations/harness/core/types";
import { TOAST_TOP } from "../shared/lib/layers";
import {
  dismissUnsent,
  markNotSent,
  resendPlan,
  unsentNotices,
  withoutFailedTurn,
  type NotSent,
} from "../features/sessions/model/unsentMessage";
import { turnLostHistory } from "../features/sessions/model/missingHistory";
import { nextSubmissionIdentity, recordTrace, sessionContext } from "../features/debug-inspector/model/trace";
import {
  loadTasks,
  getTask,
  upsertTask,
  updateTask,
  deleteTask,
  taskWorkPrompt,
  type Task,
} from "../features/tasks";
import { TaskTabActionsContext } from "../features/tasks/ui/TaskTabActionsContext";
import {
  sessionTodoManager,
  editableSessionTodo,
  type SessionTodoHost,
} from "../features/session-board/sessionTodos";
import { SESSION_MANAGER_COMPOSE_EVENT } from "../features/session-board/ui/SessionManagerCapture";
import {
  initialQuickChoice,
  parseQuickLaunch,
} from "../features/quick-composer/model/quickComposer";
import { SessionTodoComposer } from "../features/session-board/ui/SessionTodoComposer";
import { recoverMobileUsage } from "../features/mobile/model/mobileUsageLimit";
import { checkMobileQueueAction } from "../features/mobile/model/mobileQueue";
import { checkMobileApproval } from "../features/mobile/model/mobileApproval";
import { sessionConversationPage } from "../features/agent-app/model/sessionConversation";
import { useMobileWorkspace } from "../features/mobile/hooks/useMobileWorkspace";
import { useAsideLink } from "../features/aside-link/hooks/useAsideLink";
import { ASIDE_HARNESSES } from "../features/aside-link/model/asideModels";
import { asideChatFor } from "../features/aside-link/model/asideConversations";
import { resumeInAside } from "../features/aside-link/model/asideResume";
import { setAsideSendProblem } from "../features/aside-link/model/asideSendState";
import { mobileAccountChoice } from "../features/mobile/model/mobileProviderAccounts";
import { hasMobileAttachments, mobileAttachments } from "../features/mobile/model/mobileAttachments";
import {
  applyMobileChoice,
  mobileWorkspaceChoice,
  mobileChoice,
  mobileNewSession,
  MOBILE_CHATS_PROJECT_ID,
  mobileProjectId,
  mobileQuestionReply,
} from "../features/mobile/model/mobileWorkspace";
import { readMonoConversation } from "../features/monos/model/monoConversation";
import {
  resumeMonoUsageLimit,
  switchMonoUsageLimitAccount,
} from "../features/monos/model/monoUsageLimit";
import {
  acknowledgeMonoMessage,
  enqueueMonoMessage,
} from "../features/monos/model/monoMessaging";
import {
  dismissQueuedMonoSessionCompletion,
  enqueueMonoSessionCompletion,
  monoSessionCompletionResult,
  MonoSessionCompletionBatches,
} from "../features/monos/model/monoSessionCompletion";
import { acceptQuickLaunch } from "./model/quickLaunchSession";
import { useWorkspaceNavigation } from "./hooks/useWorkspaceNavigation";
import { useIdleSessionDetach } from "./hooks/useIdleSessionDetach";
import { useProjectLogoDetection } from "../features/projects/hooks/useProjectLogoDetection";
import { HarnessEventQueue } from "./model/harnessFlush";
import { noteStreamApplied } from "../features/sessions/model/streamingPerformance";
import { updateSessionState } from "./model/sessionState";
import { beginTabSwitch, commitTabSwitch } from "./model/navigationPerformance";
import {
  SessionStateContext,
  useWorkspaceSessionState,
} from "../features/sessions/model/sessionStateStore";
import {
  handleAgentApp,
  canAccessAgentAppProject,
  type AppSessionListing,
  type AppSessionPlacement,
} from "../features/agent-app/model/agentApp";
import { submitWithSettlement } from "./model/managedSubmission";
import {
  submitAfterProjectSync,
  type SubmissionAcceptance,
} from "./model/submissionAcceptance";
import { SavePromptDialogHost } from "../features/prompts/ui/SavePromptDialog";
import { LinkContextMenu } from "../features/browser/ui/LinkContextMenu";
import { SessionMetadataAutoWriter } from "../features/sessions/ui/SessionMetadataAutoWriter";
import type { ModelSwitchChoice } from "../features/sessions/ui/ModelPicker";
import type { CiRepairRequest } from "../features/inbox/model/ciRepair";
import { ciRepairSessions } from "../features/inbox/model/ciRepairSessions";
import {
  rebaseCiRepairs,
  trackCiRepair,
} from "../features/inbox/model/ciRepairTracking";
import { invoke } from "@tauri-apps/api/core";
import {
  orchestrationCheckoutCwd,
  orchestrationProjectCwd,
  orchestrator,
  shellPath,
  workspaceIdentity,
  type ControlOutcome,
} from "../features/orchestration/model/orchestration";
import { modelsFor } from "../features/sessions/model/models";
import { isHarnessAvailable } from "../integrations/harness/core/availability";
import {
  completeOrchestrationProposal,
  completeOrRepairOrchestrationProposal,
  orchestrationPlanningPrompt,
  orchestrationRepairPrompt,
  proposalBlock,
  validateOrchestrationSettings,
  withOrchestrationProposal,
  type OrchestrationProposal,
} from "../features/orchestration/model/orchestrationPlan";
import { discoverOrchestrationSettings } from "../features/orchestration/model/orchestrationCatalog";
import {
  attachOrchestrationWorkers,
  consolidateOrchestrationTabs,
  prepareOrchestrationWorkerDetails,
  releaseOrchestrationWorker,
} from "../features/orchestration/model/orchestrationWorkspace";
import {
  OrchestrationActions,
  OrchestrationWorkers,
  type OrchestrationWorkerDetail,
} from "../features/orchestration/ui/OrchestrationActions";
import { flushSync } from "react-dom";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, message } from "@tauri-apps/plugin-dialog";
import {
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type SetStateAction,
} from "react";
import {
  hasUnseenWhiteboardReply,
  setWhiteboardViewing,
  subscribeRuns,
} from "../features/whiteboard/model/whiteboardRuns";
import {
  requestWhiteboardDraw,
  whiteboardSheetChatContext,
  whiteboardToolContext,
} from "../features/whiteboard/model/whiteboardTool";
import { readWhiteboard } from "../features/whiteboard/model/whiteboardRead";
import {
  forgetWhiteboardChat,
  isWhiteboardChatSession,
  setWhiteboardChat,
  subscribeWhiteboardChats,
  whiteboardChatFor,
  whiteboardChatIds,
  whiteboardChatSheet,
  whiteboardChatsSnapshot,
} from "../features/whiteboard/model/whiteboardChats";
import { useStableValue } from "../shared/hooks/useStableValue";
import { useDragResize } from "../shared/hooks/useDragResize";
import { beginLayoutTransition } from "../shared/lib/layoutTransition";
import { noteProjectStep, Sidebar } from "./shell/Sidebar";
import { FocusModeToggle, ZenModeToggle } from "./shell/focusModeToggle";
import { ApprovalToasts } from "../features/sessions/ui/ApprovalToasts";
import { HarnessUpdateNotice } from "../features/providers/ui/HarnessUpdateNotice";
import { NewLayoutNotice } from "./shell/NewLayoutNotice";
import { WebviewRecoveryNotice } from "./shell/WebviewRecoveryNotice";
import { WhatsNewDialog } from "./shell/WhatsNewDialog";
import { ProviderSignInDialog } from "../features/sessions/ui/ProviderSignInDialog";
import {
  MonoViewActions,
  TitleBar,
  type Tab as TitleTab,
} from "./shell/TitleBar";
import {
  APP_VIEW_LABELS,
  appViewForTab,
  appViewTabId,
  isViewTab,
  monoForTab,
  monoTabId,
  newTabViews,
  nextDisplayedTabAfterClose,
  reconcileTitleTabOrder,
  type AppView,
} from "../features/workspace/model/appViewTabs";
import { usageFooterVisible } from "./model/usageFooterVisibility";
import { AppViewSurface } from "../features/workspace/ui/AppViewSurface";
import { WindowControls } from "./shell/WindowControls";
import {
  MonoOverview,
  type MonoOverviewTab,
} from "../features/monos/ui/MonoOverview";
import { MonoSettingsDialog } from "../features/monos/ui/MonoSettingsDialog";
import { MonoActivityView } from "../features/monos/ui/MonoActivityView";
import { ResourceSavedToast } from "../features/resources/ui/ResourceSavedToast";
import { useResourcesBackground } from "../features/resources/ui/useResourceCapture";
import { resourcesToolContext } from "../features/resources/model/resourceTool";
import { resourcesToolHost } from "../features/resources/model/resourceToolHost";
import { useResourceAnalysis } from "./hooks/useResourceAnalysis";
import { OPEN_RESOURCES_EVENT } from "../features/resources/model/resourceNotice";
import {
  launchedSessionState,
  monoSpawnedSessions,
  recordMonoSpawnedSession,
  type LaunchedSessionState,
  type LaunchedSessionView,
} from "../features/monos/model/monoSpawnedSessions";
import { withoutSharedNotes } from "../features/sessions/model/sharedNotes";
import { groupMonoTurns } from "../features/sessions/model/transcriptActivity";
import {
  resolveMonoActivity,
  type MonoActivitySelection,
} from "../features/monos/model/monoActivity";
import { MenuBar } from "./shell/MenuBar";
import { FilePicker } from "../features/files/ui/FilePicker";
import {
  DeleteChatFilesDialog,
  DeleteSessionDialog,
  describeFileCount,
  type SessionDeleteChoice,
} from "../features/sessions/ui/DeleteSessionDialog";
import {
  type WorktreeFocus,
  useWorktreeFocus,
  worktreeFocus,
} from "../features/source-control/model/worktreeFocus";
import { useProjectDiffStats } from "../features/source-control/hooks/useProjectDiffStats";
import {
  assertWorktreeFilesClosed,
  createOrchestrationWorktree,
  createWorktree,
  detachSessionWorktree,
  checkWorktreeRemoval,
  listWorktrees,
  namedWorktreeBranch,
  orchestrationWorktreeBranchName,
  removeOrchestrationBranch,
  removeOrchestrationWorktree,
  removeWorktree,
  renameWorktreeBranch,
  sessionInWorktree,
  temporaryWorktreeBranchName,
  worktreeDeletedExternally,
  worktreeSessionIds,
  type Worktree,
} from "../features/source-control/model/worktrees";
import { UsageFooter } from "./shell/UsageFooter";
import { IdleHibernateWatcher } from "./shell/IdleHibernate";
import { WallpaperVideo } from "./shell/WallpaperVideo";
import { GlassField } from "./shell/GlassField";
import { useProjectBranches } from "../features/source-control/hooks/useProjectBranches";
import { useInboxActivity } from "../features/inbox/hooks/useInboxUnseen";
import {
  loadAppMode,
  applyInsetLayout,
  INSET_LAYOUT_DEFAULT,
  loadInsetLayout,
  loadProjectRailOpen,
  loadRightPanelOpen,
  loadRightPanelTab,
  loadRightPanelWidth,
  loadSessionSidebarOpen,
  saveAppMode,
  RIGHT_PANEL_WIDTH_DEFAULT,
  RIGHT_PANEL_WIDTH_MAX,
  RIGHT_PANEL_WIDTH_MIN,
  saveRightPanelOpen,
  saveRightPanelTab,
  saveRightPanelWidth,
  subscribeInsetLayout,
  type RightPanelTab,
  saveProjectRailOpen,
  type AppMode,
  saveSessionSidebarOpen,
  type SidebarTabId,
} from "../features/settings/model/appearance";
import {
  loadProjectSidebarTab,
  saveProjectSidebarTab,
} from "../features/settings/model/projectSidebarTab";
import { HAS_NATIVE_GLASS, IS_MAC } from "../platform/tauri/platform";
import {
  applyUiScale,
  loadUiScale,
  saveUiScale,
  UI_SCALE_DEFAULT,
  zoomInUiScale,
  zoomOutUiScale,
} from "../features/settings/model/uiScale";
import { resolveZoomKeybinding } from "../features/settings/model/zoomKeybinding";
import { subscribeOpenInBrowser, subscribeShowBrowser } from "../features/browser/model/browserRequest";
import { parseShareOpenTarget, SHARE_OPEN_EVENT } from "../features/mobile/model/mobileShare";
import {
  readSharePanelOpen,
  setSharePanelOpen,
  setShareView,
  subscribeSharePanel,
  toggleSharePanel,
} from "../features/mobile/model/shareView";
import { loadSidebarInboxTab, useSidebarInboxTab } from "../features/inbox/model/sidebarInboxTab";
import { usePhoneNotificationBanners } from "../features/mobile/hooks/usePhoneNotificationBanners";
import { SharePanel, ShareTab } from "../features/mobile/ui/SharePanel";
import {
  browserStore,
  requestPage,
  setPanelOpen as setBrowserPanelOpen,
  setPanelWidth as setBrowserPanelWidth,
  subscribeBrowser,
  togglePanel as toggleBrowserPanel,
} from "../features/browser/model/browserTabs";
import { resolveAppShortcut } from "../features/settings/model/appShortcuts";
import { toggleSessionPanel } from "../features/sessions/model/sessionPanel";
import { runUpdateFlow } from "./model/updater";
import {
  attachmentsFromPaths,
  displayAttachments,
  prepareAttachments,
} from "../features/sessions/model/attachments";
import {
  basename,
  ensureScratchChat,
  scratchChatFileCount,
  scratchChatPath,
  homeDir,
  notifyGitChanged,
  pickFolders,
  type GitFileDiffKind,
  type GitHistoryCommit,
} from "../platform/tauri/fs";
import {
  invalidateProjectFiles,
  prefetchProjectFiles,
  rememberOpenedFile,
  resolveFileOpenRequest,
  resolveOpenablePath,
} from "../features/files/model/fileIndex";
import {
  closeLeaf,
  closeSurfacePanes,
  findSurfacePane,
  firstLeafId,
  focusedFileTab,
  isolateTerminalPanes,
  isFilesystemTab,
  isCommitTab,
  isDiffTab,
  isTerminalTab,
  leaf,
  leafIds,
  movePane,
  neighborLeafId,
  newEditorWorkspaceTab,
  newFileTab,
  newTaskTab,
  newGitDiffTab,
  newPlanTab,
  newTab,
  newTerminalFile,
  newTerminalWorkspaceTab,
  nextTerminalTitle,
  openChangesTab,
  openCommitTab,
  newAgentTab,
  openEditorTab,
  openSessionChangesTab,
  pinEditorFile,
  openWorkspaceFile,
  previewWorkspaceFile,
  openTerminalTab,
  removePane,
  resetTabToSession,
  replaceLeafId,
  setSplitRatio,
  siblingLeafId,
  splitPane,
  surfacePanes,
  updateTerminalTab,
  withSurfacePanes,
  type EditorPane,
  type FilePaneTab,
  type FocusDir,
  type PaneEdge,
  type SplitDir,
  type WorkspaceTab,
} from "../features/workspace/model/layout";
import {
  releaseNotesForVersion,
  releaseNotesTitle,
} from "./model/releaseNotes";
import { mergeOrderedSubset, orderByIds } from "../shared/lib/reorder";
import {
  addTerminalToDock,
  applyDockGridStyle,
  closeTerminalInDock,
  createProjectTerminal,
  findProjectTerminal,
  focusedDockTerminalId,
  isVerticalDock,
  mapProjectTerminal,
  nextDockTerminalTitle,
  patchProjectTerminals,
  reorderDockTerminals,
  selectDockTerminal,
  withDockOpen,
  withDockSide,
  withDockSize,
  type DockSide,
  type ProjectTerminalDock as ProjectTerminal,
} from "../features/projects/model/projectTerminal";
import {
  applyGroupedReorder,
  insertTabBesideActive,
  removeTabFromGroup,
  tabGroupProject,
} from "../features/workspace/model/tabGroups";
import { type WindowTransferPayload } from "./model/windowTransfer";
import {
  confirmCloseTerminal,
  confirmCloseTerminals,
} from "../features/terminal/model/terminalClose";
import {
  listRunningTerminals,
  newTerminalCwd,
  terminalTabLabel,
  type TerminalMetaPatch,
} from "../features/terminal/model/terminalTab";
import {
  applyHarnessEvent,
  applyHarnessEvents,
  outlivesTurn,
  finishExternalTurn,
  appendUser,
  appendSteerUser,
  bindHarnessSession,
  transferHarnessSessionAccount,
  cancelHarnessTurn,
  canCompactHarnessContext,
  canRewindHarnessLastTurn,
  compactHarnessContext,
  rewindHarnessLastTurn,
  forgetHarnessSession,
  generateHelperTitle,
  generateHarnessBranchName,
  migrateMonoCodexSession,
  isLiveHarness,
  registerBuiltinHarnesses,
  respondHarnessApproval,
  respondHarnessForm,
  respondHarnessQuestion,
  keepHarnessQuestionOpen,
  runHarnessTextPrompt,
  sendHarnessTurn,
  steerHarnessTurn,
  startHarnessBridge,
  // NOTE: probeHarnessAvailability / refreshHarnessCatalogs are intentionally
  // NOT called during boot (see the removed cold-start effect below). Live
  // provider discovery starts only on explicit provider interaction (model
  // picker, provider row visit, manual Recheck) or when an operation needs
  // the runtime. The one exception is runProviderCheck (providerCheck.ts):
  // a light check 2 s after mount, which the user can turn off in Settings.
  stopHarnessSession,
  configureHarnessIdlePark,
  stopHarnessTextPrompts,
  stopStreaming,
  pickTextHarness,
  type ApprovalDecision,
  type ApprovalScope,
  type HarnessEvent,
  type McpFormReply,
  type UserQuestionReply,
} from "../integrations/harness";
import { supportsHarnessLogin } from "../integrations/harness/core/authSupport";
import {
  appendPreparingHandoff,
  buildDeterministicHandoff,
  buildHandoffComposerCard,
  chooseHandoffBrief,
  completeHandoff,
  consumeHandoff,
  HANDOFF_TITLE,
  handoffTurnCard,
  isPreparingHandoff,
  pendingHandoff,
  pendingComposerSwitch,
  planComposerSwitch,
  sessionChildHarnesses,
  sessionThroughTurn,
  shouldAskOutgoingAgent,
  type HandoffComposerCard,
  userMessagesAfterHandoff,
  wrapHandoffPrompt,
} from "../features/sessions/model/handoff";
import { requestOutgoingHandoff } from "../features/sessions/model/handoffTurn";
import {
  buildQuickCard,
  continueFacts,
  estimateTokens,
  wrapContinuePrompt,
  type ContinueChoice,
} from "../features/sessions/model/continueCard";
import { prepareContinueCard } from "../integrations/harness/core/continueHelper";
import {
  applyBtwHarnessEvent,
  btwTurnHarness,
  buildBtwPrompt,
  replaceBtwThread,
  sealBtwResponseBlocks,
  supportsBtwHarness,
} from "../features/sessions/model/btw";

import { trackSessionEdits } from "../features/sessions/model/sessionEditTracking";
import { isEditTool } from "../integrations/harness/core/preview";
import { sessionEditPaths } from "../features/sessions/model/checkpointEdits";
import { useSessionChangeTotals } from "../features/sessions/ui/SessionReview";
import {
  createEditedResendAttempt,
  createEditedResendCoordinator,
  lastUserTurnBlock,
} from "../features/sessions/model/editLastTurn";
import {
  beginSessionTurn,
  finishSessionTurn,
  applySessionCheckpoint,
  forgetSessionCheckpoint,
  flushSessionCheckpoint,
  keepSessionChanges,
  notifyReviewChanged,
  sessionCheckpointCleanupSafe,
} from "../features/sessions/model/checkpoint";
import { notifyDirsChanged } from "../features/files/model/fileTree";
import {
  invalidateWatchedFiles,
  nudgeWatchedFiles,
} from "../features/files/model/fileWatch";
import {
  type EditorNavigationTarget,
  type OpenFileFn,
} from "../features/search/model/search";
import {
  defaultSessionChoice,
  mergeModelSettings,
  nativeModelId,
  preferredModelSettings,
  resolveModel,
  saveLastModelSettings,
  withoutClaudeExecution,
  saveRecentModelChoice,
} from "../features/sessions/model/models";

import {
  buildPlanPrompt,
  planTitle,
  planTurnKey,
  planTurnPrompt,
} from "../features/sessions/model/plan";
import {
  displayPath,
  isEqualOrInside,
  pathKey,
  projectName,
  rebasePath,
  resolveWorkspacePath,
} from "../shared/lib/paths";
import {
  rebaseProjectData,
  removeProjectData,
} from "../features/projects/model/projectData";
import {
  forgetProjectLocation,
  rememberProjectLocation,
  synchronizeProjectLocation,
} from "../features/projects/model/projectLocation";
import {
  archiveProject,
  forgetProject,
  lastProjectPath,
  loadRecents,
  loadPinnedProjects,
  isLocalProject,
  isRemoteProjectPath,
  looksLikeProject,
  normalizeProjectPath,
  projectRailItems,
  rememberProject,
  replaceProjectPath,
  sameProjectPath,
  savePinnedProjects,
} from "../features/projects/model/recents";
import {
  applyDetachPaneToTab,
  applyPlaceTabOnPane,
  applyPlaceSessionOnPane,
  filterTabsForProject,
  findOpenSessionTab,
  planWorkspaceTabClose,
  switchSessionInTab,
  workspaceTabCwd,
  workspaceTabWorktree,
  focusedWorkspaceTabCwd,
} from "../features/workspace/model/workspaceTabGroups";
import { applyAddToChatRequest } from "../features/sessions/model/addChatToWorkspace";
import { newWorkspaceSession } from "./model/newWorkspaceSession";
import {
  ADD_TO_CHAT_EVENT,
  type AddToChatRequest,
} from "../features/sessions/model/quoteDraft";
import { createSessionRemover } from "../features/sessions/model/sessionRemoval";
import {
  detachProviderConversation,
  openProviderConversation,
  setProviderConversationArchived,
  type NativeProvider,
  type ProviderConversation,
} from "../features/provider-sessions/model/providerSessions";
import {
  nativeHistoryStore,
  saveClaudeComposerSeed,
  seedClaudeComposerFromHistory,
} from "../features/provider-sessions/model/history";
import { prepareNativeInput } from "../features/provider-sessions/model/nativeInput";
import { liveNativeDependencies } from "../features/provider-sessions/model/providerActions";
import {
  changeClaudeRemoteControl,
  initializeNewClaudeRemoteControlPreference,
  persistClaudeRemoteControlEvent,
  removeClaudeRemoteControlPreference,
  restoreClaudeRemoteControlPreferences,
} from "../features/provider-sessions/model/remoteControl";
import { useEnabledNativeProviders } from "../features/provider-sessions/ui/useProviderConversations";
import { ResumeSessionDialog } from "../features/provider-sessions/ui/ResumeSessionDialog";
import { ContinueOnAccountDialog } from "../features/providers/ui/ContinueOnAccountDialog";
import {
  canContinueOnAccount,
  continueBlockedReason,
  continuedMarker,
  continueCostNote,
  continueClaudeSession,
  copyClaudeSession,
} from "../features/providers/model/continueOnAccount";
import {
  hasInteractiveClaude,
  interactiveClaudeExternalTurn,
  returnInteractiveClaudeToChat,
  stopInteractiveBackgroundTask,
} from "../integrations/harness/providers/claude/claudeInteractive";
import {
  interactiveTerminalSnapshot,
  pressInteractiveTerminalKey,
} from "../integrations/harness/providers/claude/claudeInteractiveTerminal";
import { emptyProviderListState } from "../features/provider-sessions/model/conversationStore";
import { CloudSessionDialog } from "../features/provider-sessions/ui/CloudSessionDialog";
import { useCloudRecords } from "../features/provider-sessions/ui/useCloudRecords";
import {
  CLOUD_LAUNCH_OUTCOME_EVENT,
  isCloudLaunchOutcome,
  type CloudLaunchOutcome,
} from "../features/provider-sessions/ui/useCloudLaunch";
import type { CloudSession } from "../features/provider-sessions/model/cloudSessions";
import { ProviderConversationList } from "../features/provider-sessions/ui/ProviderConversationList";
import { PROVIDER_LABEL } from "../features/provider-sessions/model/conversationSummary";
import type { ProviderRailEntry } from "./shell/ProviderRail";
import { shouldGenerateSessionTitle } from "../features/sessions/model/sessionTitle";
import {
  DEFAULT_PROVIDER_ACCOUNT_ID,
  providerAccountExists,
  providerAccountLabel,
  sameProviderAccountId,
  selectedProviderAccountId,
  supportsProviderAccounts,
  type ProviderAccountProvider,
} from "../features/providers/model/providerAccounts";
import {
  HARNESSES,
  HARNESS_LABEL,
  HARNESS_TITLE,
  canReplaceSessionTitle,
  formatSessionTitle,
  isScratchCwd,
  sessionNeedsInput,
  newDefaultSession,
  newSession,
  retargetSessionToProject,
  removeSessionDraft,
  sessionDisplayTitle,
  sessionDraftBlock,
  sessionWorkCwd,
  titleFromPrompt,
  type Attachment,
  type Block,
  type BtwThread,
  type ComposerTurnOptions,
  type HarnessId,
  type LinkedWorkItem,
  type ModelTarget,
  type PlanBuildTarget,
  type QueuedMessage,
  type RuntimeMode,
  type SecondOpinionMeta,
  type MonoSpawnedSession,
  type Session,
  type UsageLimit,
  type WorkspaceMode,
  hasPendingApproval,
} from "../features/sessions/model/session";

import {
  appendQueuedMessage,
  beginQueuedSteerCancellation,
  canDispatchQueuedHead,
  dismissUsageLimitNotice,
  canSteerQueuedHead,
  dequeueQueuedMessage,
  finishQueuedSteerCancellation,
  orchestrateTurnCompletion,
  prepareUsageLimitContinue,
  queuedMessageForSubmit,
  releaseHeldQueue,
} from "../features/sessions/model/messageQueue";
import { deliverQueuedFollowUp } from "../features/sessions/model/queuedFollowUp";
import {
  USAGE_LIMIT_RESUME_GRACE_MS,
  resumeUsageLimitedSession,
  usageLimitResumeDue,
  withUsageLimitAccount,
} from "../features/sessions/model/usageLimit";
import {
  fetchClaudeRateLimits,
  fetchCodexRateLimits,
} from "../features/providers/model/rateLimitsFetch";
import { exhaustedWindowResetAt } from "../features/providers/model/rateLimits";
import { dropContextWindow } from "../features/sessions/model/contextUsage";
import {
  discardDraftSessionRecord,
  deleteSession,
  getSession,
  readSession,
  repairSession,
  applySessionRepair,
  listLinkedSessions,
  listScratchSessions,
  listSidechatSessions,
  listSessionsByProject,
  persistFingerprint,
  rebaseProjectSessions,
  replaceInFlightSessions,
  shouldScheduleSessionPersist,
  saveWorkspaceSnapshot,
  setSessionArchived,
  setSessionLinkedWorkItem,
  setSessionPinned,
  shouldPersistSession,
  upsertSession,
  flushSessionWrites,
  type SessionSummary,
  upsertNativeResumeSession,
} from "../features/sessions/data/sessionStore";
import { rememberLoadedSession } from "../features/sessions/data/sessionCache";
import {
  TranscriptPool,
  TranscriptPoolOutlet,
} from "../features/sessions/ui/TranscriptPool";
import { syncDockBadge } from "../features/notifications/model/dockBadge";
import {
  liveAgentsFromSessions,
  type LiveAgent,
} from "../features/sessions/model/liveAgents";
import { hiddenApprovalNotices } from "../features/notifications/model/approvalToast";
import { useSessionReminders } from "../features/notifications/hooks/useSessionReminders";
import { ReminderNotices } from "../features/sessions/ui/ReminderNotices";
import { useUnseenFinishedSessions } from "../features/sessions/hooks/useUnseenFinishedSessions";
import { useUnseenReplyCounts } from "../features/sessions/hooks/useUnseenReplyCounts";
import {
  loadNotificationsEnabled,
  NOTIFICATION_CLICK_EVENT,
  announceSessionFailed,
  announceSessionFinished,
  probeNotificationPermission,
  setWindowFocused,
} from "../features/notifications/model/notifications";
import { useInputNotifications } from "../features/notifications/hooks/useInputNotifications";
import { archiveFocusedSession } from "../features/sessions/model/archiveShortcut";
import {
  adjacentItemId,
  deferUnhandledEscape,
  focusedBusyAgentSessionId,
  shouldHandleListNavigation,
  shouldStopFocusedTurnOnEscape,
  tabCommand,
  tabCommandForKeybinding,
  tabCommandKeybinding,
} from "../features/workspace/model/tabKeys";
import {
  canTabVisitBack,
  canTabVisitForward,
  emptyTabVisitHistory,
  pruneTabVisitHistory,
  recordTabVisit,
  tabVisitBack,
  tabVisitForward,
  type TabVisitHistory,
} from "../features/workspace/model/tabVisitHistory";
import { preparePrompt } from "../features/sessions/model/promptPreparation";
import {
  consumeOperatorCommand,
  operatorEnabledInThread,
  tasksEnabledInThread,
  visualModeInThread,
  visualThreadStarted,
} from "../features/sessions/model/operatorCommand";
import { linkTaskTurn, updateSessionPanel } from "../features/sessions/model/sessionPanel";
import {
  forgetTasksContext,
  latestUserTurnId,
  recordTasksContext,
  tasksContextDue,
  tasksContextReceipt,
  tasksModeContext,
} from "../features/tasks/sessionTasks";
import {
  forgetVisualContext,
  loadVisualDefault,
  recordVisualContext,
  visualContextDue,
  visualContextReceipt,
  type VisualMode,
} from "../features/visual/model/visualAnswers";
import { recordVisualCost, visualTurnCost } from "../features/visual/model/visualCost";
import { planSendAsTask, sendAsTask } from "../features/tasks/sendAsTask";
import {
  GO_ON_DEFAULT_CAP,
  GO_ON_IDLE,
  clampGoOnCap,
  endGoOn,
  goOnImageAssets,
  goOnMessage,
  goOnStep,
  goOnSummary,
  startGoOn,
  type GoOnEndReason,
  type GoOnRun,
} from "../features/tasks/goOn";
import {
  createMono,
  findMono,
  monoWorksOn,
  isMonoSession,
  listMonos,
  loadOpenMono,
  monoForSession,
  monoLook,
  monosSnapshot,
  monoState,
  removeMono,
  saveOpenMono,
  subscribeMonos,
  type MonoState,
} from "../features/monos/model/mono";
import {
  loadMonoFiles,
  MONO_PROMPT_VERSION,
  planAgentContext,
  monoContext,
  monoTurn,
  readAgentFile,
  recordAgentContext,
  writeAgentFile,
} from "../features/monos/model/monoFiles";
import { useMonoHabits } from "./hooks/useMonoHabits";
import { useFloatingMono } from "./hooks/useFloatingMono";
import {
  dropRelays,
  habitPostsContext,
  habitRunMono,
  isHabitRun,
  noteHabitRunLaunch,
  relayApproval,
  takeRelayedApproval,
  loadHabits,
  unseenHabitPosts,
  updateHabits,
} from "../features/monos/model/monoHabits";
import {
  loadMonoRotation,
  planRotation,
  rotationReason,
  saveMonoRotation,
} from "../features/monos/model/monoRotation";
import {
  detachMonoTabs,
  ensureMonoSession,
  resetMonoSession,
} from "../features/monos/model/monoWorkspace";
import {
  warmNativeSkills,
  isNativeCommandPrompt,
} from "../features/skills/model/skills";
import { nativeSkillContextForSession } from "../features/sessions/model/sessionSkills";
import {
  loadSessionFolders,
  placeSessionInFolder,
  saveSessionFolders,
  type SessionFolderTarget,
} from "../features/sessions/model/sessionFolders";
import {
  ADD_NOTE_TO_CHAT_EVENT,
  NOTES_CHANGED_EVENT,
  composeNoteMessage,
  loadNotes,
  noteCardMeta,
  upsertNote,
  type NoteComposerCard,
} from "../features/notes";
import { automationSubmissionPrompt } from "../features/automations/model/automations";
import {
  getArtifact,
  saveArtifact,
  artifactCards,
  recordArtifactCard,
  removeArtifactCard,
  ARTIFACT_DELETED_EVENT,
} from "../features/artifacts/artifacts";
import type { MonoChangesRequest } from "../features/monos/ui/MonoChangesView";
import {
  claimDueAutomations,
  listAutomations,
  recoverAutomationRuns,
  updateAutomationRun,
  type Automation,
  type AutomationRun,
} from "../features/automations/model/automations";
import {
  OPEN_NOTIFICATION_SESSION_EVENT,
  recordAutomationNotification,
} from "../features/notifications/model/notificationCenter";
import { useQuickComposerLaunches } from "../features/quick-composer/hooks/useQuickComposerLaunches";
import { useShareBarShortcut } from "../features/mobile/hooks/useShareBarShortcut";
import type { QuickLaunch } from "../features/quick-composer/model/quickComposer";
import { claimInboxAutomationRuns } from "../features/automations/model/automationEvents";
import {
  SECOND_OPINION_TITLE,
  buildSecondOpinionRequest,
  harnessForTurn,
  secondOpinionSessionTitle,
  turnEditedFiles,
  turnUserRequest,
} from "../features/sessions/model/secondOpinion";

import { PaneTree } from "../features/workspace/ui/PaneTree";
import { SessionPane } from "../features/sessions/ui/SessionPane";
import { useSessionBoard } from "../features/session-board/useSessionBoard";
import {
  boardLane,
  boardRunId,
  forgetBoardSession,
  recordBoardOutcome,
} from "../features/session-board/sessionBoard";
import {
  FOCUS_GRID_AUTO_COLUMNS,
  addToFocusGrid,
  focusGridHas,
  focusGridIds,
  loadFocusGrid,
  pruneFocusGrid,
  removeFromFocusGrid,
  saveFocusGrid,
  swapInFocusGrid,
  visibleFocusGrid,
  type FocusGrid,
} from "../features/focus/model/focusGrid";
import { focusAfterClose } from "../features/focus/model/focusGroups";
import { FocusView } from "../features/focus/ui/FocusView";
import { ZenMonoChat } from "../features/zen/ui/ZenMonos";
import { ZenView } from "../features/zen/ui/ZenView";
import {
  EMPTY_ZEN_GRID,
  ZEN_FADE_IN_MS,
  ZEN_FADE_OUT_MS,
  ZEN_WIDE_MIN_WIDTH,
  zenEntryGrid,
  zenGridOf,
  zenIds,
  zenNormalize,
  zenPut,
  zenRows,
  zenShow,
  type ZenAt,
  type ZenTool,
} from "../features/zen/model/zenPanes";
import { zenChatSources, zenChats } from "../features/zen/model/zenRecent";
import {
  loadZenBounds,
  loadZenPinned,
  loadZenRestore,
  loadZenWiden,
  narrowedZenBounds,
  prefersReducedMotion,
  saveZenBounds,
  saveZenPinned,
  saveZenRestore,
  saveZenWiden,
  zenWindowEnter,
  zenWindowExit,
  zenWindowNarrow,
  zenWindowPin,
  zenWindowWiden,
  type ZenWiden,
} from "../features/zen/model/zenWindow";
import {
  loadFileOpeningBehavior,
  loadSessionOpeningBehavior,
  resolveOpeningBehavior,
} from "../features/settings/model/openingBehavior";
import {
  protectSessionOpening,
  restoreComposerInput,
} from "../features/sessions/model/draftCache";
import { SessionSurface } from "../features/sessions/ui/SessionSurface";
import { ProjectTerminalDock } from "../features/terminal/ui/ProjectTerminalDock";
import { lazySurface } from "../shared/ui/lazySurface";
import { runClickupAction } from "../features/clickup/model/clickupAgent";
import { clickupApi } from "../features/clickup/model/clickupApi";
import { loadClickupConfig } from "../features/clickup/model/clickupConfig";
import { clickupStore } from "../features/clickup/model/clickupStore";
import {
  useActivityRecorder,
  useTrackerEnabled,
} from "../features/activity/model/useActivityRecorder";
import {
  loadActivityLog,
  loadActivityWatch,
  loadPhoneSummary,
  loadTrackerEnabled,
  tzOffsetMinutes,
} from "../features/activity/model/activity";
import {
  activityAskContext,
  buildActivityReadResult,
} from "../features/activity/model/activityRead";
import {
  askRegistrySnapshot,
  isActivityAskSession,
  lastOpenAskId,
  pruneAskRegistry,
  registerAskSession,
  saveLastOpen,
  subscribeAsk,
  unregisterAskSession,
} from "../features/activity/model/activityAsk";
import { useStartupProviderCheck } from "../features/providers/model/useStartupProviderCheck";
import { OPEN_PROVIDER_SETTINGS_EVENT } from "../features/providers/ui/ProviderCheckIndicator";
import { preloadNavigationWhenIdle } from "./model/preloadNavigation";
import { requestTranscriptJump } from "../features/sessions/model/transcriptJump";
import type { SettingsAnchor } from "../features/settings/ui/SettingsView";
import { OPEN_CLOUD_SYNC_EVENT } from "../features/cloud-sync/model/cloudSync";
import {
  OPEN_CONNECTIONS_EVENT,
  OPEN_REMOTE_PROJECT_EVENT,
  REMOTE_HISTORY_UPDATED,
  cachedRemoteSessionSummary,
  rememberRemotePendingWorktree,
  rememberRemoteSession,
  remotePendingWorktree,
  remoteTabCwd,
  remoteSessionFor,
} from "../features/connections/model/connections";
import {
  buildRemotePlan,
  remoteSessionActions,
} from "../features/connections/model/remoteSessionActions";
import { remoteSessionState } from "../features/connections/model/remoteSessionState";
import { findRemoteSessionTab } from "../features/connections/model/remoteSessionTabs";
import {
  remotePath,
  remoteProjectFor,
  remoteSessionGitCwd,
} from "../features/connections/model/remoteProjects";
import type { HostSession } from "../features/connections/model/protocol";
import { AddRemoteProjectDialog } from "../features/connections/ui/AddRemoteProjectDialog";
import type { ConnectableInboxSource } from "../features/inbox/model/inboxFilters";
import type { InboxSessionPortal } from "../features/inbox/ui/InboxDiscussionPanel";
import { inboxAskKey, inboxAskPrompt } from "../features/inbox/model/inboxAsk";
import {
  formatCodeReviewReport,
  formatReviewFixMessage,
  githubWorkItemThread,
  inboxComposerCard,
  type CodeReviewReport,
  type InboxItem,
} from "../features/inbox/model/githubTasks";
import {
  linkedWorkItemFromAutomationEvent,
  linkedWorkItemFromInboxItem,
  resolveLinkedWorkItem,
} from "../features/sessions/model/sessionWorkItem";
import {
  completeLinkedWorkItemUpdateCard,
  failLinkedWorkItemUpdateCard,
  pendingLinkedWorkItemUpdateCard,
  type LinkedWorkItemUpdateCard,
} from "../features/inbox/model/linkedWorkItemActivity";
import type { LinkedSessionUpdate } from "../features/inbox/model/linkedSessionUpdates";
import { markLinkedSessionUpdateSeen } from "../features/inbox/model/linkedSessionSeen";
import { inboxTrackerDescription } from "../features/inbox/model/inboxContext";
import {
  gitlabWorkItemDetails,
  peekGitlabWorkItemDetails,
} from "../features/inbox/model/gitlab";
import {
  azureDevOpsWorkItemDetails,
  peekAzureDevOpsWorkItemDetails,
} from "../features/inbox/model/azureDevOps";
import {
  loadRemoteControlSessions,
  loadRemoteControlChoices,
  loadCloseToTray,
  loadAutosave,
  loadCollapsedProjectRailMode,
  loadFileTabMode,
  loadLiveAgentsEnabled,
  loadLearnEnabled,
  loadNotesEnabled,
  loadSessionManagerInSidebar,
  loadMonosEnabled,
  subscribeMonosEnabled,
  loadDiffViewer,
  loadFollowUpBehavior,
  loadIdleAgentLimit,
  loadKeybindingOverrides,
  loadSettingsSection,
  keybindingPressed,
  matchCustomKeybinding,
  saveSettingsSection,
  saveAutosave,
  subscribeLiveAgentsEnabled,
  subscribeLearnEnabled,
  subscribeNotesEnabled,
  subscribeSessionManagerInSidebar,
  type CollapsedProjectRailMode,
  type SettingsSectionId,
  type FollowUpBehavior,
} from "../features/settings/model/settings";
import {
  handleEditorFindKey,
  openFindInActiveEditor,
} from "../features/files/editor/editorSearch";

import {
  mergeHistorySummary,
  mergeProjectHistorySummary,
  replaceProjectHistory,
  historyWithLiveSessions,
  scratchChatSummaries,
  sameSessionSummaries,
  summaryFromSession,
} from "../features/sessions/data/sessionHistory";
import {
  CONTINUE_PROMPT,
  canAutoContinue,
  inFlightRefs,
  inFlightSnapshotKey,
  shouldWriteInFlightSnapshot,
} from "../features/sessions/model/inFlight";
import {
  isBlankSession,
  reconcileProjectReturn,
  type ProjectReturnMemory,
} from "../features/projects/model/projectReturn";
import {
  planProjectOpenRun,
  type ProjectOpenStep,
} from "../features/projects/model/projectOpenRun";
import {
  collectWorkspaceSnapshot,
  workspaceSnapshotKey,
} from "../features/workspace/model/workspaceSnapshot";
import type { InstalledUpdate } from "./model/updateNotice";
import {
  bindResumedSessions,
  closeBusyWindow,
  closeCurrentWindow,
  confirmReload,
  hasInFlightSessions,
  hideCurrentWindow,
  isAppQuitting,
  persistLiveTranscripts,
  persistQuitState,
  reapWindowRuntime,
  setQuitWorkspace,
  type ResumedWorkspace,
} from "./model/appLifecycle";
import { type ReviewIssue } from "../features/inbox/model/githubTasks";
import { type RecentProject } from "../features/projects/model/recents";
import { queuePersistFingerprint } from "../features/sessions/data/sessionStore";
import {
  SidechatSubmitPreflight,
  createSidechatSession,
  sidechatContextForSend,
} from "../features/sessions/model/sidechatSubmit";
import {
  moveBranchForkAccount,
  pendingClaudeFork,
  planBranch,
} from "../features/sessions/model/branchPlan";
import { saveSessionLink } from "../features/sessions/model/sessionLinks";
import { sendBranchTurn } from "../features/sessions/model/branchFlow";
import {
  HarnessRemoteControlError,
  type HarnessSessionInput,
  type NativeForkRequest,
} from "../integrations/harness/core/types";
import { settleQueuedSteerCancellations } from "../features/sessions/model/messageQueue";
import {
  canSteerSession,
  hasStaleExternalTurn,
  isInteractiveClaudeSession,
  isInteractiveClaudeWorkingElsewhere,
} from "../features/sessions/model/steerSupport";
import {
  isSessionWorking,
  workingProjectPaths,
} from "../features/sessions/model/workingSessions";
import { isProviderFailureText } from "../features/sessions/model/plan";
import { QueueDurabilityScheduler } from "../features/sessions/model/queueDurability";
import {
  forgetTerminal,
  startTerminal,
} from "../features/sessions/model/terminalLifecycle";
import { latestTurnNeedsHarnessLogin } from "../integrations/harness/core/authSupport";
import { refreshHarnessCatalogs } from "../integrations/harness/core/registry";
import { killPty } from "../platform/tauri/pty";
import { disappearedTerminalIds } from "../features/workspace/model/terminalPanes";

const SearchView = lazySurface(
  async () => {
    const module = await import("../features/search/ui/SearchView");
    return { default: module.SearchView };
  },
  { suspense: false },
);
const SettingsView = lazySurface(
  async () => {
    const module = await import("../features/settings/ui/SettingsView");
    return { default: module.SettingsView };
  },
  { suspense: false },
);
const InboxView = lazySurface(
  async () => {
    const module = await import("../features/inbox/ui/InboxView");
    return { default: module.InboxView };
  },
  { suspense: false },
);
const LinkedWorkItemPanel = lazySurface(async () => {
  const module = await import("../features/inbox/ui/InboxView");
  return { default: module.LinkedWorkItemPanel };
});
const SessionBoardView = lazySurface(async () => {
  const module = await import("../features/session-board/ui/SessionBoardView");
  return { default: module.SessionBoardView };
});
const TasksView = lazySurface(async () => {
  const module = await import("../features/tasks/ui/TasksView");
  return { default: module.TasksView };
});
const NotesView = lazySurface(
  async () => {
    const module = await import("../features/notes/ui/NotesView");
    return { default: module.NotesView };
  },
  { suspense: false },
);
// Fork (L-529): the Resources library.
const ResourcesView = lazySurface(
  async () => {
    const module = await import("../features/resources/ui/ResourcesView");
    return { default: module.ResourcesView };
  },
);
// Fork (L-565): practise design, product and technical words.
const LearnView = lazySurface(
  async () => {
    const module = await import("../features/learn/ui/LearnView");
    return { default: module.LearnView };
  },
);
const ActivityView = lazySurface(
  async () => {
    const module = await import("../features/activity/ui/ActivityView");
    return { default: module.ActivityView };
  },
  { suspense: false },
);
const AutomationsView = lazySurface(
  async () => {
    const module = await import("../features/automations/ui/AutomationsView");
    return { default: module.AutomationsView };
  },
  { suspense: false },
);
// Fork (L-194): Excalidraw is heavy, so the Whiteboard loads on first open
// only and stays out of the idle preload.
const WhiteboardView = lazySurface(
  async () => {
    const module = await import("../features/whiteboard/ui/WhiteboardView");
    return { default: module.WhiteboardView };
  },
  { suspense: false },
);
// Fork (L-381): ClickUp loads on first open.
const ClickupView = lazySurface(
  async () => {
    const module = await import("../features/clickup/ui/ClickupView");
    return { default: module.ClickupView };
  },
  { suspense: false },
);
// Fork (L-203): the Browser tab loads on first open.
const BrowserView = lazySurface(
  async () => {
    const module = await import("../features/browser/ui/BrowserView");
    return { default: module.BrowserView };
  },
  { suspense: false },
);
// Fork (L-207): the Browser beside the chat, loaded on first open.
const BrowserSidePanel = lazySurface(
  async () => {
    const module = await import("../features/browser/ui/BrowserSidePanel");
    return { default: module.BrowserSidePanel };
  },
  { suspense: false },
);

type LinkedWorkItemPanelState = {
  item: LinkedWorkItem;
  sessionId: string;
  cwd: string;
};

type SubmitOptions = ComposerTurnOptions & {
  ciRepair?: CiRepairRequest;
  /** Saved alongside the user turn; does not replace the submitted prompt. */
  ciContext?: string;
  secondOpinion?: SecondOpinionMeta;
  followUpBehavior?: FollowUpBehavior;
  noteCard?: NoteComposerCard;
  handoffCard?: HandoffComposerCard;
  queuedMessageId?: string;
  planBlockId?: string;
  buildTarget?: PlanBuildTarget;
  managed?: boolean;
  orchestrationRetry?: OrchestrationProposal;
  appRequestId?: string;
  /** An app request that may arrive mid-turn, steering or queuing as one typed here would. */
  followsUp?: boolean;
  monoSessionCompletion?: Block["monoSessionCompletion"];
  onSettled?: (outcome: ControlOutcome) => void;
  /** Generate a fresh title even when this is not the session's first turn. */
  refreshTitle?: boolean;
  /** Internal guard for the retry after resolving a renamed project. */
  projectLocationReady?: boolean;
  /** Internal source snapshot prepared before submitting a saved sidechat turn. */
  sidechatContextPrepared?: {
    sourceTitle: string;
    sourceContext?: string;
  };
};

/** Submit options a plain typed message may carry; anything else stays in MonoCode (L-449). */
const ASIDE_PLAIN_SEND = new Set(["appRequestId", "followsUp", "intent", "followUpBehavior", "queuedMessageId"]);

type Submit = (
  sessionId: string,
  text: string,
  attachments?: Attachment[],
  options?: SubmitOptions,
) => SubmissionAcceptance;

function setsEqual<T>(a: Set<T>, b: Set<T>): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
}

function userTurnCards(
  noteCard: NoteComposerCard | undefined,
  secondOpinion?: SecondOpinionMeta,
) {
  if (!noteCard && !secondOpinion) return undefined;
  return {
    ...(secondOpinion ? { secondOpinion } : {}),
    ...(noteCard ? { noteCard: noteCardMeta(noteCard) } : {}),
  };
}

function withHarnessChoice(
  session: Session,
  harness: HarnessId,
  model: string,
  modelSettings: Record<string, string>,
): Session {
  return {
    ...session,
    harness,
    model,
    modelSettings,
    title:
      session.blocks.length === 0
        ? HARNESS_LABEL[harness]
        : formatSessionTitle(
            harness,
            sessionDisplayTitle(session.title, session.harness),
          ),
    ...(session.model === model
      ? {}
      : { context: dropContextWindow(session.context) }),
    ...(session.harness === harness
      ? {}
      : { providerSessionId: undefined, providerAccountId: undefined }),
  };
}

function withPlanBuildTarget(
  session: Session,
  target: PlanBuildTarget,
): Session {
  const resolved = resolveModel(target.harness, target.model);
  const modelSettings = mergeModelSettings(resolved, target.modelSettings);
  const plan = planComposerSwitch(session, target.harness);
  const next = withHarnessChoice(
    session,
    target.harness,
    resolved.id,
    modelSettings,
  );

  if (plan.kind === "arm") {
    return { ...next, pendingSwitch: plan.pending };
  }
  if (plan.kind === "revert") {
    return {
      ...next,
      pendingSwitch: undefined,
      ...(plan.restoreProviderSessionId
        ? { providerSessionId: plan.restoreProviderSessionId }
        : { providerSessionId: undefined }),
      ...(plan.restoreProviderAccountId
        ? { providerAccountId: plan.restoreProviderAccountId }
        : { providerAccountId: undefined }),
    };
  }
  if (plan.kind === "empty") {
    return { ...next, pendingSwitch: undefined };
  }
  return next;
}

/** Chats Focus mode adds by itself: not Monos, workers, hidden or temporary runs. */
function isFocusEligible(session: Session): boolean {
  return (
    !session.ephemeral &&
    !session.inboxAsk &&
    !session.sidebarHidden &&
    !session.orchestrationLeadId &&
    !isMonoSession(session.id)
  );
}

/** Set once this page has restored a window that closed while in Zen. */
let zenStartupRestoreDone = false;

/** This window's label, which keys Zen's saved full-size bounds (L-230). */
function zenWindowLabel(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "main";
  }
}

function openSessionIds(tabs: WorkspaceTab[]): Set<string> {
  const ids = new Set<string>();
  for (const tab of tabs) {
    for (const id of leafIds(tab.layout)) ids.add(id);
  }
  return ids;
}

function filesInWorkspaceTabs(tabs: readonly WorkspaceTab[]): FilePaneTab[] {
  return tabs.flatMap((tab) => [
    ...tab.editorPanes.flatMap((pane) => pane.files),
    ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
  ]);
}

/** Stable empty tab list for the title bar while a Mono is in full view. */
const NO_TITLE_TABS: [] = [];

/** Native sheet. `window.confirm` is swallowed when a macOS menu accelerator fires. */
function confirmDiscardUnsaved(message: string): Promise<boolean> {
  return ask(message, { title: "MonoCode", kind: "warning" });
}

function titleTabsEqual(a: TitleTab[], b: TitleTab[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((tab, index) => {
    const other = b[index];
    return (
      other != null &&
      tab.id === other.id &&
      tab.appView === other.appView &&
      tab.mono?.mascot === other.mono?.mascot &&
      tab.mono?.color === other.mono?.color &&
      tab.mono?.status === other.mono?.status &&
      tab.project === other.project &&
      tab.title === other.title &&
      tab.sessionCount === other.sessionCount &&
      tab.dirty === other.dirty &&
      tab.more.join("\u0000") === other.more.join("\u0000") &&
      tab.harnesses.join("\u0000") === other.harnesses.join("\u0000") &&
      tab.busyHarnesses.join("\u0000") === other.busyHarnesses.join("\u0000") &&
      (tab.doneHarnesses ?? []).join("\u0000") ===
        (other.doneHarnesses ?? []).join("\u0000") &&
      tab.files.join("\u0000") === other.files.join("\u0000") &&
      tab.multiPane === other.multiPane &&
      tab.fileFocused === other.fileFocused &&
      tab.blank === other.blank &&
      tab.terminal === other.terminal &&
      tab.previewFileId === other.previewFileId &&
      tab.groupId === other.groupId
    );
  });
}

export type OpenSessionDiffOptions = {
  sessionId: string;
  cwd: string;
};

export type OpenFileDiffOptions = {
  kind?: "staged" | "unstaged";
  status?: string;
  cwd?: string;
};

export type OpenDiffOptions = OpenSessionDiffOptions | OpenFileDiffOptions;

export function isSessionDiffOptions(
  options?: OpenDiffOptions,
): options is OpenSessionDiffOptions {
  return (
    typeof options === "object" &&
    options !== null &&
    "sessionId" in options &&
    typeof options.sessionId === "string"
  );
}

interface QueueSchedulerFactoryOptions {
  getSession: (id: string) => Session | undefined;
  writeSession: (session: Session) => Promise<SessionSummary | null>;
  onPersisted: (session: Session, summary: SessionSummary) => void;
}

function createQueueScheduler(
  options: QueueSchedulerFactoryOptions,
): QueueDurabilityScheduler {
  return new QueueDurabilityScheduler(options);
}

// Register capabilities before composer hooks choose their discovery strategy.
registerBuiltinHarnesses();

type AppProps = {
  windowTransfer?: WindowTransferPayload | null;
  resumed?: ResumedWorkspace | null;
  installedUpdate?: InstalledUpdate | null;
  history?: SessionSummary[];
  historyCwd?: string | null;
};

/** The worktree a project's workspace currently shows. */
function currentWorkspace(project: string): string {
  return worktreeFocus(project)?.path ?? project;
}

export default function App(props: AppProps) {
  return (
    <Suspense fallback={null}>
      <Workspace {...props} />
    </Suspense>
  );
}

function Workspace({
  windowTransfer = null,
  resumed = null,
  installedUpdate = null,
  history: bootHistory = [],
  historyCwd: bootHistoryCwd = null,
}: AppProps) {
  const [projectCwd, setProjectCwd] = useState(
    () =>
      windowTransfer?.projectCwd ??
      resumed?.projectCwd ??
      lastProjectPath() ??
      "~",
  );
  const [recents, setRecents] = useState(() =>
    resumed?.projectCwd && looksLikeProject(resumed.projectCwd)
      ? rememberProject(resumed.projectCwd)
      : loadRecents(),
  );
  const [seed] = useState(() => {
    const cwd = lastProjectPath() ?? "~";
    const session = newDefaultSession(cwd);
    const tab = newTab(session.id);
    return { session, tab };
  });
  const { sessions, setSessions, sessionsRef, store: sessionState } =
    useWorkspaceSessionState(
      () => windowTransfer?.sessions ?? resumed?.sessions ?? [seed.session],
    );
  const [sessionDeleteDialog, setSessionDeleteDialog] = useState<{
    title: string;
    unusedWorktree: string;
    resolve: (choice: SessionDeleteChoice) => void;
  }>();
  // Fork (L-469): deleting a no-project chat whose folder holds files.
  const [chatFilesDialog, setChatFilesDialog] = useState<{
    title: string;
    fileCount: number;
    folder: string;
    resolve: (confirmed: boolean) => void;
  }>();
  const switchingWorktrees = useRef(new Map<string, string>());
  const removingWorktreePaths = useRef(new Set<string>());
  const deleteConfirmationPending = useRef(false);
  const [tabs, setTabs] = useState<WorkspaceTab[]>(
    () => windowTransfer?.tabs ?? resumed?.tabs ?? [seed.tab],
  );
  const [projectTerminals, setProjectTerminals] = useState<ProjectTerminal[]>(
    () => windowTransfer?.projectTerminals ?? resumed?.projectTerminals ?? [],
  );
  /** Dock side a brand-new project's terminal starts with, persisted in the workspace snapshot. */
  const [lastDockSide, setLastDockSide] = useState<DockSide | null>(
    () => resumed?.lastDockSide ?? null,
  );
  const lastDockSideRef = useRef(lastDockSide);
  lastDockSideRef.current = lastDockSide;
  const [projectTerminalFocused, setProjectTerminalFocused] = useState(false);
  const [activeTabId, setActiveTabIdState] = useState(
    () => windowTransfer?.activeTabId ?? resumed?.activeTabId ?? seed.tab.id,
  );
  const [monoViewId, setMonoViewId] = useState<string | null>(null);
  // A Mono opens with its overview beside the chat until it is hidden.
  const [monoOverviewOpen, setMonoOverviewOpen] = useState(true);
  const [monoOverviewTab, setMonoOverviewTab] =
    useState<MonoOverviewTab>("sessions");
  const monoOverviewOpenRef = useRef(monoOverviewOpen);
  monoOverviewOpenRef.current = monoOverviewOpen;
  const monoOverviewTabRef = useRef(monoOverviewTab);
  monoOverviewTabRef.current = monoOverviewTab;
  // The Mono whose settings dialog is open; another Mono's view closes it.
  const [monoSettingsFor, setMonoSettingsFor] = useState<string | null>(null);
  // A document opened from the chat shows on the overview's Documents tab,
  // the same page the tab opens it on.
  const onOpenMonoArtifact = useCallback((_sessionId: string, id: string) => {
    setMonoShownSession(null);
    setMonoOverviewDocument(id);
    setMonoOverviewTab("documents");
    setMonoOverviewOpen(true);
  }, []);
  // What the overview's Changes tab was last asked to show.
  const [monoChangesRequest, setMonoChangesRequest] =
    useState<MonoChangesRequest>({});
  useEffect(() => {
    const listening = listen<string>(
      ARTIFACT_DELETED_EVENT,
      ({ payload: id }) => {
        const previous = sessionsRef.current;
        const updated = previous.map((session) =>
          removeArtifactCard(session, id),
        );
        if (updated.some((session, index) => session !== previous[index])) {
          sessionsRef.current = updated;
          setSessions(updated);
        }
        setMonoOverviewDocument((current) => (current === id ? null : current));
      },
    );
    return () => {
      void listening.then((unlisten) => unlisten());
    };
  }, []);
  const [monoActivity, setMonoActivity] =
    useState<MonoActivitySelection | null>(null);
  // A launched session or a document open over the overview's list. Hiding
  // the overview leaves them, so it opens on its list again.
  const [monoShownSession, setMonoShownSession] = useState<string | null>(null);
  const [monoOverviewDocument, setMonoOverviewDocument] = useState<
    string | null
  >(null);
  useEffect(() => {
    if (monoOverviewOpen) return;
    setMonoShownSession(null);
    setMonoOverviewDocument(null);
  }, [monoOverviewOpen]);
  // Whether the shown session, rather than the Mono's chat, holds focus.
  const [monoShownSessionFocused, setMonoShownSessionFocused] = useState(false);
  const shownMonoSessionId =
    monoViewId && monoOverviewOpen && monoShownSession
      ? monoShownSession
      : undefined;
  const shownMonoSessionIdRef = useRef(shownMonoSessionId);
  shownMonoSessionIdRef.current = shownMonoSessionId;
  // A turn's activity shows on the overview's Activity tab; picking the shown
  // one again clears it.
  const onShowMonoActivity = useCallback(
    (sessionId: string, turnId: string, blocks: Block[]) => {
      const shown =
        monoOverviewOpenRef.current &&
        monoOverviewTabRef.current === "activity";
      setMonoShownSession(null);
      setMonoOverviewDocument(null);
      setMonoOverviewTab("activity");
      setMonoOverviewOpen(true);
      setMonoActivity((previous) =>
        shown && previous?.sessionId === sessionId && previous.turnId === turnId
          ? null
          : { sessionId, turnId, blocks },
      );
    },
    [],
  );
  const onShowMonoSessions = useCallback((_sessionId: string, _turnId: string, _blocks: Block[]): void => {
    setMonoShownSession(null);
    setMonoOverviewDocument(null);
    setMonoOverviewTab("sessions");
    setMonoOverviewOpen(true);
  }, []);
  const monoViewIdRef = useRef(monoViewId);
  monoViewIdRef.current = monoViewId;
  const monoViewRequest = useRef(0);
  const closeMonoView = useCallback(() => {
    monoViewRequest.current += 1;
    monoViewIdRef.current = null;
    saveOpenMono(undefined);
    setMonoViewId(null);
    setMonoActivity(null);
  }, []);
  const [composerFocused, setComposerFocused] = useState(() => {
    if (windowTransfer) return true;
    if (!resumed) return false;
    const tab =
      resumed.tabs.find((entry) => entry.id === resumed.activeTabId) ??
      resumed.tabs[0];
    return (
      !!tab && resumed.sessions.some((session) => session.id === tab.focusedId)
    );
  });
  const [composerFocusToken, setComposerFocusToken] = useState(0);
  // Focus mode (fork, L-123): running chats from every project side by side.
  // The workspace stays mounted underneath, so leaving restores it exactly.
  const [focusMode, setFocusMode] = useState(false);
  const focusModeRef = useRef(focusMode);
  focusModeRef.current = focusMode;
  const [focusModeGrid, setFocusModeGrid] = useState(loadFocusGrid);
  useEffect(() => saveFocusGrid(focusModeGrid), [focusModeGrid]);
  // Zen mode (fork, L-230): Focus mode as a narrow panel beside other apps.
  // It has its own grid (one column of one or two chats), so Focus's layout
  // is untouched, and Focus's upkeep runs on it through `setFocusGrid`.
  const [zenMode, setZenMode] = useState(false);
  const zenModeRef = useRef(zenMode);
  zenModeRef.current = zenMode;
  const [zenGrid, setZenGrid] = useState<FocusGrid>(EMPTY_ZEN_GRID);
  const [zenTool, setZenTool] = useState<ZenTool>("chat");
  const [zenPinned, setZenPinned] = useState(loadZenPinned);
  const zenPinnedRef = useRef(zenPinned);
  zenPinnedRef.current = zenPinned;
  const [zenMonoId, setZenMonoId] = useState<string | null>(null);
  const [zenMonoSessionId, setZenMonoSessionId] = useState<string | null>(
    null,
  );
  /** True while the window is changing size, so presses don't overlap. */
  const zenBusy = useRef(false);
  /** Whether Zen was entered from Focus, which leaving it returns to. */
  const zenWasFocus = useRef(false);
  const focusGrid = zenMode ? zenGrid : focusModeGrid;
  const setFocusGrid = useCallback((next: SetStateAction<FocusGrid>) => {
    if (!zenModeRef.current) {
      setFocusModeGrid(next);
      return;
    }
    // Zen keeps its rows; Focus's upkeep only swaps or drops chats in them.
    setZenGrid((grid) =>
      zenNormalize(typeof next === "function" ? next(grid) : next),
    );
  }, []);
  const [focusPaneChoice, setFocusPaneChoice] = useState<string>();
  // The chosen pane while it is still in the grid, else the first chat.
  const focusPaneId =
    focusPaneChoice && focusGridHas(focusGrid, focusPaneChoice)
      ? focusPaneChoice
      : focusGridIds(focusGrid)[0];
  const focusPaneIdRef = useRef(focusPaneId);
  focusPaneIdRef.current = focusPaneId;
  const focusGridRef = useRef(focusGrid);
  focusGridRef.current = focusGrid;
  const focusPaneSession = focusMode
    ? sessions.find((session) => session.id === focusPaneId)
    : undefined;
  const focusPaneCwd = focusPaneSession?.cwd;
  /** The workspace's project when Focus opened; leaving Focus restores it. */
  const focusEntryCwd = useRef<string | null>(null);
  // In Focus the project terminal follows the focused chat's project (L-136).
  useEffect(() => {
    if (!focusPaneCwd || !looksLikeProject(focusPaneCwd)) return;
    setProjectCwd(normalizeProjectPath(focusPaneCwd));
  }, [focusPaneCwd]);
  /** Focus grid chats stay mounted though no workspace tab holds them. */
  const focusShownIds = useMemo(
    () => new Set(focusMode ? focusGridIds(focusGrid) : []),
    [focusGrid, focusMode],
  );
  /** Columns the Focus view has room for, as it last measured. */
  const focusColumnCapRef = useRef(FOCUS_GRID_AUTO_COLUMNS);
  /** Tab id -> project name, kept in sync with the rendered title tabs. */
  const tabProjectsRef = useRef(new Map<string, string>());
  const displayedTabNavigation = useRef<{
    tabs: readonly TitleTab[];
    activeId: string;
    select?: (id: string) => void;
  }>({ tabs: [], activeId: "" });
  const projectOfTab = useCallback(
    (id: string) => tabProjectsRef.current.get(id),
    [],
  );
  const [projectRailOpen, setProjectRailOpen] = useState(loadProjectRailOpen);
  const [mode, setMode] = useState<AppMode>(loadAppMode);
  const [creatingChat, setCreatingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [sessionSidebarOpen, setSessionSidebarOpen] = useState(
    loadSessionSidebarOpen,
  );
  const enabledNativeProviders = useEnabledNativeProviders();
  const [resumeSessionOpen, setResumeSessionOpen] = useState(false);
  const [selectedProviderRaw, setSelectedProvider] =
    useState<NativeProvider | null>(null);
  const selectedProvider =
    selectedProviderRaw && enabledNativeProviders.includes(selectedProviderRaw)
      ? selectedProviderRaw
      : null;
  const cloudRecords = useCloudRecords(enabledNativeProviders);
  const [cloudDialog, setCloudDialog] = useState<{
    record: CloudSession;
    unsavedMessage?: string;
  } | null>(null);
  /** Saved per-chat Remote Control intent; live state lives on the session. */
  const [remoteControlDesired, setRemoteControlDesired] = useState<
    ReadonlySet<string>
  >(loadRemoteControlSessions);
  const remoteControlSeeded = useRef(new Set<string>());
  const [initialRemoteControlChoices] = useState(loadRemoteControlChoices);
  const remoteControlInitialized = useRef(initialRemoteControlChoices);
  const tabCloseScope = "project" as const;
  const currentProjectDock = findProjectTerminal(projectTerminals, projectCwd);
  const dockVisible = !!currentProjectDock?.open;
  const [filesSearchOpen, setFilesSearchOpen] = useState(false);
  const [searchFocusToken, setSearchFocusToken] = useState(0);
  const [searchViewOpen, setSearchViewOpen] = useState(false);
  const [searchViewFocusToken, setSearchViewFocusToken] = useState(0);
  const [inboxViewOpen, setInboxViewOpen] = useState(false);
  const [linkedWorkItemPanels, setLinkedWorkItemPanels] = useState<
    ReadonlyMap<string, LinkedWorkItemPanelState>
  >(() => new Map());
  const linkedWorkItemPanelRequest = useRef(0);
  const closeLinkedWorkItemPanel = useCallback((sessionId: string) => {
    linkedWorkItemPanelRequest.current += 1;
    setLinkedWorkItemPanels((current) => {
      if (!current.has(sessionId)) return current;
      const next = new Map(current);
      next.delete(sessionId);
      return next;
    });
  }, []);
  const [inboxAskPortal, setInboxAskPortal] =
    useState<InboxSessionPortal | null>(null);
  const openingInboxSessions = useRef(new Map<string, Promise<string>>());
  const [recordsViewOpen, setRecordsViewOpen] = useState(false);
  const [recordKind, setRecordKind] = useState<"notes" | "tasks" | "kanban" | "activity" | "resources" | "learn">(
    "notes",
  );
  /** The shared session composer in a modal: Session Manager drafts, or Task Manager "Work on…" (`task`). */
  const [todoComposer, setTodoComposer] = useState<{
    id: string;
    launch: QuickLaunch;
    editing?: boolean;
    revision?: string;
    task?: Task;
  } | null>(null);
  const boardOpen = recordsViewOpen && recordKind === "kanban";
  const notesViewOpen = recordsViewOpen && recordKind === "notes";
  const activityViewOpen = recordsViewOpen && recordKind === "activity";
  const resourcesViewOpen = recordsViewOpen && recordKind === "resources";
  const learnViewOpen = recordsViewOpen && recordKind === "learn";
  const [boardWorkspaceHost, setBoardWorkspaceHost] =
    useState<HTMLElement | null>(null);
  const [boardPaneVisible, setBoardPaneVisible] = useState(false);
  const boardStopRequests = useRef(new Map<string, string | undefined>());
  const sessionBoard = useSessionBoard(sessions);
  const recordKindRef = useRef(recordKind);
  recordKindRef.current = recordKind;
  const [automationsViewOpen, setAutomationsViewOpen] = useState(false);
  const [whiteboardViewOpen, setWhiteboardViewOpen] = useState(false);
  // Fork (L-394): app actions run from a listener set up before onOpenWhiteboard exists.
  const openWhiteboardRef = useRef<() => void>(() => undefined);
  // Fork (L-391): dot on the sidebar's Whiteboard when a reply lands while it is closed.
  const whiteboardUnseen = useSyncExternalStore(subscribeRuns, hasUnseenWhiteboardReply);
  useEffect(() => setWhiteboardViewing(whiteboardViewOpen), [whiteboardViewOpen]);
  // Fork (L-381): the ClickUp view.
  const [clickupViewOpen, setClickupViewOpen] = useState(false);
  // Fork (L-287): Share with the paired phone.
  // Fork (L-290): Share is a side panel (SharePanel), never an app view now.
  const shareViewOpen = false;
  // Fork (L-203): the Browser tab. Pages and tabs live in browserTabs (L-207).
  const [browserViewOpen, setBrowserViewOpen] = useState(false);
  // Fork (L-207): the Browser side panel beside the chat, and its width.
  const browserPanelOpen = useSyncExternalStore(
    subscribeBrowser,
    () => browserStore().panelOpen,
  );
  const browserPanelWidth = useSyncExternalStore(
    subscribeBrowser,
    () => browserStore().panelWidth,
  );
  // Fork (L-219): kept mounted while the panel slides out.
  const [browserPanelMounted, setBrowserPanelMounted] =
    useState(browserPanelOpen);
  if (browserPanelOpen && !browserPanelMounted) setBrowserPanelMounted(true);
  const [openAppViews, setOpenAppViews] = useState<AppView[]>([]);
  // Monos open as title tabs in the inset layout, by Mono id.
  const [openMonoTabs, setOpenMonoTabs] = useState<string[]>([]);
  const [titleTabOrder, setTitleTabOrder] = useState(() =>
    tabs.map((tab) => tab.id),
  );
  const activeAppView: AppView | undefined = searchViewOpen
    ? "search"
    : inboxViewOpen
      ? "inbox"
      : recordsViewOpen
        ? recordKind
        : automationsViewOpen
          ? "automations"
          : clickupViewOpen
            ? "clickup"
            : whiteboardViewOpen
            ? "whiteboard"
            : shareViewOpen
              ? "share"
              : browserViewOpen
                ? "browser"
                : undefined;
  const rememberAppView = useCallback((view: AppView) => {
    setOpenAppViews((current) =>
      current.includes(view) ? current : [...current, view],
    );
  }, []);
  const [inspectedWorkerId, setInspectedWorkerId] = useState<string | null>(
    null,
  );
  // Set while the lead's tab is still opening; the agent tab lands on the
  // commit that brings it in.
  const [workerDetailRequest, setWorkerDetailRequest] = useState<{
    leadId: string;
    workers: OrchestrationWorkerDetail[];
  } | null>(null);
  const orchestrationRuns = useSyncExternalStore(
    orchestrator.subscribe,
    orchestrator.snapshot,
    orchestrator.snapshot,
  );
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
    () => true,
  );
  const trackerEnabled = useTrackerEnabled();
  const learnEnabled = useSyncExternalStore(
    subscribeLearnEnabled,
    loadLearnEnabled,
    () => false,
  );
  // Logs each prompt and finished turn for Activity; a no-op while it is off.
  useActivityRecorder(sessions);
  const liveAgentsEnabled = useSyncExternalStore(
    subscribeLiveAgentsEnabled,
    loadLiveAgentsEnabled,
    () => true,
  );
  // Session Manager leaves the sidebar unless turned on (L-193).
  const sessionManagerInSidebar = useSyncExternalStore(
    subscribeSessionManagerInSidebar,
    loadSessionManagerInSidebar,
    () => false,
  );
  const [collapsedProjectRailMode, setCollapsedProjectRailMode] =
    useState<CollapsedProjectRailMode>(loadCollapsedProjectRailMode);
  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const [insetRailHost, setInsetRailHost] = useState<HTMLDivElement | null>(
    null,
  );
  // Where Settings puts its breadcrumb and actions in the inset title bar.
  const [settingsHeaderHost, setSettingsHeaderHost] =
    useState<HTMLDivElement | null>(null);
  const insetLayoutRef = useRef(insetLayout);
  insetLayoutRef.current = insetLayout;
  // The inset layout's project tools beside the card.
  const [rightPanelHost, setRightPanelHost] = useState<HTMLDivElement | null>(
    null,
  );
  const [rightPanelOpen, setRightPanelOpenState] = useState(loadRightPanelOpen);
  const [rightPanelTab, setRightPanelTabState] =
    useState<RightPanelTab>(loadRightPanelTab);
  // A closed panel keeps its contents until it has slid out.
  const [rightPanelClosing, setRightPanelClosing] = useState(false);
  const rightPanelOpenRef = useRef(rightPanelOpen);
  rightPanelOpenRef.current = rightPanelOpen;
  const showRightPanel = useCallback((tab: RightPanelTab) => {
    setRightPanelTabState(tab);
    saveRightPanelTab(tab);
    setRightPanelOpenState(true);
    setRightPanelClosing(false);
    saveRightPanelOpen(true);
  }, []);
  const onToggleRightPanel = useCallback(() => {
    const next = !rightPanelOpenRef.current;
    rightPanelOpenRef.current = next;
    saveRightPanelOpen(next);
    setRightPanelOpenState(next);
    setRightPanelClosing(!next);
  }, []);
  // Its handle sits on the left edge, so dragging left widens it.
  const rightPanelResize = useDragResize({
    direction: "left",
    min: RIGHT_PANEL_WIDTH_MIN,
    max: () =>
      Math.min(RIGHT_PANEL_WIDTH_MAX, Math.floor(window.innerWidth * 0.5)),
    defaultWidth: RIGHT_PANEL_WIDTH_DEFAULT,
    initial: loadRightPanelWidth(),
    onCommit: saveRightPanelWidth,
  });
  const rightPanelRef = useRef<HTMLDivElement | null>(null);
  const setRightPanelPane = rightPanelResize.setPaneRef;
  const setRightPanelRef = useCallback(
    (el: HTMLDivElement | null) => {
      rightPanelRef.current = el;
      setRightPanelPane(el);
    },
    [setRightPanelPane],
  );
  const rightPanelAnimation = useRef<Animation | null>(null);
  const endRightPanelTransition = useRef<(() => void) | null>(null);
  const rightPanelWasOpen = useRef(rightPanelOpen);
  useLayoutEffect(() => {
    applyInsetLayout(insetLayout);
  }, [insetLayout]);
  // The title bar's navigation spans the open rail, so its tabs line up with
  // the card. Written straight to the shell to follow a rail drag per frame.
  useLayoutEffect(() => {
    const host = insetRailHost;
    const shell = host?.closest<HTMLElement>(".inset-shell");
    if (!host || !shell) return;
    const sync = () =>
      shell.style.setProperty("--inset-rail-width", `${host.offsetWidth}px`);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(host);
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--inset-rail-width");
    };
  }, [insetRailHost]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsReturnViewRef = useRef({
    search: false,
    inbox: false,
    notes: false,
    recordKind: "notes" as "notes" | "tasks" | "kanban" | "activity" | "resources" | "learn",
    automations: false,
    whiteboard: false,
    share: false,
    browser: false,
  });
  const [updateNotice, setUpdateNotice] = useState(installedUpdate);
  const [whatsNewVersion, setWhatsNewVersion] = useState<string | null>(null);
  const monosEnabled = useSyncExternalStore(
    subscribeMonosEnabled,
    loadMonosEnabled,
    () => true,
  );
  const monosSnap = useSyncExternalStore(subscribeMonos, monosSnapshot);
  // A deleted Mono, or Monos turned off, drop their tabs.
  const shownMonoTabs = useMemo(
    () =>
      insetLayout && monosEnabled
        ? openMonoTabs.filter((monoId) => findMono(monoId))
        : [],
    // The roster is read through its snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [insetLayout, monosEnabled, openMonoTabs, monosSnap],
  );
  useLayoutEffect(() => {
    if (!insetLayout) return;
    setTitleTabOrder((order) =>
      reconcileTitleTabOrder(order, [
        ...tabs.map((tab) => tab.id),
        ...openAppViews.map(appViewTabId),
        ...shownMonoTabs.map(monoTabId),
      ]),
    );
  }, [insetLayout, tabs, openAppViews, shownMonoTabs]);
  /** A Mono hides the terminal, so reaching for one leaves it. */
  const leaveCoveringMono = useCallback(() => {
    if (monoViewIdRef.current) closeMonoView();
  }, [closeMonoView]);
  const [providerSignInRequest, setProviderSignInRequest] = useState<{
    key: string;
    sessionId: string;
    harness: HarnessId;
  } | null>(null);
  const seenProviderSignInRequestsRef = useRef<Set<string> | null>(null);
  const seenProviderSignInRequests =
    seenProviderSignInRequestsRef.current ??
    (seenProviderSignInRequestsRef.current = new Set(
      sessions.flatMap((session) => {
        if (
          !supportsHarnessLogin(session.harness) ||
          !latestTurnNeedsHarnessLogin(session.blocks)
        ) {
          return [];
        }
        return [providerSignInRequestKey(session)];
      }),
    ));
  const [settingsSection, setSettingsSection] =
    useState<SettingsSectionId>(loadSettingsSection);
  const [settingsAnchor, setSettingsAnchor] = useState<SettingsAnchor | null>(
    null,
  );
  const [notificationProjectPath, setNotificationProjectPath] = useState<
    string | null
  >(null);
  const [notificationSettingsRequest, setNotificationSettingsRequest] =
    useState(0);
  const [editorNavigation, setEditorNavigation] =
    useState<EditorNavigationTarget | null>(null);
  const editorNavigationToken = useRef(0);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [filePickerInitialQuery, setFilePickerInitialQuery] = useState("");
  const [filePickerResetToken, setFilePickerResetToken] = useState(0);
  const [dirtyFiles, setDirtyFiles] = useState<Set<string>>(
    () => new Set(windowTransfer?.dirtyFileIds ?? []),
  );
  // Not carried across a window transfer the way dirty state is: the editor
  // re-lints whatever it mounts, so the counts rebuild themselves.
  const [fileErrorCounts, setFileErrorCounts] = useState<Map<string, number>>(
    () => new Map(),
  );
  const [history, setHistory] = useState<SessionSummary[]>(() => bootHistory);
  /** Persisted scratch chats. Project history never includes them (each
   * lives in its own leaf directory no project query reaches), so they get
   * their own listing, loaded once at boot and refreshed in Chat mode. */
  const [scratchHistory, setScratchHistory] = useState<SessionSummary[]>([]);
  const [sidechatHistory, setSidechatHistory] = useState<SessionSummary[]>([]);
  const [, refreshRemoteTabTitles] = useState(0);
  useEffect(() => {
    const updated = () => refreshRemoteTabTitles((value) => value + 1);
    window.addEventListener(REMOTE_HISTORY_UPDATED, updated);
    return () => window.removeEventListener(REMOTE_HISTORY_UPDATED, updated);
  }, []);
  const [storedLinkedSessions, setStoredLinkedSessions] = useState<
    SessionSummary[]
  >(() => bootHistory.filter((session) => session.linkedWorkItem));
  /**
   * Projects whose rows are already in `history`. This has to be state, not a
   * ref: `sidebarCwd` is derived during render, so the frame that first shows
   * a new project must already know the listing has not arrived yet.
   */
  const btwRequestsRef = useRef(
    new Map<string, { sessionId: string; controller: AbortController }>(),
  );
  const [loadedProjects, setLoadedProjects] = useState<ReadonlySet<string>>(
    () =>
      bootHistoryCwd
        ? new Set([normalizeProjectPath(bootHistoryCwd)])
        : new Set(),
  );
  const loadedProjectsRef = useRef(loadedProjects);
  loadedProjectsRef.current = loadedProjects;
  /** Project whose listing failed, so the error cannot leak to another one. */
  const [historyErrorCwd, setHistoryErrorCwd] = useState<string | null>(null);

  const operatorRevocations = useRef(new Set<string>());
  const linkedSessionUpdatesRef = useRef<
    ReadonlyMap<string, LinkedSessionUpdate>
  >(new Map());
  const linkedWorkItemActivityFetches = useRef(new Map<string, number>());
  const queueDispatchingRef = useRef(new Set<string>());
  const [queueDispatchVersion, setQueueDispatchVersion] = useState(0);
  const mobileUsageActions = useRef<{ resume: (id: string) => Promise<boolean>; automatic: (id: string, enabled: boolean) => void } | null>(null);
  // Fork (Hari, L-239): the approval toast's Approve and Deny, for the phone's Live Update.
  const mobileApprove = useRef<((sessionId: string, requestId: number, decision: ApprovalDecision) => void) | null>(null);
  // Fork (Hari, L-238): the queue's buttons, for the phone's queue strip.
  const mobileQueueActions = useRef<{
    remove: (sessionId: string, messageId: string) => void;
    edit: (sessionId: string, messageId: string, text: string) => void;
    steer: (sessionId: string, messageId: string) => void;
    resume: (sessionId: string) => void;
  } | null>(null);
  const mobileUsagePending = useRef(new Set<string>());
  const usageResumingRef = useRef(new Set<string>());
  const usageResetLookups = useRef(new WeakSet<UsageLimit>());
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const dirtyFilesRef = useRef(dirtyFiles);
  dirtyFilesRef.current = dirtyFiles;
  const projectTerminalsRef = useRef(projectTerminals);
  projectTerminalsRef.current = projectTerminals;
  const projectTerminalFocusedRef = useRef(projectTerminalFocused);
  projectTerminalFocusedRef.current = projectTerminalFocused;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  useLayoutEffect(() => commitTabSwitch(activeTabId), [activeTabId]);

  useLayoutEffect(() => {
    const migration = detachMonoTabs(
      tabs,
      sessions,
      activeTabId,
      projectCwd,
      (cwd) => newDefaultSession(cwd),
    );
    if (!migration) return;
    tabsRef.current = migration.tabs;
    sessionsRef.current = [...sessions, ...migration.addedSessions];
    setTabs(migration.tabs);
    setSessions(sessionsRef.current);
    setActiveTabIdState(migration.activeTabId);
    if (migration.agentViewId) {
      monoViewIdRef.current = migration.agentViewId;
      setMonoViewId(migration.agentViewId);
    }
  }, [tabs, sessions, activeTabId, projectCwd]);

  const projectWorktree = useWorktreeFocus(projectCwd);
  /** Tab or session id -> the workspace it was opened or moved in. A tab
   * belongs to the workspace it was opened in, whatever worktree it runs in:
   * opening a session, or moving one from its composer, never switches the
   * workspace. Unpinned tabs (restored ones) group by their own worktree. */
  // Only the default workspace's tabs were saved, so every restored tab
  // belongs to it, including one its composer moved to a worktree.
  const [restoredPins] = useState(
    () =>
      new Map(
        tabs.flatMap((tab) => {
          const project = workspaceTabCwd(tab, sessions);
          return project && !isRemoteProjectPath(project)
            ? [[tab.id, project] as const]
            : [];
        }),
      ),
  );
  const workspacePins = useRef(restoredPins);
  const tabWorkspace = useCallback(
    (tab: WorkspaceTab, list: readonly Session[]) => {
      const pinnedTab = workspacePins.current.get(tab.id);
      if (pinnedTab) return pinnedTab;
      for (const id of leafIds(tab.layout)) {
        const pinned = workspacePins.current.get(id);
        if (pinned) return pinned;
      }
      return workspaceTabWorktree(tab, list);
    },
    [],
  );
  const tabWorktreeOf = useCallback(
    (tab: WorkspaceTab) => tabWorkspace(tab, sessionsRef.current),
    [tabWorkspace],
  );
  /** Saved tabs: the app reopens on each project's default workspace, so
   * tabs from other worktrees close with it instead of piling up. */
  const keepWorkspaceTab = useCallback(
    (tab: WorkspaceTab) => {
      const project = workspaceTabCwd(tab, sessionsRef.current);
      if (!project || isRemoteProjectPath(project)) return true;
      const workspace = tabWorkspace(tab, sessionsRef.current);
      return !workspace || sameProjectPath(workspace, project);
    },
    [tabWorkspace],
  );

  const workspaceNavigation = useWorkspaceNavigation({
    project: projectCwd,
    activeTabId,
    tabs,
    sessions,
    pins: workspacePins.current,
    tabWorkspace,
    moveSession: (id, tree, isCurrent) =>
      onWorktreeChange(id, tree, false, isCurrent),
    activateTab: (id) => {
      if (tabsRef.current.some((tab) => tab.id === id)) {
        activateTab(id, undefined, "workspace");
      } else {
        // A newly created tab has not rendered into tabsRef yet.
        closeMonoView();
        setActiveTabIdState(id);
        setComposerFocused(true);
      }
    },
    createTab: (project, focus) => createWorkspaceTab(project, focus),
  });
  // Every ordinary tab activation supersedes an unfinished workspace request,
  // including opening a session in the same tab or selecting a project.
  const setActiveTabId = useCallback(
    (id: string) => {
      workspaceNavigation.cancel();
      closeMonoView();
      setActiveTabIdState(id);
    },
    [workspaceNavigation.cancel, closeMonoView],
  );

  const projectCwdRef = useRef(projectCwd);
  projectCwdRef.current = projectCwd;
  const searchViewOpenRef = useRef(searchViewOpen);
  searchViewOpenRef.current = searchViewOpen;
  const inboxViewOpenRef = useRef(inboxViewOpen);
  inboxViewOpenRef.current = inboxViewOpen;
  const foregroundSurfaceRef = useRef<{
    workspaceVisible: boolean;
    standaloneSessionId?: string;
    /** A session shown beside the Mono's chat. */
    sideSessionId?: string;
  }>({ workspaceVisible: true });
  foregroundSurfaceRef.current = {
    workspaceVisible:
      !searchViewOpen &&
      !inboxViewOpen &&
      (!recordsViewOpen || (boardOpen && boardPaneVisible)) &&
      !automationsViewOpen &&
      !whiteboardViewOpen &&
      !clickupViewOpen &&
      !shareViewOpen &&
      !browserViewOpen &&
      !settingsOpen &&
      !monoViewId,
    standaloneSessionId: inboxViewOpen
      ? inboxAskPortal?.sessionId
      : !searchViewOpen &&
          !recordsViewOpen &&
          !automationsViewOpen &&
          !whiteboardViewOpen &&
          !clickupViewOpen &&
          !shareViewOpen &&
          !browserViewOpen &&
          !settingsOpen
        ? (monoViewId ?? undefined)
        : undefined,
    sideSessionId:
      !inboxViewOpen &&
      !searchViewOpen &&
      !notesViewOpen &&
      !automationsViewOpen &&
      !whiteboardViewOpen &&
      !clickupViewOpen &&
      !shareViewOpen &&
      !browserViewOpen &&
      !settingsOpen
        ? shownMonoSessionId
        : undefined,
  };
  const boardPaneVisibleRef = useRef(false);
  boardPaneVisibleRef.current = boardOpen && boardPaneVisible;
  const recordsViewOpenRef = useRef(recordsViewOpen);
  recordsViewOpenRef.current = recordsViewOpen;
  const automationsViewOpenRef = useRef(automationsViewOpen);
  automationsViewOpenRef.current = automationsViewOpen;
  const whiteboardViewOpenRef = useRef(whiteboardViewOpen);
  whiteboardViewOpenRef.current = whiteboardViewOpen;
  const clickupViewOpenRef = useRef(clickupViewOpen);
  clickupViewOpenRef.current = clickupViewOpen;
  const shareViewOpenRef = useRef(shareViewOpen);
  shareViewOpenRef.current = shareViewOpen;
  const browserViewOpenRef = useRef(browserViewOpen);
  browserViewOpenRef.current = browserViewOpen;
  // Fork (L-207): a view covers the chats, so the Browser side panel is
  // hidden and links open in the full Browser view instead.
  const anyAppViewOpen =
    searchViewOpen ||
    settingsOpen ||
    inboxViewOpen ||
    recordsViewOpen ||
    automationsViewOpen ||
    whiteboardViewOpen ||
    clickupViewOpen ||
    shareViewOpen ||
    browserViewOpen ||
    Boolean(monoViewId);
  const anyAppViewOpenRef = useRef(anyAppViewOpen);
  anyAppViewOpenRef.current = anyAppViewOpen;
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;
  const sessionNavigationIdsRef = useRef<readonly string[]>([]);
  const filePickerOpenRef = useRef(filePickerOpen);
  filePickerOpenRef.current = filePickerOpen;
  const whatsNewVersionRef = useRef(whatsNewVersion);
  whatsNewVersionRef.current = whatsNewVersion;
  useEffect(() => {
    const liveSessionIds = new Set(sessions.map((session) => session.id));
    for (const [key, request] of btwRequestsRef.current) {
      if (liveSessionIds.has(request.sessionId)) continue;
      request.controller.abort();
      btwRequestsRef.current.delete(key);
    }
  }, [sessions]);

  useEffect(
    () => () => {
      for (const request of btwRequestsRef.current.values()) {
        request.controller.abort();
      }
      btwRequestsRef.current.clear();
      void stopHarnessTextPrompts();
    },
    [],
  );

  useEffect(() => {
    if (!notesEnabled && recordKind === "notes") setRecordsViewOpen(false);
  }, [notesEnabled, recordKind]);

  useEffect(() => {
    if (!trackerEnabled && recordKind === "activity") setRecordsViewOpen(false);
  }, [trackerEnabled, recordKind]);

  useEffect(() => {
    if (!learnEnabled && recordKind === "learn") setRecordsViewOpen(false);
  }, [learnEnabled, recordKind]);

  useEffect(
    () =>
      preloadNavigationWhenIdle([
        InboxView.preload,
        LinkedWorkItemPanel.preload,
        AutomationsView.preload,
        listAutomations,
        ...(notesEnabled ? [NotesView.preload, loadNotes] : []),
      ]),
    [notesEnabled],
  );

  const projectReturnRef = useRef<ProjectReturnMemory>(
    resumed?.projectReturnMemory ?? new Map(),
  );
  const readProjectReturnMemory = useCallback(() => {
    projectReturnRef.current = reconcileProjectReturn({
      memory: projectReturnRef.current,
      tabs: tabsRef.current,
      sessions: sessionsRef.current,
      activeTabId: activeTabIdRef.current,
    });
    return projectReturnRef.current;
  }, []);
  useEffect(() => {
    readProjectReturnMemory();
  }, [activeTabId, tabs, sessions, readProjectReturnMemory]);

  const tabVisitRef = useRef(emptyTabVisitHistory(activeTabId));
  const tabVisitFromHistoryRef = useRef(false);
  const [tabVisitNav, setTabVisitNav] = useState({
    canBack: false,
    canForward: false,
  });
  const turnGen = useRef(new Map<string, number>());
  const editedResends = useRef(createEditedResendCoordinator()).current;
  const lastPersisted = useRef(new Map<string, string>());
  const queueSchedulerRef = useRef<QueueDurabilityScheduler | null>(null);

  const createScheduler = useCallback((): QueueDurabilityScheduler => {
    return createQueueScheduler({
      getSession: (id: string): Session | undefined =>
        sessionsRef.current.find((s) => s.id === id),
      writeSession: upsertSession,
      onPersisted: (session: Session, summary: SessionSummary): void => {
        lastPersisted.current.set(session.id, persistFingerprint(session));
        if (summary.cwd === sidebarCwdRef.current) {
          setHistory((current) => mergeProjectHistorySummary(current, summary));
        }
        if (isScratchCwd(summary.cwd)) {
          setScratchHistory((current) =>
            mergeProjectHistorySummary(current, summary),
          );
        }
        if (summary.sidechat) {
          setSidechatHistory((current) =>
            mergeHistorySummary(current, summary),
          );
        }
      },
    });
  }, []);

  const getOrCreateScheduler = useCallback((): QueueDurabilityScheduler => {
    const current = queueSchedulerRef.current;
    if (current && !current.isDisposed()) {
      return current;
    }
    const previousKeys = current?.getPersistedKeys();
    const next = createScheduler();
    if (previousKeys) {
      for (const [id, key] of previousKeys) {
        next.initSession(id, key);
      }
    }
    for (const session of sessionsRef.current) {
      next.observeSession(session);
    }
    queueSchedulerRef.current = next;
    return next;
  }, [createScheduler]);

  if (!queueSchedulerRef.current || queueSchedulerRef.current.isDisposed()) {
    getOrCreateScheduler();
  }

  useEffect(() => {
    const scheduler = getOrCreateScheduler();
    return () => {
      scheduler.dispose();
    };
  }, [getOrCreateScheduler]);
  const lastBoundProvider = useRef(new Map<string, string>());
  const lastPersistedUserBlock = useRef(new Map<string, string>());
  const inFlightSyncKey = useRef<string | null>(null);
  const sawInFlight = useRef(false);
  const workspaceSyncKey = useRef<string | null>(null);
  const observedSessions = useRef(new Map<string, Session>());
  const pendingPersist = useRef(new Map<string, Session>());
  const sidechatContextPreflights = useRef(new SidechatSubmitPreflight());
  const removingSessionIds = useRef(new Set<string>());
  const loadedSessionCache = useRef(new Map<string, Session>());
  const sessionLoads = useRef(new Map<string, Promise<Session | null>>());
  const sessionLoadEpochs = useRef(new Map<string, number>());
  const openingSessionIds = useRef(new Set<string>());
  const activeSessionPrefetch = useRef<Promise<Session | null> | null>(null);
  const [transcriptPool] = useState(() => new TranscriptPool());
  // Visible output advances per frame; hidden streams keep their own cadence.
  const [harnessEvents] = useState<HarnessEventQueue>(
    () =>
      new HarnessEventQueue(
        (sessionId) => {
          const tab = tabsRef.current.find(
            (entry) => entry.id === activeTabIdRef.current,
          );
          // Standalone conversations live outside the workspace tab tree.
          return (
            foregroundSurfaceRef.current.standaloneSessionId === sessionId ||
            foregroundSurfaceRef.current.sideSessionId === sessionId ||
            (foregroundSurfaceRef.current.workspaceVisible &&
              !!tab &&
              (leafIds(tab.layout).includes(sessionId) ||
                tab.editorPanes.some((pane) =>
                  pane.files.some(
                    (file) =>
                      file.id === pane.activeFileId &&
                      file.agent?.sessionId === sessionId,
                  ),
                )))
          );
        },
        (batches) => {
          const previous = sessionsRef.current;
          const textOnly = [...batches.values()].every((events) =>
            events.every(
              (event) =>
                event.type === "message.delta" ||
                event.type === "message.preview" ||
                event.type === "reasoning.delta",
            ),
          );
          const next = sessionState.update(
            (current) => {
              const updated = current.map((session) => {
                const events = batches.get(session.id);
                if (!events) return session;
                const updated = applyHarnessEvents(session, events);
                noteStreamApplied(
                  session.blocks, updated.blocks, events,
                  harnessEvents.isForeground(session.id),
                );
                return updated;
              });
              return updated.some(
                (session, index) => session !== current[index],
              )
                ? updated
                : current;
            },
            textOnly,
          );
          if (!textOnly && next !== previous) syncDockBadge(next);
        },
      ),
  );
  // Cap warm agent CLIs, sparing the conversations on screen.
  useEffect(() => {
    configureHarnessIdlePark({
      limit: loadIdleAgentLimit,
      keep: harnessEvents.isForeground,
    });
  }, [harnessEvents]);
  const skipForgetSessionIds = useRef(new Set<string>());
  const importedSessionsApplied = useRef(false);
  const projectLocationSyncs = useRef(
    new Map<string, ReturnType<typeof synchronizeProjectLocation>>(),
  );
  const submitAfterProjectSyncRef = useRef<Submit>(() => false);

  useEffect(() => {
    for (const project of recents) {
      void rememberProjectLocation(project.path).catch(() => undefined);
    }
  }, [recents]);

  useEffect(() => {
    if (importedSessionsApplied.current) return;
    const imported = windowTransfer?.sessions ?? resumed?.sessions;
    if (!imported?.length) return;
    importedSessionsApplied.current = true;
    for (const session of imported) {
      observedSessions.current.set(session.id, session);
      lastPersisted.current.set(session.id, persistFingerprint(session));
      const queueKey = queuePersistFingerprint(session);
      queueSchedulerRef.current?.initSession(session.id, queueKey);
      const userId = lastUserBlockId(session);
      if (userId) lastPersistedUserBlock.current.set(session.id, userId);
      if (session.providerSessionId) {
        lastBoundProvider.current.set(session.id, session.providerSessionId);
      }
    }
  }, [windowTransfer, resumed]);

  const flushHarnessEvents = harnessEvents.flush;
  const flushForegroundHarnessEvents = harnessEvents.flushForeground;

  const stopSessionForRemoval = useCallback(
    async (sessionId: string): Promise<Session | undefined> => {
      await orchestrator.stopForSession(sessionId);
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!open?.busy) return open;

      turnGen.current.set(sessionId, (turnGen.current.get(sessionId) ?? 0) + 1);
      flushHarnessEvents();
      await Promise.all(
        sessionChildHarnesses(open).map(async (harness) => {
          await cancelHarnessTurn(harness, sessionId).catch(() => undefined);
          await stopHarnessSession(harness, sessionId);
        }),
      );
      await finishSessionTurn(sessionId, sessionWorkCwd(open));
      flushHarnessEvents();
      return sessionsRef.current.find((session) => session.id === sessionId);
    },
    [flushHarnessEvents],
  );

  const enqueueHarnessEvent = harnessEvents.enqueue;

  /**
   * Remote Control and phone transcript events outlive a local turn callback.
   * Route them per session, outside the submit-generation gate. Phone envelopes
   * update their own transcript boundary and never settle a local submission.
   */
  const routeRemoteControlEvent = useCallback(
    (sessionId: string, event: HarnessEvent) => {
      if (event.type === "remoteControl.changed") {
        persistClaudeRemoteControlEvent(sessionId, event);
        setRemoteControlDesired(loadRemoteControlSessions());
      }
      enqueueHarnessEvent(sessionId, event);
    },
    [enqueueHarnessEvent],
  );

  useEffect(() => {
    if (resumed?.sessions.length) bindResumedSessions(resumed.sessions);
    const stopBridge = startHarnessBridge();
    const reap = () => {
      if (isAppQuitting()) return;
      void persistQuitState(
        sessionsRef.current,
        tabsRef.current,
        activeTabIdRef.current,
        projectCwdRef.current,
        readProjectReturnMemory(),
        "unload",
        projectTerminalsRef.current,
        lastDockSideRef.current ?? undefined,
      ).finally(() => {
        void reapWindowRuntime(
          sessionsRef.current,
          tabsRef.current,
          projectTerminalsRef.current,
        );
      });
    };
    window.addEventListener("pagehide", reap);
    window.addEventListener("beforeunload", reap);
    return () => {
      window.removeEventListener("pagehide", reap);
      window.removeEventListener("beforeunload", reap);
      stopBridge();
      harnessEvents.cancelScheduled();
    };
  }, [resumed, readProjectReturnMemory, harnessEvents]);

  // Cold boot deliberately starts ZERO provider processes and rewrites no
  // saved model/settings. Live catalog discovery begins only on
  // explicit provider interaction
  // — opening the model picker or a provider row, manual Recheck, or
  // executing a provider operation — so idle saved conversations never boot
  // unused runtimes. Saved sessions keep their persisted model until a live
  // catalog is actually available.

  // A stale id falls back within the project, never to another project's tab.
  const activeTab =
    tabs.find((t) => t.id === activeTabId) ??
    filterTabsForProject(tabs, sessions, projectCwd)[0] ??
    tabs[0];
  const active =
    sessions.find((session) => session.id === activeTab?.focusedId) ??
    sessions.find(
      (session) => activeTab && leafIds(activeTab.layout).includes(session.id),
    );
  const monoViewSession = monoViewId
    ? sessions.find((session) => session.id === monoViewId)
    : undefined;
  const monoCovers = !!monoViewId;
  // The open Mono's title tab, in the inset layout.
  const monoViewTabId = useMemo(() => {
    const monoId = monoViewId ? monoForSession(monoViewId)?.id : undefined;
    return monoId ? monoTabId(monoId) : undefined;
    // The roster is read through its snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monoViewId, monosSnap]);
  const activeTabSessionIds = activeTab ? leafIds(activeTab.layout) : [];
  const activeLinkedWorkItemPanel = activeTab
    ? (linkedWorkItemPanels.get(activeTab.focusedId) ??
      [...linkedWorkItemPanels.values()]
        .reverse()
        .find((panel) => activeTabSessionIds.includes(panel.sessionId)) ??
      null)
    : null;

  // Panels are tab-local UI. Keep mounted panels alive while their tab is in
  // the workspace so switching away preserves the fetched issue and its UI
  // state, then discard them when their session leaves every open tab.
  useEffect(() => {
    const openSessionIds = new Set(tabs.flatMap((tab) => leafIds(tab.layout)));
    setLinkedWorkItemPanels((current) => {
      if ([...current.keys()].every((id) => openSessionIds.has(id))) {
        return current;
      }
      return new Map([...current].filter(([id]) => openSessionIds.has(id)));
    });
  }, [tabs]);

  const sessionDefaults = active ?? sessions[0];

  useEffect(() => {
    const openSessionForAddToChat = (event: Event) => {
      const detail = (event as CustomEvent<AddToChatRequest>).detail;
      if (!detail?.text) return;

      const result = applyAddToChatRequest({
        sessions: sessionsRef.current,
        tabs: tabsRef.current,
        activeTabId: activeTabIdRef.current,
        projectCwd: projectCwdRef.current,
        fallbackCwd: sessionDefaults?.cwd,
        defaultRuntimeMode: sessionDefaults?.runtimeMode,
        text: detail.text,
        mode: detail.mode,
      });
      if (!result) return;

      sessionsRef.current = result.sessions;
      tabsRef.current = result.tabs;
      setSessions(result.sessions);
      setTabs(result.tabs);
      setActiveTabId(result.activeTabId);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
    };

    window.addEventListener(ADD_TO_CHAT_EVENT, openSessionForAddToChat);
    return () =>
      window.removeEventListener(ADD_TO_CHAT_EVENT, openSessionForAddToChat);
  }, [sessionDefaults?.cwd, sessionDefaults?.runtimeMode]);

  const activeSkillContext = active
    ? nativeSkillContextForSession(active)
    : null;
  const activeSkillCwd = activeSkillContext?.cwd;

  useEffect(() => {
    if (!activeSkillContext || !activeSkillCwd) return;
    warmNativeSkills(activeSkillContext);
  }, [activeSkillCwd, active?.id, active?.harness]);

  const activeFile = activeTab ? focusedFileTab(activeTab) : undefined;
  // A Mono belongs to no project, so its view keeps the project in place.
  const sidebarCwd =
    activeFile?.projectCwd ?? activeFile?.cwd ?? active?.cwd ?? projectCwd;
  const sidebarCwdRef = useRef(sidebarCwd);
  sidebarCwdRef.current = sidebarCwd;
  // Fork (L-149): Inbox, Notes and Automations (and the Inbox dot) show every
  // project in both layouts. Upstream scoped them to the inset space's
  // project, which meant switching projects to see another one's automations.
  const appViewScope: string | undefined = undefined;
  const [sidebarTabSelection, setSidebarTabSelection] = useState<{
    project: string;
    tab: SidebarTabId;
  }>(() => ({
    project: pathKey(sidebarCwd),
    tab: loadProjectSidebarTab(sidebarCwd),
  }));
  const sidebarTab =
    sidebarTabSelection.project === pathKey(sidebarCwd)
      ? sidebarTabSelection.tab
      : loadProjectSidebarTab(sidebarCwd);
  const setSidebarTab = useCallback(
    (tab: SidebarTabId, project?: string) => {
      // Inset: Explorer and Changes open in the right panel; the sidebar stays
      // on the sessions.
      if (insetLayoutRef.current && (tab === "files" || tab === "changes")) {
        showRightPanel(tab);
        return;
      }
      // Fork (L-380): Inbox is a sidebar tab only while its switch is on in the classic layout.
      const inboxTabShown = !insetLayoutRef.current && loadSidebarInboxTab();
      const next: SidebarTabId = tab === "inbox" && !inboxTabShown ? "sessions" : tab;
      const cwd = project ?? sidebarCwdRef.current;
      saveProjectSidebarTab(cwd, next);
      setSidebarTabSelection({ project: pathKey(cwd), tab: next });
    },
    [showRightPanel],
  );
  const sidebarCwdKey =
    sidebarCwd && sidebarCwd !== "~" ? normalizeProjectPath(sidebarCwd) : null;
  const historyFailed =
    sidebarCwdKey != null && historyErrorCwd === sidebarCwdKey;
  // True from the very first frame that shows a project we have never listed,
  // so the sidebar can stay blank instead of flashing "No sessions yet".
  const historyPending =
    sidebarCwdKey != null &&
    !loadedProjects.has(sidebarCwdKey) &&
    !historyFailed;
  const gitCwd =
    activeFile?.cwd ?? (active ? sessionWorkCwd(active) : sidebarCwd);
  const terminalCwd = newTerminalCwd({
    activeFile,
    session: active,
    fallback: sidebarCwd,
  });
  const gitCwdBranches = useProjectBranches(
    gitCwd,
    Boolean(gitCwd) && gitCwd !== "~" && !isRemoteProjectPath(sidebarCwd),
  );
  const explorerRootLabel =
    active?.worktreeCwd && sameProjectPath(gitCwd, sessionWorkCwd(active))
      ? active.branch || gitCwdBranches?.current || undefined
      : undefined;
  const remoteFilesProject = remoteProjectFor(sidebarCwd);
  // The host checkout the remote tab is aimed at — the attached session's
  // work path or a worktree picked before the first message.
  const remoteTabCheckout = remoteFilesProject
    ? remoteTabCwd(sidebarCwd, active?.id)
    : undefined;
  const filesCwd = remoteFilesProject
    ? isRemoteProjectPath(gitCwd)
      ? gitCwd
      : remotePath(
          remoteFilesProject.environmentId,
          remoteTabCheckout ??
            (gitCwd && gitCwd !== sidebarCwd ? gitCwd : remoteFilesProject.cwd),
        )
    : gitCwd;
  // Git follows the session's own work path (a linked worktree included),
  // never the terminal-following files cwd: a remote session working in a
  // separate worktree diffed the main checkout and showed "No file changes".
  const gitRootCwd = remoteFilesProject
    ? remoteSessionGitCwd(
        remoteFilesProject,
        gitCwd,
        sidebarCwd,
        remoteTabCheckout,
      )
    : gitCwd;
  const gitCwdRef = useRef(gitRootCwd);
  gitCwdRef.current = gitRootCwd;
  const projectBranches = useProjectBranches(
    sidebarCwd,
    Boolean(sidebarCwd) && sidebarCwd !== "~",
  );

  const nextBusySessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of sessions) {
      if (session.busy) {
        ids.add(session.id);
        if (session.orchestrationLeadId) ids.add(session.orchestrationLeadId);
      }
    }
    return ids;
  }, [sessions]);
  const busySessionIdsRef = useRef(nextBusySessionIds);
  if (!setsEqual(busySessionIdsRef.current, nextBusySessionIds)) {
    busySessionIdsRef.current = nextBusySessionIds;
  }
  const busySessionIds = busySessionIdsRef.current;

  // Sidebar-only presentation includes remote phone turns. Keep the shared
  // local busy set unchanged for submission, stop, notification and auto-resume
  // behavior; an external turn cannot authorize a local Continue.
  const workingSessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of sessions) {
      if (isSessionWorking(session)) ids.add(session.id);
    }
    return ids;
  }, [sessions]);

  /** Probe the active session's harness for its live model catalog whenever
   * the active harness changes. Catalogs load lazily (probing spawns a CLI
   * process) and the boot refresh runs before restored sessions land, so a
   * fresh session would otherwise show only the built-in fallback model
   * until the picker happened to be opened. Idempotent: refreshHarnessCatalogs
   * dedupes via hasLiveCatalog and its inflight map. */
  const activeHarness = active?.harness;
  useEffect(() => {
    if (!activeHarness || !isLiveHarness(activeHarness)) return;
    void refreshHarnessCatalogs([activeHarness]);
  }, [activeHarness]);

  // The footer's usage follows what is in view: under the inset layout a
  // Mono's tab keeps the footer, which then reads the Mono's model.
  // Focus mode's footer reads the focused pane's chat (L-136).
  const usageSource =
    focusPaneSession ??
    (insetLayout && monoViewSession ? monoViewSession : active);
  const usageProviders = useMemo(() => {
    if (
      usageSource?.harness === "claude" ||
      usageSource?.harness === "codex" ||
      usageSource?.harness === "opencode" ||
      usageSource?.harness === "antigravity-cli" ||
      usageSource?.harness === "devin" ||
      usageSource?.harness === "command-code"
    ) {
      return [usageSource.harness];
    }
    return [];
  }, [usageSource?.harness]);
  const usageSession = useMemo(() => {
    if (!usageSource) return undefined;
    return {
      id: usageSource.id,
      harness: usageSource.harness,
      model: usageSource.model,
      authRequired: latestTurnNeedsHarnessLogin(usageSource.blocks),
      providerAccountId:
        usageSource.providerAccountId ??
        (usageSource.blocks.some((block) => block.role === "user")
          ? DEFAULT_PROVIDER_ACCOUNT_ID
          : undefined),
    };
  }, [
    usageSource?.id,
    usageSource?.harness,
    usageSource?.model,
    usageSource?.blocks,
    usageSource?.providerAccountId,
  ]);
  const activeProviderSignInRequest = useMemo(() => {
    if (
      !active ||
      !supportsHarnessLogin(active.harness) ||
      !latestTurnNeedsHarnessLogin(active.blocks)
    ) {
      return null;
    }
    return {
      key: providerSignInRequestKey(active),
      sessionId: active.id,
      harness: active.harness,
    };
  }, [active]);
  useEffect(() => {
    if (!activeProviderSignInRequest) return;
    if (seenProviderSignInRequests.has(activeProviderSignInRequest.key)) {
      return;
    }
    seenProviderSignInRequests.add(activeProviderSignInRequest.key);
    setProviderSignInRequest(activeProviderSignInRequest);
  }, [activeProviderSignInRequest, seenProviderSignInRequests]);
  useEffect(() => {
    if (
      providerSignInRequest &&
      active?.id !== providerSignInRequest.sessionId
    ) {
      setProviderSignInRequest(null);
    }
  }, [active?.id, providerSignInRequest]);
  const runningTerminals = useMemo(() => {
    const files: FilePaneTab[] = [];
    const dock = findProjectTerminal(projectTerminals, projectCwd);
    if (dock) files.push(...dock.pane.files);
    for (const tab of tabs) {
      for (const pane of tab.terminalPanes ?? []) {
        files.push(...pane.files);
      }
    }
    return listRunningTerminals(files);
  }, [projectCwd, projectTerminals, tabs]);
  const runningTerminalOpen = useMemo(() => {
    const ids = new Set(runningTerminals.map((terminal) => terminal.id));
    if (
      currentProjectDock?.open &&
      currentProjectDock.pane.files.some((file) => ids.has(file.id))
    ) {
      return true;
    }
    const focused = activeTab ? focusedFileTab(activeTab) : undefined;
    return !!focused && ids.has(focused.id);
  }, [activeTab, currentProjectDock, runningTerminals]);

  const nextApprovalSessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of sessions) {
      if (sessionNeedsInput(session)) {
        ids.add(session.id);
        if (session.orchestrationLeadId) ids.add(session.orchestrationLeadId);
      }
    }
    return ids;
  }, [sessions]);
  const approvalSessionIdsRef = useRef(nextApprovalSessionIds);
  if (!setsEqual(approvalSessionIdsRef.current, nextApprovalSessionIds)) {
    approvalSessionIdsRef.current = nextApprovalSessionIds;
  }
  const approvalSessionIds = approvalSessionIdsRef.current;

  const activeSessionId = focusMode
    ? focusPaneId
    : inboxViewOpen
    ? inboxAskPortal?.sessionId
    : shownMonoSessionId && monoShownSessionFocused
      ? shownMonoSessionId
      : (monoViewSession?.id ?? (boardOpen && !boardPaneVisible ? undefined : active?.id));
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;

  // Sessions that belong in the UI: a habit's hidden run is not one of them,
  // and asks through its Mono's chat rather than on its own.
  const promptableSessions = useMemo(
    () => sessions.filter((session) => !session.ephemeral),
    [sessions],
  );
  useInputNotifications(promptableSessions, activeSessionId);

  // Cache the OS decision so a turn ending later can skip a denied banner.
  useEffect(() => {
    if (loadNotificationsEnabled()) void probeNotificationPermission();
  }, []);
  const unseenFinishedIds = useUnseenFinishedSessions(
    sessions,
    busySessionIds,
    activeSessionId,
  );
  const monoSessionIds = useMemo(
    () =>
      new Set(
        listMonos().flatMap((mono) => (mono.sessionId ? [mono.sessionId] : [])),
      ),
    // The roster is read through its snapshot.
    [monosSnap],
  );
  // How many replies each Mono has that the user has not read, for the rail.
  const monoReplies = useUnseenReplyCounts(
    monoSessionIds,
    busySessionIds,
    activeSessionId,
  );

  // Fork (L-150): a Working card dismissed by the user stays hidden for that
  // run (its turn start), working or done; the next turn shows it again.
  const [dismissedLiveRuns, setDismissedLiveRuns] = useState<
    ReadonlyMap<string, number>
  >(() => new Map());
  const onDismissLiveAgent = useCallback((agent: LiveAgent) => {
    setDismissedLiveRuns((current) =>
      new Map(current).set(agent.id, agent.startedAt ?? -1),
    );
  }, []);
  // Fork (L-485): chats seen working in this app run. Once finished and
  // opened they leave Done for Completed instead of vanishing.
  const [workedIds, setWorkedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const liveAgentRows = useMemo(
    () =>
      liveAgentsEnabled
        ? liveAgentsFromSessions(
            promptableSessions.filter((session) => !session.sidechat),
            unseenFinishedIds,
            new Set(
              listMonos().flatMap((mono) =>
                mono.sessionId ? [mono.sessionId] : [],
              ),
            ),
            workedIds,
          ).filter(
            (agent) =>
              dismissedLiveRuns.get(agent.id) !== (agent.startedAt ?? -1),
          )
        : [],
    [
      liveAgentsEnabled,
      promptableSessions,
      unseenFinishedIds,
      monosSnap,
      dismissedLiveRuns,
      workedIds,
    ],
  );
  // Rebuilt for every streamed batch; identity only moves when a row does.
  const liveAgents = useStableValue(liveAgentRows);
  useEffect(() => {
    if (liveAgents.every((agent) => workedIds.has(agent.id))) return;
    setWorkedIds((current) => {
      const next = new Set(current);
      for (const agent of liveAgents) next.add(agent.id);
      return next;
    });
  }, [liveAgents, workedIds]);

  const hiddenApprovalToasts = useMemo(
    () =>
      hiddenApprovalNotices(
        monoViewId
          ? promptableSessions.filter((session) => session.id !== monoViewId)
          : promptableSessions,
        monoCovers ? "" : activeTabId,
        tabs,
        composerFocused,
      ),
    [
      promptableSessions,
      activeTabId,
      tabs,
      composerFocused,
      monoViewId,
      monoCovers,
    ],
  );
  // Fork (L-584): messages that never reached their provider.
  const unsentToasts = useMemo(
    () =>
      unsentNotices(
        monoViewId
          ? promptableSessions.filter((session) => session.id !== monoViewId)
          : promptableSessions,
        monoCovers ? "" : activeTabId,
        tabs,
      ),
    [promptableSessions, activeTabId, tabs, monoViewId, monoCovers],
  );
  const [reminderNoticesHeight, setReminderNoticesHeight] = useState(0);
  const [harnessUpdateHeight, setHarnessUpdateHeight] = useState(0);
  const [newLayoutNoticeHeight, setNewLayoutNoticeHeight] = useState(0);


  useEffect(() => {
    syncDockBadge(sessions);
  }, [sessions]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        setWindowFocused(focused);
        if (focused) {
          flushForegroundHarnessEvents();
          syncDockBadge(sessionsRef.current);
          if (
            document.activeElement === document.body &&
            !projectTerminalFocusedRef.current &&
            !searchViewOpenRef.current &&
            !inboxViewOpenRef.current &&
            (!recordsViewOpenRef.current || boardPaneVisibleRef.current) &&
            !automationsViewOpenRef.current &&
            !whiteboardViewOpenRef.current &&
            !clickupViewOpenRef.current &&
            !shareViewOpenRef.current &&
            !browserViewOpenRef.current &&
            !settingsOpenRef.current
          ) {
            setComposerFocused(true);
            setComposerFocusToken((token) => token + 1);
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      unlisten?.();
    };
  }, [flushForegroundHarnessEvents]);

  useEffect(() => {
    const onVisible = () => {
      // Flush on hiding too: WebKit can suspend a pending animation frame,
      // leaving the last output stranded until another event or activation.
      flushHarnessEvents();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [flushHarnessEvents]);

  useLayoutEffect(() => {
    // Catch up only the newly visible panes before paint. Other streams keep
    // their background timer instead of adding work to this tab switch.
    flushForegroundHarnessEvents();
  }, [
    activeTabId,
    monoViewId,
    inboxViewOpen,
    inboxAskPortal?.sessionId,
    shownMonoSessionId,
    searchViewOpen,
    recordsViewOpen,
    automationsViewOpen,
    whiteboardViewOpen,
    clickupViewOpen,
    shareViewOpen,
    browserViewOpen,
    settingsOpen,
    flushForegroundHarnessEvents,
  ]);

  useEffect(() => {
    let unlistenClose: (() => void) | undefined;
    const releaseQuit = setQuitWorkspace(
      () => sessionsRef.current,
      () => tabsRef.current,
      () => activeTabIdRef.current,
      () => projectCwdRef.current,
      () => projectTerminalsRef.current,
      readProjectReturnMemory,
      flushHarnessEvents,
      () => lastDockSideRef.current,
      keepWorkspaceTab,
    );
    void getCurrentWindow()
      .onCloseRequested(async (event) => {
        // Listening here makes close our job. Letting the default path run
        // calls JS `window.destroy`, which Tauri denies without a permission.
        event.preventDefault();
        if (
          IS_MAC &&
          (await invoke<boolean>("mono_chat_keep_alive").catch(() => false))
        ) {
          flushHarnessEvents();
          void persistLiveTranscripts(sessionsRef.current);
          void hideCurrentWindow();
          return;
        }
        const toTray = loadCloseToTray();
        if (hasInFlightSessions(sessionsRef.current)) {
          flushHarnessEvents();
          if (!toTray && !IS_MAC) {
            void closeBusyWindow();
            return;
          }
          // Not `persistQuitState`: that marks the live turns interrupted.
          void persistLiveTranscripts(sessionsRef.current);
          void hideCurrentWindow();
          return;
        }
        void persistQuitState(
          sessionsRef.current,
          tabsRef.current,
          activeTabIdRef.current,
          projectCwdRef.current,
          readProjectReturnMemory(),
          "unload",
          projectTerminalsRef.current,
          lastDockSideRef.current ?? undefined,
          keepWorkspaceTab,
        ).finally(() => {
          void (toTray ? hideCurrentWindow() : closeCurrentWindow());
        });
      })
      .then((fn) => {
        unlistenClose = fn;
      });
    return () => {
      releaseQuit();
      unlistenClose?.();
    };
  }, [flushHarnessEvents, keepWorkspaceTab, readProjectReturnMemory]);

  const refreshHistory = useCallback(async (cwd: string) => {
    if (!cwd || cwd === "~") return;
    // `history` holds every visited project's rows and the sidebar filters it
    // by cwd, so a project loaded once paints from cache on the way back and
    // revalidates quietly underneath the cards already on screen. Whether the
    // first load is still pending is derived from `loadedProjects`, not
    // tracked here — a status set from this effect lands a render too late to
    // suppress the empty state.
    const key = normalizeProjectPath(cwd);
    setHistoryErrorCwd((prev) => (prev === key ? null : prev));
    try {
      const rows = await listSessionsByProject(cwd);
      if (cwd !== sidebarCwdRef.current) return;
      setHistory((current) => replaceProjectHistory(current, cwd, rows));
      setLoadedProjects((prev) =>
        prev.has(key) ? prev : new Set(prev).add(key),
      );
    } catch {
      if (cwd !== sidebarCwdRef.current) return;
      // A failed revalidate keeps the cached cards rather than replacing a
      // good list with an error.
      if (!loadedProjectsRef.current.has(key)) setHistoryErrorCwd(key);
    }
  }, []);

  useEffect(() => {
    void refreshHistory(sidebarCwd);
  }, [sidebarCwd, refreshHistory]);

  const refreshScratchHistory = useCallback(async () => {
    try {
      setScratchHistory(await listScratchSessions());
    } catch {
      // A failed revalidate keeps the cached cards.
    }
  }, []);

  const refreshSidechatHistory = useCallback(async () => {
    try {
      setSidechatHistory(await listSidechatSessions());
    } catch {
      // A failed revalidate keeps the already-loaded Chat rows.
    }
  }, []);

  useEffect(() => {
    void refreshScratchHistory();
  }, [refreshScratchHistory]);

  useEffect(() => {
    void refreshSidechatHistory();
  }, [refreshSidechatHistory]);

  useEffect(() => {
    if (mode === "chat") void refreshScratchHistory();
  }, [mode, refreshScratchHistory]);

  useEffect(() => {
    if (mode === "chat") void refreshSidechatHistory();
  }, [mode, refreshSidechatHistory]);

  useEffect(() => {
    if (!inboxViewOpen) return;
    let cancelled = false;
    void listLinkedSessions()
      .then((rows) => {
        if (!cancelled) setStoredLinkedSessions(rows);
      })
      .catch(() => {
        // Already-loaded and live sessions still provide a useful fallback.
      });
    return () => {
      cancelled = true;
    };
  }, [inboxViewOpen]);

  useEffect(() => {
    prefetchProjectFiles(gitCwd);
  }, [gitCwd]);

  const persistSession = useCallback((session: Session | undefined) => {
    if (
      !session ||
      !shouldPersistSession(session) ||
      removingSessionIds.current.has(session.id) ||
      switchingWorktrees.current.has(session.id)
    )
      return;
    const fingerprint = persistFingerprint(session);
    // Leaving a session flushes it. An unchanged one would still rewrite and
    // re-diff its whole transcript under the store lock, stalling the next load.
    if (lastPersisted.current.get(session.id) === fingerprint) return;
    const queueKeyWritten = queuePersistFingerprint(session);
    void upsertSession(session)
      .then((summary) => {
        if (!summary) return;
        lastPersisted.current.set(session.id, fingerprint);
        queueSchedulerRef.current?.setPersistedKey(session.id, queueKeyWritten);
        if (summary.cwd === sidebarCwdRef.current) {
          setHistory((current) => mergeProjectHistorySummary(current, summary));
        }
        if (isScratchCwd(summary.cwd)) {
          setScratchHistory((current) =>
            mergeProjectHistorySummary(current, summary),
          );
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const observe = () => {
      const sessions = sessionState.snapshot();
      const queueScheduler = queueSchedulerRef.current;
      const liveIds = new Set(sessions.map((session) => session.id));
      const visibleIds = openSessionIds(tabsRef.current);
      for (const session of sessions) {
        if (
          removingSessionIds.current.has(session.id) ||
          switchingWorktrees.current.has(session.id)
        )
          continue;
        queueScheduler?.observeSession(session);
        const previouslyObserved = observedSessions.current.get(session.id);
        if (previouslyObserved === session) continue;
        observedSessions.current.set(session.id, session);
        const queueChanged =
          previouslyObserved?.queuedMessages !== session.queuedMessages ||
          previouslyObserved?.queueStatus !== session.queueStatus;
        const parked = !visibleIds.has(session.id);
        const newlyBound =
          !!session.providerSessionId &&
          lastBoundProvider.current.get(session.id) !==
            session.providerSessionId;
        const lastUserId = lastUserBlockId(session);
        const newUserTurn =
          !!lastUserId &&
          lastPersistedUserBlock.current.get(session.id) !== lastUserId;
        if (newlyBound && session.providerSessionId) {
          lastBoundProvider.current.set(session.id, session.providerSessionId);
        }
        if (newUserTurn && lastUserId) {
          lastPersistedUserBlock.current.set(session.id, lastUserId);
        }
        if (
          (newlyBound || newUserTurn || queueChanged) &&
          shouldPersistSession(session)
        ) {
          persistSession(session);
        }
        if (
          shouldScheduleSessionPersist({session, isParked: parked, isNewlyBound: newlyBound, isNewUserTurn: newUserTurn, hasPersistedBefore: lastPersisted.current.has(session.id)})
        ) {
          pendingPersist.current.set(session.id, session);
        }
      }
      for (const sessionId of observedSessions.current.keys()) {
        if (liveIds.has(sessionId)) continue;
        observedSessions.current.delete(sessionId);
        pendingPersist.current.delete(sessionId);
        queueScheduler?.removeSession(sessionId);
      }
      if (pendingPersist.current.size === 0) return;

      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const dirty = [...pendingPersist.current.values()];
        pendingPersist.current.clear();
        void Promise.all(
          dirty.map(async (session) => {
            if (
              removingSessionIds.current.has(session.id) ||
              switchingWorktrees.current.has(session.id)
            )
              return;
            if (session.busy) return;
            const fingerprint = persistFingerprint(session);
            if (lastPersisted.current.get(session.id) === fingerprint) return;
            const summary = await upsertSession(session).catch(() => null);
            if (!summary) return;
            lastPersisted.current.set(session.id, fingerprint);
            queueSchedulerRef.current?.setPersistedKey(session.id, queuePersistFingerprint(session));
            if (summary.cwd === sidebarCwdRef.current) {
              setHistory((current) =>
                mergeProjectHistorySummary(current, summary),
              );
            }
          }),
        );
      }, 650);
    };
    observe();
    const unsubscribe = sessionState.observe(observe);
    return () => {
      unsubscribe();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [persistSession, sessionState]);

  useEffect(() => {
    const refs = inFlightRefs(sessions, tabs);
    if (refs.length > 0) sawInFlight.current = true;
    const key = inFlightSnapshotKey(refs);
    if (
      !shouldWriteInFlightSnapshot(
        key,
        refs,
        inFlightSyncKey.current,
        sawInFlight.current,
      )
    ) {
      return;
    }
    inFlightSyncKey.current = key;
    void replaceInFlightSessions(refs).catch(() => undefined);
  }, [sessions, tabs]);

  useEffect(() => {
    if (windowTransfer) return;
    const snapshot = collectWorkspaceSnapshot(
      tabs,
      sessions,
      activeTabId,
      projectCwd,
      reconcileProjectReturn({
        memory: projectReturnRef.current,
        tabs,
        sessions,
        activeTabId,
      }),
      projectTerminals,
      lastDockSide ?? undefined,
      keepWorkspaceTab,
    );
    const key = workspaceSnapshotKey(snapshot);
    if (workspaceSyncKey.current === key) return;
    workspaceSyncKey.current = key;
    const timer = window.setTimeout(() => {
      void saveWorkspaceSnapshot(snapshot).catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    tabs,
    sessions,
    activeTabId,
    projectCwd,
    projectTerminals,
    lastDockSide,
    windowTransfer,
    keepWorkspaceTab,
    projectWorktree?.path,
    workspaceNavigation.revision,
  ]);

  useEffect(() => {
    if (lastProjectPath()) return;
    void invoke<string>("default_cwd")
      .then((cwd) => {
        if (!looksLikeProject(cwd)) return;
        setProjectCwd(cwd);
        setRecents((prev) => (prev.length > 0 ? prev : rememberProject(cwd)));
        setSessions((prev) =>
          prev.map((s) => (s.cwd === "~" ? { ...s, cwd } : s)),
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setTabs((prev) => {
      let changed = false;
      const next = prev.map((tab) => {
        const isolated = isolateTerminalPanes(tab);
        if (isolated !== tab) changed = true;
        return isolated;
      });
      return changed ? next : prev;
    });
  }, [tabs]);

  /** Chats embedded in app views (Activity Ask, Whiteboard sheet); set below. */
  const embeddedChatIds = useRef<ReadonlySet<string>>(new Set());
  // Tabs are views. Hidden idle sessions drop their child. A visible session
  // keeps its child for a few minutes after a turn so follow-ups stay instant,
  // then parks it and resumes on the next prompt.
  useProjectLogoDetection();
  useIdleSessionDetach({
    sessions,
    sessionsRef,
    tabs,
    tabsRef,
    orchestrationRuns,
    liveAgentsEnabled,
    remoteControlDesired,
    unseenFinishedIds,
    shownSessionIds: focusShownIds,
    embeddedSessionIds: embeddedChatIds,
    openingSessionIds,
    loadedSessionCache,
    skipForgetSessionIds,
    persistSession,
    setSessions,
  });

  const activateTab = useCallback(
    (
      id: string,
      paneId?: string,
      reason: "session" | "workspace" = "session",
    ) => {
      if (id !== activeTabIdRef.current) beginTabSwitch(id);
      closeMonoView();
      const tab = tabsRef.current.find((entry) => entry.id === id);
      const nextFocusedId =
        tab &&
        paneId &&
        (leafIds(tab.layout).includes(paneId) ||
          tab.editorPanes.some((entry) => entry.id === paneId) ||
          (tab.terminalPanes ?? []).some((entry) => entry.id === paneId))
          ? paneId
          : tab?.focusedId;

      if (reason === "workspace") setActiveTabIdState(id);
      else setActiveTabId(id);
      if (tab && nextFocusedId && nextFocusedId !== tab.focusedId) {
        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? { ...entry, focusedId: nextFocusedId, diffFocused: false }
              : entry,
          ),
        );
      }

      if (tab) {
        const focusedTab = nextFocusedId
          ? { ...tab, focusedId: nextFocusedId }
          : tab;
        const cwd = focusedWorkspaceTabCwd(focusedTab, sessionsRef.current);
        if (cwd && looksLikeProject(cwd)) {
          const normalized = normalizeProjectPath(cwd);
          if (!sameProjectPath(normalized, projectCwdRef.current)) {
            setProjectCwd(normalized);
            setRecents(rememberProject(normalized));
          }
        }
      }
      setComposerFocused(
        !!nextFocusedId &&
          sessionsRef.current.some((session) => session.id === nextFocusedId),
      );
    },
    [],
  );

  const commitTabVisit = useCallback((history: TabVisitHistory) => {
    tabVisitRef.current = history;
    const canBack = canTabVisitBack(history);
    const canForward = canTabVisitForward(history);
    setTabVisitNav((prev) =>
      prev.canBack === canBack && prev.canForward === canForward
        ? prev
        : { canBack, canForward },
    );
  }, []);

  useEffect(() => {
    const openIds = new Set(tabs.map((tab) => tab.id));
    let next = pruneTabVisitHistory(tabVisitRef.current, openIds, activeTabId);
    if (tabVisitFromHistoryRef.current) {
      tabVisitFromHistoryRef.current = false;
    } else if (next.current !== activeTabId) {
      next = recordTabVisit(next, activeTabId);
    }
    commitTabVisit(pruneTabVisitHistory(next, openIds, activeTabId));
  }, [activeTabId, commitTabVisit, tabs]);

  /** `cwd` scopes group inheritance: a tab from another project starts alone. */
  const insertBeside = useCallback(
    (
      prev: WorkspaceTab[],
      tab: WorkspaceTab,
      anchorId: string | undefined,
      cwd?: string,
    ) =>
      insertTabBesideActive(prev, tab, anchorId, (id) =>
        id === tab.id ? (cwd ? projectName(cwd) : undefined) : projectOfTab(id),
      ),
    [projectOfTab],
  );

  const insertBesideActive = useCallback(
    (prev: WorkspaceTab[], tab: WorkspaceTab, cwd?: string) =>
      insertBeside(prev, tab, activeTabIdRef.current, cwd),
    [insertBeside],
  );

  const appendTab = useCallback(
    (tab: WorkspaceTab, cwd?: string) => {
      setTabs((prev) => insertBesideActive(prev, tab, cwd));
    },
    [insertBesideActive],
  );

  const usageLimitAccountChangeRef = useRef<((sessionId: string, accountId: string) => Promise<void>) | null>(null);
  const openNewChatOnAccount = useCallback(
    (source: Session, accountId: string) => {
      // Provider thread ids are account-owned. Keep the current conversation
      // pinned to its account and open a clean one for the selected profile.
      const session = {
        ...newSession(
          source.harness,
          source.cwd,
          source.model,
          source.runtimeMode,
          source.modelSettings,
        ),
        providerAccountId: accountId,
      };
      const tab = newTab(session.id);
      setSessions((current) => [...current, session]);
      appendTab(tab, source.cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
    },
    [appendTab],
  );

  /** Footer chips and the model picker (fork, L-96) share this switch. */
  const [continueOffer, setContinueOffer] = useState<{
    sessionId: string;
    accountId: string;
  } | null>(null);

  /** Copies the parent's transcript so the unsent fork starts on `accountId` (L-200). */
  const moveForkToAccount = useCallback(
    async (
      source: Session,
      fork: NonNullable<ReturnType<typeof pendingClaudeFork>>,
      accountId: string,
    ): Promise<void> => {
      const fromAccount =
        fork.providerAccountId ??
        source.providerAccountId ??
        selectedProviderAccountId("claude", source.cwd);
      if (fromAccount !== accountId) {
        try {
          await copyClaudeSession({
            fromAccount,
            toAccount: accountId,
            sessionId: fork.sourceProviderSessionId,
            cwd: fork.workCwd,
          });
        } catch (reason) {
          void message(
            `Couldn't copy the original chat to ${providerAccountLabel("claude", accountId)}: ${
              reason instanceof Error ? reason.message : String(reason)
            }`,
            { title: "MonoCode", kind: "warning" },
          );
          setContinueOffer({ sessionId: source.id, accountId });
          return;
        }
      }
      setSessions((current) =>
        current.map((session) =>
          session.id === source.id && pendingClaudeFork(session)
            ? moveBranchForkAccount(session, accountId)
            : session,
        ),
      );
    },
    [],
  );

  const onProviderAccountChange = useCallback(
    (sessionId: string, accountId: string) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (
        !source ||
        !supportsProviderAccounts(source.harness) ||
        !providerAccountExists(source.harness, accountId)
      )
        return;
      const currentId =
        source.providerAccountId ??
        selectedProviderAccountId(source.harness, source.cwd);
      if (currentId === accountId) return;

      // L-455: a provider switch not sent yet starts the new provider fresh
      // on the next send, so its account changes in place, no Continue card.
      if (
        source.pendingSwitch ||
        (source.blocks.length === 0 && !source.busy)
      ) {
        setSessions((current) =>
          current.map((session) =>
            session.id === source.id
              ? { ...session, providerAccountId: accountId }
              : session,
          ),
        );
        return;
      }

      if (source.harness !== "claude" && source.usageLimit && !source.busy) {
        void usageLimitAccountChangeRef.current?.(source.id, accountId);
        return;
      }
      // L-200: a Claude fork not sent yet takes its parent's history along.
      const fork = pendingClaudeFork(source);
      if (fork) {
        void moveForkToAccount(source, fork, accountId);
        return;
      }
      // Fork feature L-102: a Claude chat with a native transcript can carry
      // its history to the other account; any other started chat is asked
      // each time: a new chat with a context card, or an empty one (L-200).
      setContinueOffer({ sessionId: source.id, accountId });
    },
    [moveForkToAccount],
  );

  const continueBlockedFor = useCallback(
    (session: Session): string | null =>
      continueBlockedReason(session, hasInteractiveClaude(session.id)),
    [],
  );

  /** Copies the native transcript to the target account and re-points the chat. */
  const continueOnAccount = useCallback(
    async (sessionId: string, accountId: string): Promise<void> => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!source || !canContinueOnAccount(source) || !source.providerSessionId)
        throw new Error("This chat cannot be continued on another account.");
      const blocked = continueBlockedFor(source);
      if (blocked) throw new Error(blocked);
      const fromAccount =
        source.providerAccountId ??
        selectedProviderAccountId("claude", source.cwd);
      await continueClaudeSession(source, fromAccount, accountId);
      const label = providerAccountLabel("claude", accountId);
      setSessions((current) =>
        current.map((session) =>
          session.id === sessionId
            ? {
                ...session,
                providerAccountId: accountId,
                usageLimit: undefined,
                blocks: [...session.blocks, continuedMarker(label)],
              }
            : session,
        ),
      );
    },
    [continueBlockedFor],
  );

  /** Usage-limit button: copy, switch, and say plainly when it is refused. */
  const continueOnAccountWithNotice = useCallback(
    async (sessionId: string, accountId: string): Promise<void> => {
      try {
        await continueOnAccount(sessionId, accountId);
      } catch (reason) {
        void message(
          reason instanceof Error ? reason.message : String(reason),
          { title: "MonoCode", kind: "warning" },
        );
      }
    },
    [continueOnAccount],
  );

  const onSelectProviderAccount = useCallback(
    (provider: ProviderAccountProvider, accountId: string) => {
      if (!active || active.harness !== provider) return;
      onProviderAccountChange(active.id, accountId);
    },
    [active, onProviderAccountChange],
  );

  const onOpenWhatsNew = useCallback((version: string) => {
    const document = releaseNotesForVersion(version);
    if (!document) {
      void message(
        "Release notes for this version are not available in this build.",
        { title: "MonoCode" },
      );
      return;
    }
    setWhatsNewVersion(document.source.version);
  }, []);

  const createWorkspaceTab = useCallback(
    (cwd: string, focus?: WorktreeFocus) => {
      const session = {
        ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
        ...(focus && !sameProjectPath(focus.path, cwd)
          ? { worktreeCwd: focus.path, branch: focus.branch ?? undefined }
          : {}),
      };
      const tab = newTab(session.id);
      setSessions((prev) => [...prev, session]);
      appendTab(tab, cwd);
      return tab.id;
    },
    [appendTab, sessionDefaults?.runtimeMode],
  );

  const onNew = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setRecordsViewOpen(false);
    setAutomationsViewOpen(false);
    setWhiteboardViewOpen(false);
    setClickupViewOpen(false);
    setBrowserViewOpen(false);
    const cwd = sidebarCwd;
    const session = newWorkspaceSession(cwd, sessionDefaults?.runtimeMode);
    const tab = newTab(session.id);
    setSessions((prev) => [...prev, session]);
    appendTab(tab, cwd);
    setActiveTabId(tab.id);
    setComposerFocused(true);
    return session.id;
  }, [appendTab, sessionDefaults?.runtimeMode, sidebarCwd]);

  const onSelectRemoteSession = useCallback(
    (
      project: string,
      remoteSessionId: string,
      intent?: { altKey?: boolean },
    ) => {
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      const existing = findRemoteSessionTab(
        tabsRef.current,
        sessionsRef.current,
        project,
        remoteSessionId,
      );
      if (existing) {
        activateTab(existing.tab.id, existing.shellId);
        return;
      }
      // Reserve a dedicated tab immediately. An apparently blank remote tab
      // may hold composer text or a create/upload that the host has not accepted.
      const session = newDefaultSession(project, sessionDefaults?.runtimeMode);
      const tab = newTab(session.id);
      rememberRemoteSession(session.id, remoteSessionId);
      setSessions((prev) => [...prev, session]);
      const opening = resolveOpeningBehavior(
        loadSessionOpeningBehavior(),
        intent,
      );
      const currentTab = tabsRef.current.find(
        (entry) => entry.id === activeTabIdRef.current,
      );
      const current = sessionsRef.current.find(
        (entry) => entry.id === currentTab?.focusedId,
      );
      const unconfirmedRemote =
        current &&
        remoteProjectFor(current.cwd) &&
        !remoteSessionFor(current.id);
      if (
        opening.reuseCurrent &&
        currentTab &&
        current &&
        !unconfirmedRemote &&
        !protectSessionOpening(current)
      ) {
        const next = switchSessionInTab(
          tabsRef.current,
          currentTab.id,
          current.id,
          session.id,
        );
        if (next) {
          setTabs(next);
          setProjectCwd(project);
          setComposerFocused(true);
          return;
        }
      }
      appendTab(tab, project);
      setActiveTabId(tab.id);
    },
    [activateTab, appendTab, sessionDefaults?.runtimeMode],
  );

  const onStartInboxItem = useCallback(
    async (item: InboxItem, body?: string) => {
      const start = (description?: string) => {
        setInboxViewOpen(false);
        setRecordsViewOpen(false);
        setAutomationsViewOpen(false);
        setWhiteboardViewOpen(false);
        setClickupViewOpen(false);
        setBrowserViewOpen(false);
        const cwd =
          item.projectPath || active?.cwd || sessionDefaults?.cwd || projectCwd;
        setSidebarTab("sessions", cwd);
        const ref =
          item.provider === "linear" || item.provider === "jira"
            ? item.identifier?.trim() || `#${item.number}`
            : `#${item.number}`;
        const linkedWorkItem = linkedWorkItemFromInboxItem(item);
        const session = {
          ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
          title: `${ref} ${item.title}`,
          inboxCard: inboxComposerCard(item, description),
          ...(linkedWorkItem ? { linkedWorkItem } : {}),
        };
        const tab = newTab(session.id);
        setSessions((prev) => [...prev, session]);
        appendTab(tab, cwd);
        setActiveTabId(tab.id);
        setComposerFocused(true);
      };

      start(await inboxTrackerDescription(item, body));
    },
    [
      active?.cwd,
      appendTab,
      sessionDefaults?.cwd,
      sessionDefaults?.runtimeMode,
      projectCwd,
    ],
  );

  const onImportSessions = useCallback(
    (imported: Session[]) => {
      if (imported.length === 0) return;
      // Register every project imported into: sessions for an existing
      // MonoCode project land there, otherwise remembering the directory
      // creates the project entry. Mirrors the inbox-start flow afterwards.
      const cwds = [
        ...new Set(
          imported.map((session) => normalizeProjectPath(session.cwd)),
        ),
      ];
      let recents: RecentProject[] | undefined;
      for (const cwd of cwds) {
        if (cwd === "~") continue;
        recents = rememberProject(cwd);
      }
      if (recents) setRecents(recents);
      setSettingsOpen(false);
      setSidebarTab("sessions");
      setSessions((prev) => [...prev, ...imported]);
      const last = imported[imported.length - 1];
      const tab = newTab(last.id);
      appendTab(tab, last.cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
    },
    [appendTab],
  );

  const onAddNoteToChat = useCallback(
    (card: NoteComposerCard) => {
      if (!card.id) return;
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      const cwd =
        (card.sourceCwd && looksLikeProject(card.sourceCwd)
          ? card.sourceCwd
          : undefined) ||
        active?.cwd ||
        sessionDefaults?.cwd ||
        projectCwd;
      setSidebarTab("sessions", cwd);
      const title = card.title.trim();
      const session = {
        ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
        ...(title ? { title } : {}),
        noteCard: card,
      };
      const tab = newTab(session.id);
      setSessions((prev) => [...prev, session]);
      appendTab(tab, cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
    },
    [
      active?.cwd,
      appendTab,
      sessionDefaults?.cwd,
      sessionDefaults?.runtimeMode,
      projectCwd,
    ],
  );

  useEffect(() => {
    const onAdd = (event: Event) => {
      const card = (event as CustomEvent<NoteComposerCard>).detail;
      if (!card?.id) return;
      onAddNoteToChat(card);
    };
    window.addEventListener(ADD_NOTE_TO_CHAT_EVENT, onAdd);
    return () => window.removeEventListener(ADD_NOTE_TO_CHAT_EVENT, onAdd);
  }, [onAddNoteToChat]);

  const onInboxCardDismiss = useCallback((sessionId: string) => {
    setSessions((prev) =>
      prev.map((session) =>
        session.id === sessionId && session.inboxCard
          ? { ...session, inboxCard: undefined }
          : session,
      ),
    );
  }, []);

  const setLinkedWorkItemUpdateCard = useCallback(
    (
      sessionId: string,
      update: (
        card: LinkedWorkItemUpdateCard | undefined,
      ) => LinkedWorkItemUpdateCard | undefined,
    ) => {
      const previous = sessionsRef.current;
      const next = previous.map((session) => {
        if (session.id !== sessionId) return session;
        const card = update(session.linkedWorkItemUpdateCard);
        return card === session.linkedWorkItemUpdateCard
          ? session
          : { ...session, linkedWorkItemUpdateCard: card };
      });
      if (!next.some((session, index) => session !== previous[index])) return;
      sessionsRef.current = next;
      setSessions(next);
    },
    [],
  );

  const onLinkedWorkItemUpdateCardDismiss = useCallback(
    (sessionId: string) => {
      setLinkedWorkItemUpdateCard(sessionId, () => undefined);
    },
    [setLinkedWorkItemUpdateCard],
  );

  const onNoteCardDismiss = useCallback((sessionId: string) => {
    setSessions((prev) =>
      prev.map((session) =>
        session.id === sessionId && session.noteCard
          ? { ...session, noteCard: undefined }
          : session,
      ),
    );
  }, []);

  /** Continue mode (L-189): context cards still being written, settled by the helper or "Use quick card". */
  const continueJobs = useRef(
    new Map<string, { promise: Promise<string>; settle: (card: string) => void }>(),
  );

  const onHandoffCardDismiss = useCallback((sessionId: string) => {
    const jobId = sessionsRef.current.find((session) => session.id === sessionId)
      ?.handoffCard?.jobId;
    if (jobId) continueJobs.current.delete(jobId);
    setSessions((prev) =>
      prev.map((session) =>
        session.id === sessionId && session.handoffCard
          ? { ...session, handoffCard: undefined }
          : session,
      ),
    );
  }, []);

  const onSplit = useCallback(
    (dir: SplitDir) => {
      closeMonoView();
      if (!activeTab) return;
      const session = newDefaultSession(
        sessionDefaults?.cwd ?? projectCwd,
        sessionDefaults?.runtimeMode,
      );
      setSessions((prev) => [...prev, session]);
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTab.id) return t;
          return {
            ...t,
            layout: splitPane(t.layout, t.focusedId, dir, session.id),
            focusedId: session.id,
          };
        }),
      );
      setComposerFocused(true);
    },
    [activeTab, projectCwd, sessionDefaults?.cwd, sessionDefaults?.runtimeMode],
  );

  const focusProjectTerminal = useCallback(() => {
    setProjectTerminalFocused(true);
    setComposerFocused(false);
  }, []);

  const openProjectTerminal = useCallback(
    (cwd: string) => {
      const workdir = cwd || projectCwdRef.current;
      const projectPath = projectCwdRef.current;
      if (!looksLikeProject(projectPath)) return false;
      // A created terminal is an explicit start: only this new id starts.
      const existing = findProjectTerminal(
        projectTerminalsRef.current,
        projectPath,
      );
      const file = newTerminalFile(
        workdir,
        existing ? nextDockTerminalTitle(existing, workdir) : undefined,
      );
      startTerminal(file.id);
      if (!isLocalProject(projectPath)) return false;
      setProjectTerminals((prev) => {
        const existing = findProjectTerminal(prev, projectPath);
        const file = newTerminalFile(
          workdir,
          existing ? nextDockTerminalTitle(existing, workdir) : undefined,
          projectPath,
        );
        if (!existing) {
          return [
            ...prev,
            createProjectTerminal(
              projectPath,
              file,
              lastDockSideRef.current ?? "bottom",
            ),
          ];
        }
        return mapProjectTerminal(prev, projectPath, (dock) =>
          addTerminalToDock(dock, file),
        );
      });
      focusProjectTerminal();
      return true;
    },
    [focusProjectTerminal],
  );

  const onOpenTerminal = useCallback(
    (cwd: string, asWorkspaceTab = false, occupySessionId?: string) => {
      const workdir = cwd || terminalCwd;
      if (!isLocalProject(projectCwdRef.current) || !isLocalProject(workdir))
        return;
      if (openProjectTerminal(workdir)) return;

      if (asWorkspaceTab || !activeTab) {
        const file = newTerminalFile(workdir, undefined, sidebarCwd);
        startTerminal(file.id);
        const tab = newTerminalWorkspaceTab(file);
        appendTab(tab, sidebarCwd);
        setActiveTabId(tab.id);
        setComposerFocused(false);
        return;
      }

      const occupying = sessionsRef.current.find(
        (session) => session.id === (occupySessionId ?? activeTab.focusedId),
      );
      const occupyPaneId =
        occupying && isBlankSession(occupying) ? occupying.id : undefined;
      if (occupyPaneId && occupying) {
        lastPersisted.current.delete(occupyPaneId);
        queueSchedulerRef.current?.removeSession(occupyPaneId);
        void forgetHarnessSession(occupying.harness, occupyPaneId);
        setSessions((prev) =>
          prev.filter((session) => session.id !== occupyPaneId),
        );
      }

      const file = newTerminalFile(
        workdir,
        nextTerminalTitle(activeTab, workdir),
        sidebarCwd,
      );
      startTerminal(file.id);
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTab.id
            ? openTerminalTab(tab, file, occupyPaneId)
            : tab,
        ),
      );
      setComposerFocused(false);
    },
    [terminalCwd, activeTab, appendTab, openProjectTerminal, sidebarCwd],
  );

  const onNewTerminal = useCallback(() => {
    onOpenTerminal(terminalCwd);
  }, [terminalCwd, onOpenTerminal]);

  const onShowProjectTerminal = useCallback(() => {
    leaveCoveringMono();
    const dock = findProjectTerminal(projectTerminalsRef.current, projectCwd);
    if (dock && dock.pane.files.length > 0) {
      if (!dock.open) {
        setProjectTerminals((prev) =>
          mapProjectTerminal(prev, projectCwd, (entry) =>
            withDockOpen(entry, true),
          ),
        );
      }
      // Explicitly showing the panel starts only the visible (active) entry.
      startTerminal(dock.pane.activeFileId);
      focusProjectTerminal();
      return;
    }
    onOpenTerminal(terminalCwd);
  }, [
    terminalCwd,
    focusProjectTerminal,
    leaveCoveringMono,
    onOpenTerminal,
    projectCwd,
  ]);
  const onNewTerminalInSession = useCallback(
    (sessionId: string) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (session?.worktreeRemoved) return;
      onOpenTerminal(
        session ? sessionWorkCwd(session) : projectCwd,
        false,
        sessionId,
      );
    },
    [onOpenTerminal, projectCwd],
  );

  const onToggleProjectTerminal = useCallback(() => {
    if (!isLocalProject(projectCwd)) return;
    leaveCoveringMono();
    const dock = findProjectTerminal(projectTerminalsRef.current, projectCwd);
    if (!dock) {
      openProjectTerminal(terminalCwd);
      return;
    }
    const nextOpen = !dock.open;
    setProjectTerminals((prev) =>
      mapProjectTerminal(prev, projectCwd, (entry) =>
        withDockOpen(entry, nextOpen),
      ),
    );
    if (nextOpen) {
      startTerminal(dock.pane.activeFileId);
      focusProjectTerminal();
    } else setProjectTerminalFocused(false);
  }, [
    terminalCwd,
    focusProjectTerminal,
    leaveCoveringMono,
    openProjectTerminal,
    projectCwd,
  ]);

  /**
   * Fork (L-233): the composer's Terminal button. Clicking it focuses the
   * chat first, so the project terminal is already this chat's project; a
   * first terminal opens in the chat's own folder.
   */
  const onToggleChatTerminal = useCallback(
    (sessionId: string) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (!session || !isLocalProject(projectCwdRef.current)) return;
      if (findProjectTerminal(projectTerminalsRef.current, projectCwdRef.current)) {
        onToggleProjectTerminal();
        return;
      }
      leaveCoveringMono();
      openProjectTerminal(sessionWorkCwd(session));
    },
    [leaveCoveringMono, onToggleProjectTerminal, openProjectTerminal],
  );

  const onHideProjectTerminal = useCallback(() => {
    setProjectTerminals((prev) =>
      mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
        withDockOpen(dock, false),
      ),
    );
    setProjectTerminalFocused(false);
  }, []);

  const onProjectTerminalSide = useCallback((side: DockSide) => {
    setLastDockSide(side);
    setProjectTerminals((prev) =>
      mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
        withDockSide(dock, side, {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      ),
    );
  }, []);

  const onProjectTerminalSize = useCallback((size: number) => {
    setProjectTerminals((prev) =>
      mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
        withDockSize(dock, size, {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      ),
    );
  }, []);

  const onSelectProjectTerminal = useCallback(
    (fileId: string) => {
      // Selecting a dormant tab is an explicit start for that tab only.
      startTerminal(fileId);
      setProjectTerminals((prev) =>
        mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
          selectDockTerminal(dock, fileId),
        ),
      );
      focusProjectTerminal();
    },
    [focusProjectTerminal],
  );

  const onReorderProjectTerminals = useCallback((ids: string[]) => {
    setProjectTerminals((prev) =>
      mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
        reorderDockTerminals(dock, orderByIds(dock.pane.files, ids)),
      ),
    );
  }, []);

  const onCloseProjectTerminal = useCallback((fileId: string) => {
    const dock = findProjectTerminal(
      projectTerminalsRef.current,
      projectCwdRef.current,
    );
    const file = dock?.pane.files.find((entry) => entry.id === fileId);
    if (!file) return;
    const finishClose = () => {
      forgetTerminal(fileId);
      void killPty(fileId);
      setProjectTerminals((prev) =>
        mapProjectTerminal(prev, projectCwdRef.current, (entry) =>
          closeTerminalInDock(entry, fileId),
        ),
      );
    };
    void confirmCloseTerminal(file).then((ok) => ok && finishClose());
  }, []);

  const onCloseOtherProjectTerminals = useCallback((fileId: string) => {
    const projectPath = projectCwdRef.current;
    const dock = findProjectTerminal(projectTerminalsRef.current, projectPath);
    if (!dock?.pane.files.some((file) => file.id === fileId)) return;
    const closingFiles = dock.pane.files.filter((file) => file.id !== fileId);
    if (closingFiles.length === 0) return;
    const closingIds = new Set(closingFiles.map((file) => file.id));

    const finishClose = () => {
      for (const id of closingIds) {
        forgetTerminal(id);
        void killPty(id);
      }
      setProjectTerminals((prev) =>
        mapProjectTerminal(prev, projectPath, (entry) => {
          if (!entry.pane.files.some((file) => file.id === fileId)) {
            return entry;
          }
          const files = entry.pane.files.filter(
            (file) => !closingIds.has(file.id),
          );
          return {
            ...entry,
            pane: { ...entry.pane, files, activeFileId: fileId },
          };
        }),
      );
    };

    void confirmCloseTerminals(closingFiles).then((ok) => ok && finishClose());
  }, []);

  const onTerminalMetaChange = useCallback(
    (fileId: string, patch: TerminalMetaPatch) => {
      setProjectTerminals((prev) => patchProjectTerminals(prev, fileId, patch));
      setTabs((prev) =>
        prev.map((tab) => updateTerminalTab(tab, fileId, patch)),
      );
    },
    [],
  );

  const onToggleRunningTerminal = useCallback(
    (fileId: string) => {
      const dock = projectTerminalsRef.current.find((entry) =>
        entry.pane.files.some((file) => file.id === fileId),
      );
      if (dock) {
        if (dock.open) {
          setProjectTerminals((prev) =>
            mapProjectTerminal(prev, dock.projectPath, (entry) =>
              withDockOpen(entry, false),
            ),
          );
          setProjectTerminalFocused(false);
          return;
        }
        setProjectTerminals((prev) =>
          mapProjectTerminal(prev, dock.projectPath, (entry) =>
            withDockOpen(selectDockTerminal(entry, fileId), true),
          ),
        );
        startTerminal(fileId);
        focusProjectTerminal();
        return;
      }
      for (const tab of tabsRef.current) {
        for (const pane of tab.terminalPanes ?? []) {
          if (!pane.files.some((file) => file.id === fileId)) continue;
          const showing =
            activeTabIdRef.current === tab.id &&
            tab.focusedId === pane.id &&
            pane.activeFileId === fileId;
          if (showing) {
            setComposerFocused(true);
            setProjectTerminalFocused(false);
            return;
          }
          setActiveTabId(tab.id);
          setTabs((prev) =>
            prev.map((entry) => {
              if (entry.id !== tab.id) return entry;
              return withSurfacePanes(
                { ...entry, focusedId: pane.id },
                "terminal",
                (entry.terminalPanes ?? []).map((item) =>
                  item.id === pane.id
                    ? { ...item, activeFileId: fileId }
                    : item,
                ),
              );
            }),
          );
          setProjectTerminalFocused(false);
          setComposerFocused(false);
          return;
        }
      }
    },
    [focusProjectTerminal],
  );

  const onNewTerminalTab = useCallback(() => {
    onOpenTerminal(terminalCwd, true);
  }, [terminalCwd, onOpenTerminal]);

  const onCloseTab = useCallback(
    (id: string, opts?: { confirmedTerminalIds?: string[] }) => {
      const current = tabsRef.current;
      const index = current.findIndex((t) => t.id === id);
      if (index < 0) return;
      const closePlan = planWorkspaceTabClose({
        tabs: current,
        sessions: sessionsRef.current,
        closingTabId: id,
        scope: tabCloseScope,
        worktreeOf: tabWorktreeOf,
      });
      if (closePlan.action === "keep") return;
      const closing = current[index];
      const closingFiles = [
        ...closing.editorPanes.flatMap((pane) => pane.files),
        ...(closing.terminalPanes ?? []).flatMap((pane) => pane.files),
      ];
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );
      const confirmed = new Set(opts?.confirmedTerminalIds ?? []);
      const terminals = closingFiles.filter(
        (file) => file.terminal && !confirmed.has(file.id),
      );

      const finishClose = () => {
        for (const file of closingFiles) {
          if (!file.terminal) continue;
          forgetTerminal(file.id);
          void killPty(file.id);
        }
        const nextActiveTabId = closePlan.nextActiveTabId;
        const next = current.filter((t) => t.id !== id);
        const gone = new Set(
          leafIds(closing.layout).filter((paneId) =>
            sessionsRef.current.some((session) => session.id === paneId),
          ),
        );
        for (const sessionId of gone) {
          sidechatContextPreflights.current.cancel(sessionId);
          persistSession(sessionsRef.current.find((s) => s.id === sessionId));
          rememberRemoteSession(sessionId);
          rememberRemotePendingWorktree(sessionId);
        }
        setDirtyFiles((prev) => {
          const updated = new Set(prev);
          for (const file of closingFiles) updated.delete(file.id);
          return updated;
        });
        if (id !== activeTabIdRef.current) {
          setTabs(next);
          void refreshHistory(sidebarCwd);
          return;
        }
        const navigation = displayedTabNavigation.current;
        // A view shown over this tab stays up; only the workspace beneath it
        // moves on.
        if (
          insetLayoutRef.current &&
          navigation.activeId !== id &&
          isViewTab(navigation.activeId)
        ) {
          setTabs(next);
          if (nextActiveTabId) setActiveTabIdState(nextActiveTabId);
          void refreshHistory(sidebarCwd);
          return;
        }
        const nextId = nextDisplayedTabAfterClose(
          navigation.tabs,
          navigation.activeId,
          id,
        );
        const close = () => {
          setTabs(next);
          // View tabs still need a valid workspace to return to underneath;
          // a Mono's opens over it, so it moves there without revealing it.
          if (nextActiveTabId) {
            if (nextId && monoForTab(nextId)) {
              setActiveTabIdState(nextActiveTabId);
            } else if (!nextId || appViewForTab(nextId)) {
              activateTab(nextActiveTabId);
            }
          }
          if (nextId) navigation.select?.(nextId);
        };
        // A view tab opens in a transition; closing alongside it keeps the
        // workspace beneath from painting between the two.
        if (nextId && isViewTab(nextId)) startTransition(close);
        else close();
        void refreshHistory(sidebarCwd);
      };

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscardUnsaved(
            "Close this tab with unsaved files?",
          );
          if (!ok) return;
        }
        if (terminals.length > 0) {
          const ok = await confirmCloseTerminals(terminals);
          if (!ok) return;
        }
        finishClose();
      })();
    },
    [activateTab, persistSession, refreshHistory, sidebarCwd, tabCloseScope],
  );

  const onCloseTabs = useCallback(
    (ids: string[], fallbackId: string, opts?: { confirmed?: boolean }) => {
      const current = tabsRef.current;
      const closingIds = new Set(ids);
      const closing = current.filter((tab) => closingIds.has(tab.id));
      const fallback = current.find(
        (tab) => tab.id === fallbackId && !closingIds.has(tab.id),
      );
      if (!fallback || closing.length === 0) return;

      const closingFiles = closing.flatMap((tab) => [
        ...tab.editorPanes.flatMap((pane) => pane.files),
        ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
      ]);
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );
      const terminals = closingFiles.filter((file) => file.terminal);

      const finishClose = () => {
        for (const terminal of terminals) {
          forgetTerminal(terminal.id);
          void killPty(terminal.id);
        }
        const sessionIds = new Set(
          closing.flatMap((tab) =>
            leafIds(tab.layout).filter((paneId) =>
              sessionsRef.current.some((session) => session.id === paneId),
            ),
          ),
        );
        for (const sessionId of sessionIds) {
          sidechatContextPreflights.current.cancel(sessionId);
          persistSession(
            sessionsRef.current.find((session) => session.id === sessionId),
          );
          rememberRemoteSession(sessionId);
          rememberRemotePendingWorktree(sessionId);
        }
        setDirtyFiles((prev) => {
          const next = new Set(prev);
          for (const file of closingFiles) next.delete(file.id);
          return next;
        });
        setTabs((prev) => prev.filter((tab) => !closingIds.has(tab.id)));
        if (closingIds.has(activeTabIdRef.current)) activateTab(fallback.id);
        void refreshHistory(sidebarCwd);
      };

      // The caller already confirmed unsaved files and terminals.
      if (opts?.confirmed) {
        finishClose();
        return;
      }

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscardUnsaved(
            "Close these tabs with unsaved files?",
          );
          if (!ok) return;
        }
        if (terminals.length > 0) {
          const ok = await confirmCloseTerminals(terminals);
          if (!ok) return;
        }
        finishClose();
      })();
    },
    [activateTab, persistSession, refreshHistory, sidebarCwd],
  );

  const onCloseOtherTabs = useCallback(() => {
    const current = tabsRef.current;
    const activeId = activeTabIdRef.current;
    if (!current.some((tab) => tab.id === activeId)) return;
    onCloseTabs(
      current.filter((tab) => tab.id !== activeId).map((tab) => tab.id),
      activeId,
    );
  }, [onCloseTabs]);

  const onCloseFile = useCallback(
    (paneId: string, fileId: string) => {
      const tab = tabsRef.current.find((entry) =>
        findSurfacePane(entry, paneId),
      );
      if (!tab) return;
      const found = findSurfacePane(tab, paneId);
      if (!found) return;
      const { kind, pane } = found;
      const index = pane.files.findIndex((file) => file.id === fileId);
      if (index < 0) return;
      const file = pane.files[index];
      const needsUnsavedConfirm =
        isFilesystemTab(file) && dirtyFilesRef.current.has(fileId);

      const finishClose = () => {
        if (file.terminal) {
          forgetTerminal(fileId);
          void killPty(fileId);
        }
        const files = pane.files.filter((entry) => entry.id !== fileId);
        let nextFocus = tab.focusedId;
        let nextLayout = tab.layout;
        let nextPanes = surfacePanes(tab, kind);
        if (files.length > 0) {
          nextFocus = paneId;
          const activeFileId =
            pane.activeFileId === fileId
              ? files[Math.min(index, files.length - 1)].id
              : pane.activeFileId;
          nextPanes = nextPanes.map((entry) =>
            entry.id === paneId ? { ...entry, files, activeFileId } : entry,
          );
        } else {
          const sibling = siblingLeafId(tab.layout, paneId);
          const withoutPane = removePane(tab.layout, paneId);
          if (!withoutPane) {
            setDirtyFiles((prev) => {
              const next = new Set(prev);
              next.delete(fileId);
              return next;
            });
            const closePlan = planWorkspaceTabClose({
              tabs: tabsRef.current,
              sessions: sessionsRef.current,
              closingTabId: tab.id,
              scope: tabCloseScope,
              worktreeOf: tabWorktreeOf,
            });
            if (closePlan.action === "close") {
              onCloseTab(
                tab.id,
                file.terminal ? { confirmedTerminalIds: [fileId] } : undefined,
              );
              return;
            }
            const seed = sessionsRef.current[0];
            const session = newSession(
              seed?.harness ?? "claude",
              file.cwd || projectCwd,
              seed?.model,
              seed?.runtimeMode,
              seed?.modelSettings,
            );
            setSessions((prev) => [...prev, session]);
            setTabs((prev) =>
              prev.map((entry) =>
                entry.id === tab.id
                  ? {
                      ...entry,
                      layout: leaf(session.id),
                      focusedId: session.id,
                      editorPanes: [],
                      terminalPanes: [],
                      diffOpen: false,
                      diffFocused: false,
                    }
                  : entry,
              ),
            );
            setComposerFocused(true);
            const navigation = displayedTabNavigation.current;
            const nextId = nextDisplayedTabAfterClose(
              navigation.tabs,
              navigation.activeId,
              tab.id,
            );
            if (nextId) navigation.select?.(nextId);
            return;
          }
          nextLayout = withoutPane;
          nextFocus =
            tab.focusedId === paneId
              ? (sibling ?? firstLeafId(withoutPane))
              : tab.focusedId;
          nextPanes = nextPanes.filter((entry) => entry.id !== paneId);
        }

        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === tab.id
              ? withSurfacePanes(
                  {
                    ...entry,
                    layout: nextLayout,
                    focusedId: nextFocus,
                  },
                  kind,
                  nextPanes,
                )
              : entry,
          ),
        );
        setDirtyFiles((prev) => {
          const next = new Set(prev);
          next.delete(fileId);
          return next;
        });
        if (tab.id === activeTabId && files.length === 0) {
          setComposerFocused(
            sessionsRef.current.some((session) => session.id === nextFocus),
          );
        }
      };

      void (async () => {
        if (needsUnsavedConfirm) {
          const ok = await confirmDiscardUnsaved(
            `Close ${basename(file.path)} without saving?`,
          );
          if (!ok) return;
        }
        if (file.terminal) {
          const ok = await confirmCloseTerminal(file);
          if (!ok) return;
        }
        finishClose();
      })();
    },
    [activeTabId, onCloseTab, projectCwd, tabCloseScope],
  );

  const onCloseOtherFiles = useCallback((paneId: string, fileId: string) => {
    const tab = tabsRef.current.find((entry) => findSurfacePane(entry, paneId));
    if (!tab) return;
    const found = findSurfacePane(tab, paneId);
    if (!found?.pane.files.some((file) => file.id === fileId)) return;
    const closingFiles = found.pane.files.filter((file) => file.id !== fileId);
    if (closingFiles.length === 0) return;
    const closingIds = new Set(closingFiles.map((file) => file.id));
    const unsaved = closingFiles.filter(
      (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
    );
    const terminals = closingFiles.filter((file) => file.terminal);

    const finishClose = () => {
      for (const terminal of terminals) {
        forgetTerminal(terminal.id);
        void killPty(terminal.id);
      }
      setTabs((prev) =>
        prev.map((entry) => {
          if (entry.id !== tab.id) return entry;
          const current = findSurfacePane(entry, paneId);
          if (!current?.pane.files.some((file) => file.id === fileId)) {
            return entry;
          }
          return withSurfacePanes(
            { ...entry, focusedId: paneId },
            current.kind,
            surfacePanes(entry, current.kind).map((pane) =>
              pane.id === paneId
                ? {
                    ...pane,
                    files: pane.files.filter(
                      (file) => !closingIds.has(file.id),
                    ),
                    activeFileId: fileId,
                  }
                : pane,
            ),
          );
        }),
      );
      setDirtyFiles((prev) => {
        const next = new Set(prev);
        for (const id of closingIds) next.delete(id);
        return next;
      });
    };

    void (async () => {
      if (unsaved.length > 0) {
        const ok = await confirmDiscardUnsaved(
          "Close other tabs with unsaved files?",
        );
        if (!ok) return;
      }
      if (terminals.length > 0) {
        const ok = await confirmCloseTerminals(terminals);
        if (!ok) return;
      }
      finishClose();
    })();
  }, []);

  const onClearTabSession = useCallback(
    (id: string, opts?: { confirmed?: boolean; selectNeighbor?: boolean }) => {
      const tab = tabs.find((entry) => entry.id === id);
      if (!tab) return;
      const navigation = displayedTabNavigation.current;
      const neighborId = opts?.selectNeighbor
        ? nextDisplayedTabAfterClose(navigation.tabs, navigation.activeId, id)
        : undefined;
      const selectNeighbor = () => {
        if (neighborId) navigation.select?.(neighborId);
      };
      if (isBlankWorkspaceTab(tab, sessionsRef.current)) {
        selectNeighbor();
        return;
      }

      const closingFiles = [
        ...tab.editorPanes.flatMap((pane) => pane.files),
        ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
      ];
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );

      const oldSessionId = leafIds(tab.layout).find((paneId) =>
        sessionsRef.current.some((session) => session.id === paneId),
      );
      const oldSession = sessionsRef.current.find(
        (session) => session.id === oldSessionId,
      );
      if (!oldSession) return;

      const clear = () => {
        persistSession(oldSession);
        for (const file of closingFiles) {
          if (!file.terminal) continue;
          forgetTerminal(file.id);
          void killPty(file.id);
        }
        for (const shellId of leafIds(tab.layout)) {
          rememberRemoteSession(shellId);
          rememberRemotePendingWorktree(shellId);
        }

        // The blank replacement stays in the tab's worktree, so clearing the
        // last tab there does not switch the workspace back to the project.
        const workspace = tabWorkspace(tab, sessionsRef.current);
        const focus = worktreeFocus(oldSession.cwd);
        const session = {
          ...newSession(
            oldSession.harness,
            oldSession.cwd,
            oldSession.model,
            oldSession.runtimeMode,
            oldSession.modelSettings,
          ),
          ...(workspace && !sameProjectPath(workspace, oldSession.cwd)
            ? {
                worktreeCwd: workspace,
                branch:
                  (focus && sameProjectPath(focus.path, workspace)
                    ? focus.branch
                    : undefined) ??
                  (oldSession.worktreeCwd &&
                  sameProjectPath(oldSession.worktreeCwd, workspace)
                    ? oldSession.branch
                    : undefined) ??
                  undefined,
              }
            : {}),
        };

        setSessions((prev) => [...prev, session]);
        setDirtyFiles((prev) => {
          const updated = new Set(prev);
          for (const file of closingFiles) updated.delete(file.id);
          return updated;
        });
        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  layout: leaf(session.id),
                  focusedId: session.id,
                  editorPanes: [],
                  terminalPanes: [],
                  diffOpen: false,
                  diffFocused: false,
                }
              : entry,
          ),
        );
        setComposerFocused(true);
        void refreshHistory(sidebarCwd);
        selectNeighbor();
      };
      // A view tab opens in a transition; clearing alongside it keeps the
      // blank tab from painting before the view.
      const finishClear = () => {
        if (neighborId && isViewTab(neighborId)) startTransition(clear);
        else clear();
      };

      // The caller already confirmed unsaved files.
      if (unsaved.length === 0 || opts?.confirmed) {
        finishClear();
        return;
      }
      void confirmDiscardUnsaved(
        "Close this conversation with unsaved files?",
      ).then((ok) => ok && finishClear());
    },
    [tabs, persistSession, refreshHistory, sidebarCwd],
  );

  const onRemoteSessionDeleted = useCallback(
    (remoteSessionId: string) => {
      const tab = tabsRef.current.find((entry) =>
        leafIds(entry.layout).some(
          (shellId) => remoteSessionFor(shellId) === remoteSessionId,
        ),
      );
      if (!tab) return;
      const closePlan = planWorkspaceTabClose({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        closingTabId: tab.id,
        scope: tabCloseScope,
        worktreeOf: tabWorktreeOf,
      });
      if (closePlan.action === "keep") onClearTabSession(tab.id);
      else onCloseTab(tab.id);
    },
    [onClearTabSession, onCloseTab, tabCloseScope],
  );

  const seedSession = useCallback((cwd: string) => {
    const seed = sessionsRef.current[0];
    return newSession(
      seed?.harness ?? "claude",
      cwd,
      seed?.model,
      seed?.runtimeMode,
      seed?.modelSettings,
    );
  }, []);

  // The workspace always keeps one tab, so close every other tab and reset
  // the active one to a blank session. `scope` limits this to those tabs,
  // such as the ones the title bar shows. Every confirmation runs before
  // any tab changes, so a cancelled prompt leaves all tabs.
  const onCloseEveryTab = useCallback(
    (scope?: readonly string[]) => {
      const inScope = scope ? new Set(scope) : null;
      const tab = tabsRef.current.find(
        (entry) => entry.id === activeTabIdRef.current,
      );
      if (!tab || (inScope && !inScope.has(tab.id))) return;

      const otherIds = tabsRef.current
        .filter((entry) => entry.id !== tab.id)
        .filter((entry) => !inScope || inScope.has(entry.id))
        .map((entry) => entry.id);
      const keptFiles = [
        ...tab.editorPanes.flatMap((pane) => pane.files),
        ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
      ];
      const closingFiles = [
        ...tabsRef.current
          .filter((entry) => otherIds.includes(entry.id))
          .flatMap((entry) => [
            ...entry.editorPanes.flatMap((pane) => pane.files),
            ...(entry.terminalPanes ?? []).flatMap((pane) => pane.files),
          ]),
        ...keptFiles,
      ];
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );
      const terminals = closingFiles.filter((file) => file.terminal);

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscardUnsaved(
            "Close all tabs with unsaved files?",
          );
          if (!ok) return;
        }
        if (terminals.length > 0) {
          const ok = await confirmCloseTerminals(terminals);
          if (!ok) return;
        }
        if (otherIds.length > 0) {
          onCloseTabs(otherIds, tab.id, { confirmed: true });
        }
        const hasSession = leafIds(tab.layout).some((paneId) =>
          sessionsRef.current.some((session) => session.id === paneId),
        );
        if (hasSession) {
          onClearTabSession(tab.id, { confirmed: true });
          return;
        }
        // The tab held no session: seed one so the workspace stays usable.
        const session = seedSession(keptFiles[0]?.cwd || projectCwd);
        setSessions((prev) => [...prev, session]);
        setDirtyFiles((prev) => {
          const updated = new Set(prev);
          for (const file of keptFiles) updated.delete(file.id);
          return updated;
        });
        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === tab.id ? resetTabToSession(entry, session.id) : entry,
          ),
        );
        setComposerFocused(true);
      })();
    },
    [onCloseTabs, onClearTabSession, projectCwd, seedSession],
  );

  const onCloseAllTabs = useCallback(() => {
    closeMonoView();
    const tab = tabsRef.current.find(
      (entry) => entry.id === activeTabIdRef.current,
    );
    if (!tab) return;

    // Stage one: files open in the active tab's editor panes close first.
    // Only when none are open does the command close every workspace tab.
    const editorFiles = tab.editorPanes.flatMap((pane) => pane.files);
    if (editorFiles.length > 0) {
      const remaining = closeSurfacePanes(tab, "editor");
      if (!remaining) {
        const closePlan = planWorkspaceTabClose({
          tabs: tabsRef.current,
          sessions: sessionsRef.current,
          closingTabId: tab.id,
          scope: tabCloseScope,
          worktreeOf: tabWorktreeOf,
        });
        if (closePlan.action === "close") {
          onCloseTab(tab.id);
          return;
        }
      }
      const unsaved = editorFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );

      const finishClose = () => {
        let nextTab: WorkspaceTab;
        let focusesSession: boolean;
        if (remaining) {
          nextTab = remaining;
          focusesSession = sessionsRef.current.some(
            (session) => session.id === remaining.focusedId,
          );
        } else {
          // The tab held only editor panes and must stay: seed a session.
          const session = seedSession(editorFiles[0].cwd || projectCwd);
          setSessions((prev) => [...prev, session]);
          nextTab = resetTabToSession(tab, session.id);
          focusesSession = true;
        }
        setTabs((prev) =>
          prev.map((entry) => (entry.id === tab.id ? nextTab : entry)),
        );
        setDirtyFiles((prev) => {
          const updated = new Set(prev);
          for (const file of editorFiles) updated.delete(file.id);
          return updated;
        });
        setComposerFocused(focusesSession);
      };

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscardUnsaved(
            "Close all open files with unsaved changes?",
          );
          if (!ok) return;
        }
        finishClose();
      })();
      return;
    }

    // Stage two: no files are open, so close every workspace tab.
    onCloseEveryTab();
  }, [onCloseEveryTab, onCloseTab, projectCwd, seedSession, tabCloseScope]);

  const onClosePane = useCallback(
    (sessionId?: string) => {
      if (monoViewIdRef.current) {
        closeMonoView();
        setComposerFocused(true);
        return;
      }
      // The project terminal is shared by every workspace tab in the project.
      // Pane and title-bar close buttons stay scoped to workspace tabs and
      // panes. ⌘W / Ctrl+W goes through onCloseFocused to reach the dock.
      if (sessionId === undefined && projectTerminalFocused) {
        const dock = findProjectTerminal(
          projectTerminalsRef.current,
          projectCwdRef.current,
        );
        if (dock) {
          onCloseProjectTerminal(dock.pane.activeFileId);
          return;
        }
      }
      if (!activeTab) return;
      const focusedSurface = findSurfacePane(activeTab, activeTab.focusedId);
      if (sessionId === undefined && focusedSurface) {
        onCloseFile(focusedSurface.pane.id, focusedSurface.pane.activeFileId);
        return;
      }
      const closingId = sessionId ?? activeTab.focusedId;
      const ids = leafIds(activeTab.layout);
      const sessionIds = ids.filter((paneId) =>
        sessionsRef.current.some((session) => session.id === paneId),
      );
      if (!sessionIds.includes(closingId)) return;
      sidechatContextPreflights.current.cancel(closingId);
      const nextTab = closeLeaf(activeTab, closingId);
      if (!nextTab) {
        const closePlan = planWorkspaceTabClose({
          tabs: tabsRef.current,
          sessions: sessionsRef.current,
          closingTabId: activeTab.id,
          scope: tabCloseScope,
          worktreeOf: tabWorktreeOf,
        });
        if (closePlan.action === "keep") {
          onClearTabSession(activeTab.id, { selectNeighbor: true });
        } else {
          onCloseTab(activeTab.id);
        }
        return;
      }
      persistSession(sessionsRef.current.find((s) => s.id === closingId));
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? { ...t, layout: nextTab.layout, focusedId: nextTab.focusedId }
            : t,
        ),
      );
      if (closingId === activeTab.focusedId) {
        setComposerFocused(
          nextTab &&
            sessionsRef.current.some(
              (session) => session.id === nextTab.focusedId,
            ),
        );
      }
      void refreshHistory(sidebarCwd);
    },
    [
      activeTab,
      closeMonoView,
      onCloseFile,
      onCloseProjectTerminal,
      onCloseTab,
      onClearTabSession,
      persistSession,
      projectTerminalFocused,
      refreshHistory,
      sidebarCwd,
      tabCloseScope,
    ],
  );

  /** The dock terminal that ⌘T / ⌘W act on while the keyboard is in the dock. */
  const focusedDockTerminal = useCallback(() => {
    // Require DOM focus as well as the dock flag: the flag outlives clicks on
    // chrome that does not clear it, and the shortcuts must follow the keyboard.
    const dockFocused =
      projectTerminalFocusedRef.current &&
      Boolean(document.activeElement?.closest("[data-project-terminal-dock]"));
    return focusedDockTerminalId(
      findProjectTerminal(projectTerminalsRef.current, projectCwdRef.current),
      dockFocused,
    );
  }, []);

  /** ⌘T / Ctrl+T: add a dock terminal while the dock has focus, else a tab. */
  const onNewFocused = useCallback(() => {
    if (focusedDockTerminal()) onNewTerminal();
    else onNew();
  }, [focusedDockTerminal, onNew, onNewTerminal]);

  /** ⌘W / Ctrl+W: close the focused dock terminal, else the focused pane. */
  const onCloseFocused = useCallback(() => {
    const fileId = focusedDockTerminal();
    if (fileId) onCloseProjectTerminal(fileId);
    else onClosePane();
  }, [focusedDockTerminal, onCloseProjectTerminal, onClosePane]);

  const onCloseTitleTab = useCallback(
    (id: string) => {
      // The inset layout shows a Mono as its own tab, which closing another
      // tab leaves alone.
      if (!insetLayoutRef.current) closeMonoView();
      const closePlan = planWorkspaceTabClose({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        closingTabId: id,
        scope: tabCloseScope,
        worktreeOf: tabWorktreeOf,
      });
      if (closePlan.action === "keep" && id === activeTabIdRef.current) {
        onClosePane();
        return;
      }
      onCloseTab(id);
    },
    [onClosePane, onCloseTab, tabCloseScope],
  );

  /** Open tabs per workspace in the sidebar's project, keyed by worktree
   * path, so the switcher can show what each worktree still has open. */
  const worktreeTabStats = useMemo(() => {
    const stats = new Map<string, { tabs: number; busy: boolean }>();
    if (!sidebarCwd || sidebarCwd === "~" || isRemoteProjectPath(sidebarCwd))
      return stats;
    for (const tab of filterTabsForProject(tabs, sessions, sidebarCwd)) {
      const workspace = tabWorkspace(tab, sessions) ?? sidebarCwd;
      const key = pathKey(workspace);
      const entry = stats.get(key) ?? { tabs: 0, busy: false };
      entry.tabs += 1;
      entry.busy ||= leafIds(tab.layout).some(
        (id) => sessions.find((session) => session.id === id)?.busy,
      );
      stats.set(key, entry);
    }
    return stats;
  }, [tabs, sessions, sidebarCwd, tabWorkspace, workspaceNavigation.revision]);
  const deckProjectTabs = useMemo(() => {
    // A projectless session belongs to no project, so it stands on its own
    // rather than trailing the last project's tabs.
    const active = tabs.find((tab) => tab.id === activeTabId);
    if (active && !workspaceTabCwd(active, sessions)) return [active];
    // Each worktree keeps its own tabs; the others stay open, just hidden.
    const worktree = projectWorktree?.path ?? projectCwd;
    return filterTabsForProject(tabs, sessions, projectCwd).filter((tab) => {
      if (tab.id === activeTabId) return true;
      const workspace = tabWorkspace(tab, sessions);
      return !workspace || sameProjectPath(workspace, worktree);
    });
  }, [
    activeTabId,
    tabs,
    sessions,
    projectCwd,
    projectWorktree?.path,
    tabWorkspace,
    workspaceNavigation.revision,
  ]);

  const onNext = useCallback(() => {
    if (monoViewIdRef.current) {
      activateTab(activeTabId);
      return;
    }
    const index = deckProjectTabs.findIndex((t) => t.id === activeTabId);
    if (index >= 0)
      activateTab(deckProjectTabs[(index + 1) % deckProjectTabs.length].id);
  }, [activateTab, activeTabId, deckProjectTabs]);

  const onPrev = useCallback(() => {
    if (monoViewIdRef.current) {
      activateTab(activeTabId);
      return;
    }
    const index = deckProjectTabs.findIndex((t) => t.id === activeTabId);
    if (index >= 0) {
      activateTab(
        deckProjectTabs[
          (index - 1 + deckProjectTabs.length) % deckProjectTabs.length
        ].id,
      );
    }
  }, [activateTab, activeTabId, deckProjectTabs]);

  const onVisitBack = useCallback(() => {
    if (monoViewIdRef.current) {
      activateTab(activeTabIdRef.current);
      return;
    }
    const openIds = new Set(tabsRef.current.map((tab) => tab.id));
    const pruned = pruneTabVisitHistory(
      tabVisitRef.current,
      openIds,
      activeTabIdRef.current,
    );
    const next = tabVisitBack(pruned);
    if (!next || !openIds.has(next.current)) return;
    tabVisitFromHistoryRef.current = true;
    commitTabVisit(next);
    activateTab(next.current);
  }, [activateTab, commitTabVisit]);

  const onVisitForward = useCallback(() => {
    if (monoViewIdRef.current) {
      activateTab(activeTabIdRef.current);
      return;
    }
    const openIds = new Set(tabsRef.current.map((tab) => tab.id));
    const pruned = pruneTabVisitHistory(
      tabVisitRef.current,
      openIds,
      activeTabIdRef.current,
    );
    const next = tabVisitForward(pruned);
    if (!next || !openIds.has(next.current)) return;
    tabVisitFromHistoryRef.current = true;
    commitTabVisit(next);
    activateTab(next.current);
  }, [activateTab, commitTabVisit]);

  const onActivate = useCallback(
    (slot: number) => {
      const tab =
        slot < 0
          ? deckProjectTabs[deckProjectTabs.length - 1]
          : deckProjectTabs[slot];
      if (tab) activateTab(tab.id);
    },
    [activateTab, deckProjectTabs],
  );

  const onFocusPane = useCallback(
    (paneId: string) => {
      if (paneId === monoViewIdRef.current) {
        setMonoShownSessionFocused(false);
        setProjectTerminalFocused(false);
        setComposerFocused(true);
        return;
      }
      if (paneId === shownMonoSessionIdRef.current) {
        setMonoShownSessionFocused(true);
        setProjectTerminalFocused(false);
        setComposerFocused(true);
        return;
      }
      // Over the Mono, only its sidebar holds panes outside the workspace: a
      // launched session sliding away as another opens. Its late focus must
      // not close the Mono and send that session to its project.
      if (
        monoViewIdRef.current &&
        !tabsRef.current.some((tab) => leafIds(tab.layout).includes(paneId))
      )
        return;
      closeMonoView();
      if (
        tabsRef.current.find((tab) => tab.id === activeTabIdRef.current)
          ?.focusedId !== paneId
      )
        workspaceNavigation.cancel();
      setProjectTerminalFocused(false);
      if (inboxAskPortal?.sessionId === paneId) {
        setComposerFocused(true);
        return;
      }
      setTabs((prev) => {
        const selectedId = activeTabIdRef.current;
        const selected = prev.find((tab) => tab.id === selectedId);
        if (!selected || (selected.focusedId === paneId && !selected.diffFocused)) return prev;
        return prev.map((tab) => tab.id === selectedId
          ? { ...tab, focusedId: paneId, diffFocused: false }
          : tab);
      });
      setComposerFocused(
        sessionsRef.current.some((session) => session.id === paneId),
      );
    },
    [inboxAskPortal, closeMonoView],
  );

  const onOpenDiff = useCallback(
    (
      path?: string,
      optionsOrSession?: OpenDiffOptions | { sessionId: string; cwd: string },
      changeKindParam?: GitFileDiffKind,
      pin = false,
      options?: { exact?: boolean },
    ) => {
      void (async () => {
        const session = isSessionDiffOptions(optionsOrSession)
          ? optionsOrSession
          : undefined;
        const fileOpts =
          optionsOrSession && !isSessionDiffOptions(optionsOrSession)
            ? optionsOrSession
            : undefined;
        const changeKind = changeKindParam ?? fileOpts?.kind;

        const diffCwd = session?.cwd ?? fileOpts?.cwd ?? gitCwdRef.current;
        const diffProjectCwd = session
          ? sessionsRef.current.find((entry) => entry.id === session.sessionId)
              ?.cwd
          : sidebarCwdRef.current;
        const resolved = path
          ? options?.exact
            ? path
            : ((await resolveOpenablePath(diffCwd, path)) ?? path)
          : undefined;
        if (resolved) rememberOpenedFile(diffCwd, resolved);
        setTabs((prev) =>
          prev.map((tab) => {
            if (tab.id !== activeTabId) return tab;
            if (session) {
              return openSessionChangesTab(
                tab,
                session.cwd,
                session.sessionId,
                resolved,
                diffProjectCwd,
                pin,
              );
            }
            const isDeleted = fileOpts?.status === "deleted";
            if (loadDiffViewer() === "unified") {
              return openChangesTab(
                tab,
                diffCwd,
                resolved,
                changeKind,
                diffProjectCwd,
              );
            }
            if (!resolved) return tab;
            if (isDeleted) {
              return openEditorTab(
                tab,
                newGitDiffTab(
                  resolved,
                  sidebarCwdRef.current,
                  changeKind ?? "unstaged",
                  true,
                ),
                { pin },
              );
            }
            return openEditorTab(
              tab,
              newFileTab(resolved, diffCwd, true, changeKind, diffProjectCwd),
              { pin },
            );
          }),
        );
        setSidebarTab("changes", diffProjectCwd);
        setComposerFocused(false);
      })();
    },
    [activeTabId],
  );

  // A Mono view covers the workspace, so its session changes open on the
  // overview's Changes tab instead of in a project tab hidden behind it.
  const openMonoChanges = useCallback((request: MonoChangesRequest) => {
    setMonoShownSession(null);
    setMonoOverviewDocument(null);
    setMonoChangesRequest(request);
    setMonoOverviewTab("changes");
    setMonoOverviewOpen(true);
  }, []);
  const onOpenMonoDiff = useCallback(
    (path?: string, session?: { sessionId: string; cwd: string }) => {
      if (!session) {
        onOpenDiff(path);
        return;
      }
      openMonoChanges({ path });
    },
    [onOpenDiff, openMonoChanges],
  );
  const onCommitMonoChanges = useCallback(
    () => openMonoChanges({}),
    [openMonoChanges],
  );

  const onOpenWorkingTreeDiff = useCallback(
    (
      path: string,
      options?: GitFileDiffKind | OpenFileDiffOptions,
      pin = false,
    ) => {
      const fileOptions = typeof options === "string" ? { kind: options } : options;
      return onOpenDiff(path, fileOptions, undefined, pin, { exact: true });
    },
    [onOpenDiff],
  );

  /** Stack one section's working-tree changes in one review, whatever the diff-view setting. */
  const onOpenAllChanges = useCallback(
    // Fork (L-370): `cwd` is the repository picked inside a multi-repo folder.
    (kind: GitFileDiffKind, cwd?: string) => {
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTabId
            ? openChangesTab(
                tab,
                cwd ?? gitCwdRef.current,
                undefined,
                kind,
                sidebarCwdRef.current,
              )
            : tab,
        ),
      );
      setComposerFocused(false);
    },
    [activeTabId],
  );

  const onOpenCommit = useCallback(
    (commit: GitHistoryCommit, pin?: boolean, cwd?: string) => {
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTabId
            ? openCommitTab(
                tab,
                cwd ?? gitCwdRef.current,
                {
                  sha: commit.sha,
                  shortSha: commit.shortSha,
                  subject: commit.subject,
                },
                sidebarCwdRef.current,
                pin,
              )
            : tab,
        ),
      );
      setComposerFocused(false);
    },
    [activeTabId],
  );

  const onShowSourceControl = useCallback(() => {
    setSidebarTab("changes");
  }, []);

  const onToggleChanges = useCallback(() => {
    onShowSourceControl();
  }, [onShowSourceControl]);

  const onReorderTabs = useCallback(
    (ids: string[], movedId?: string) => {
      setTabs((prev) => {
        const visibleIds = new Set(ids);
        const visibleTabs = prev.filter((tab) => visibleIds.has(tab.id));
        if (movedId) {
          const reordered = applyGroupedReorder(
            visibleTabs,
            ids,
            movedId,
            projectOfTab,
          );
          return reordered ? mergeOrderedSubset(prev, reordered) : prev;
        }
        return mergeOrderedSubset(prev, orderByIds(visibleTabs, ids));
      });
    },
    [projectOfTab],
  );

  const onReorderFiles = useCallback((paneId: string, ids: string[]) => {
    setTabs((prev) =>
      prev.map((tab) => {
        const found = findSurfacePane(tab, paneId);
        if (!found) return tab;
        return withSurfacePanes(
          tab,
          found.kind,
          surfacePanes(tab, found.kind).map((pane) =>
            pane.id === paneId
              ? { ...pane, files: orderByIds(pane.files, ids) }
              : pane,
          ),
        );
      }),
    );
  }, []);

  const onMovePane = useCallback(
    (fromId: string, toId: string, edge: PaneEdge) => {
      setTabs((prev) =>
        prev.map((tab) => {
          return leafIds(tab.layout).includes(fromId)
            ? {
                ...tab,
                layout: movePane(tab.layout, fromId, toId, edge),
                focusedId: fromId,
              }
            : tab;
        }),
      );
    },
    [],
  );

  const onDetachPane = useCallback(
    (paneId: string, targetTabId: string, position: "before" | "after") => {
      const result = applyDetachPaneToTab({
        tabs: tabsRef.current,
        paneId,
        targetTabId,
        position,
      });
      if (!result) return;

      tabsRef.current = result.tabs;
      setTabs(result.tabs);
      setProjectTerminalFocused(false);
      activateTab(result.activeTabId, result.focusedId);
    },
    [activateTab],
  );

  const focusOpenSession = useCallback((sessionId: string) => {
    const tab = findOpenSessionTab(
      tabsRef.current,
      sessionsRef.current,
      sessionId,
    );
    if (!tab) return false;
    loadedSessionCache.current.delete(sessionId);
    setActiveTabId(tab.id);
    setTabs((prev) =>
      prev.map((entry) =>
        entry.id === tab.id ? { ...entry, focusedId: sessionId } : entry,
      ),
    );
    setComposerFocused(true);
    return true;
  }, []);

  const replaceBlankPaneWithSession = useCallback((session: Session) => {
    const tab =
      tabsRef.current.find((entry) => entry.id === activeTabIdRef.current) ??
      tabsRef.current[0];
    if (!tab) return false;

    const paneId = isBlankSession(
      sessionsRef.current.find((entry) => entry.id === tab.focusedId),
    )
      ? tab.focusedId
      : leafIds(tab.layout).find((id) =>
          isBlankSession(sessionsRef.current.find((entry) => entry.id === id)),
        );
    if (!paneId || paneId === session.id) return false;

    lastPersisted.current.delete(paneId);
    queueSchedulerRef.current?.removeSession(paneId);
    {
      const blank = sessionsRef.current.find((entry) => entry.id === paneId);
      if (blank) void forgetHarnessSession(blank.harness, paneId);
    }
    setSessions((prev) => {
      const next = prev.filter((entry) => entry.id !== paneId);
      return next.some((entry) => entry.id === session.id)
        ? next
        : [...next, session];
    });
    setTabs((prev) =>
      prev.map((entry) =>
        entry.id === tab.id
          ? {
              ...entry,
              layout: replaceLeafId(entry.layout, paneId, session.id),
              focusedId: session.id,
            }
          : entry,
      ),
    );
    setActiveTabId(tab.id);
    setComposerFocused(true);
    return true;
  }, []);

  const invalidateLoadedSession = useCallback((sessionId: string) => {
    openingSessionIds.current.delete(sessionId);
    loadedSessionCache.current.delete(sessionId);
    sessionLoads.current.delete(sessionId);
    sessionLoadEpochs.current.set(
      sessionId,
      (sessionLoadEpochs.current.get(sessionId) ?? 0) + 1,
    );
  }, []);

  const loadStoredSession = useCallback(
    (sessionId: string): Promise<Session | null> => {
      const cached = loadedSessionCache.current.get(sessionId);
      if (cached) {
        // The cache owns closed sessions only. Transfer this reference into
        // live state instead of retaining a stale duplicate while it changes.
        loadedSessionCache.current.delete(sessionId);
        return Promise.resolve(cached);
      }

      const pending = sessionLoads.current.get(sessionId);
      if (pending) return pending;

      const epoch = sessionLoadEpochs.current.get(sessionId) ?? 0;
      const loading = readSession(sessionId)
        .then((loaded) => {
          if (
            !loaded ||
            removingSessionIds.current.has(sessionId) ||
            (sessionLoadEpochs.current.get(sessionId) ?? 0) !== epoch
          ) {
            return null;
          }
          return loaded;
        })
        .catch(() => null);
      sessionLoads.current.set(sessionId, loading);
      void loading.then(() => {
        if (sessionLoads.current.get(sessionId) === loading) {
          sessionLoads.current.delete(sessionId);
        }
      });
      return loading;
    },
    [],
  );

  const ensureOpenSession = useCallback(
    async (sessionId: string): Promise<Session | null> => {
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (open) return open;

      openingSessionIds.current.add(sessionId);
      const restored = await loadStoredSession(sessionId);
      if (!restored || removingSessionIds.current.has(sessionId)) {
        openingSessionIds.current.delete(sessionId);
        void refreshHistory(sidebarCwd);
        return null;
      }
      loadedSessionCache.current.delete(sessionId);
      const appeared = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (appeared) return appeared;
      if (
        !restored.worktreeRemoved &&
        restored.providerSessionId &&
        isLiveHarness(restored.harness)
      ) {
        bindHarnessSession(
          restored.harness,
          restored.id,
          restored.providerSessionId,
          sessionWorkCwd(restored),
          restored.providerAccountId,
          restored.blocks,
        );
      }
      lastPersisted.current.set(restored.id, persistFingerprint(restored));
      const queueKey = queuePersistFingerprint(restored);
      queueSchedulerRef.current?.initSession(restored.id, queueKey);
      if (!sessionsRef.current.some((session) => session.id === restored.id)) {
        const next = [...sessionsRef.current, restored];
        sessionsRef.current = next;
        setSessions(next);
        // Provider log reads (old shell labels, subagent trails, interjections)
        // must not sit between the hotkey and the saved conversation. Apply
        // them later only if this transcript has not advanced in the meantime.
        void repairSession(restored, { persist: false })
          .then((repaired) => {
            if (repaired.blocks === restored.blocks) return;
            updateSessionState(sessionsRef, setSessions, (current) => {
              let changed = false;
              const next = current.map((session) => {
                if (session.id !== restored.id) return session;
                const repairedSession = applySessionRepair(
                  session,
                  restored,
                  repaired,
                );
                changed ||= repairedSession !== session;
                return repairedSession;
              });
              return changed ? next : current;
            });
          })
          .catch(() => undefined);
      }
      return restored;
    },
    [loadStoredSession, refreshHistory, sidebarCwd],
  );

  // Focus mode grid upkeep (L-123). Ids seen live this Focus visit: one that
  // then leaves `sessions` was deleted or closed and is dropped, while one
  // never seen (restored grid, parked chat) is loaded from storage first.
  const focusSeenIds = useRef(new Set<string>());
  const focusLoadingIds = useRef(new Set<string>());
  const focusPrevWorkingIds = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const previous = focusPrevWorkingIds.current;
    focusPrevWorkingIds.current = workingSessionIds;
    // Zen keeps the chats it shows; a starting chat waits in its dropdown.
    if (!focusMode || zenMode) return;
    // Only chats that start working join: closing a running pane keeps it closed.
    const started = sessionsRef.current.filter(
      (session) =>
        workingSessionIds.has(session.id) &&
        !previous.has(session.id) &&
        isFocusEligible(session),
    );
    if (started.length === 0) return;
    setFocusGrid((grid) =>
      started.reduce((next, session) => addToFocusGrid(next, session.id), grid),
    );
  }, [focusMode, sessionsRef, workingSessionIds, zenMode]);
  useEffect(() => {
    if (!focusMode) return;
    const present = new Set(sessions.map((session) => session.id));
    const ids = focusGridIds(focusGrid);
    const gone = new Set(
      ids.filter((id) => !present.has(id) && focusSeenIds.current.has(id)),
    );
    for (const id of ids) if (present.has(id)) focusSeenIds.current.add(id);
    if (gone.size > 0) {
      for (const id of gone) focusSeenIds.current.delete(id);
      setFocusGrid((grid) => pruneFocusGrid(grid, (id) => !gone.has(id)));
    }
    for (const id of ids) {
      if (present.has(id) || gone.has(id) || focusLoadingIds.current.has(id))
        continue;
      focusLoadingIds.current.add(id);
      void ensureOpenSession(id)
        .catch(() => null)
        .then((session) => {
          focusLoadingIds.current.delete(id);
          if (!session) setFocusGrid((grid) => removeFromFocusGrid(grid, id));
        });
    }
  }, [ensureOpenSession, focusGrid, focusMode, sessions]);

  /** Leaves Zen; set below. Leaving Focus while in Zen leaves Zen too. */
  const zenLeaveRef = useRef<(toWorkspace: boolean) => void>(() => undefined);
  const onToggleFocusMode = useCallback(() => {
    if (zenModeRef.current) {
      zenLeaveRef.current(true);
      return;
    }
    if (focusModeRef.current) {
      focusSeenIds.current.clear();
      const entryCwd = focusEntryCwd.current;
      focusEntryCwd.current = null;
      if (entryCwd != null) setProjectCwd(entryCwd);
      setFocusMode(false);
      setComposerFocusToken((token) => token + 1);
      return;
    }
    const working = sessionsRef.current.filter(
      (session) => isSessionWorking(session) && isFocusEligible(session),
    );
    setFocusGrid((grid) =>
      working.reduce((next, session) => addToFocusGrid(next, session.id), grid),
    );
    setProjectTerminalFocused(false);
    setComposerFocused(true);
    setComposerFocusToken((token) => token + 1);
    focusEntryCwd.current = projectCwdRef.current;
    setFocusMode(true);
  }, [sessionsRef]);

  const onFocusFocusPane = useCallback((sessionId: string) => {
    setFocusPaneChoice(sessionId);
    setProjectTerminalFocused(false);
    setComposerFocused(true);
  }, []);

  const onCloseFocusPane = useCallback((sessionId: string) => {
    // Closing the focused chat focuses a neighbour from its project, so the
    // view stays there instead of falling back to the first chat (L-146).
    if (sessionId === focusPaneIdRef.current) {
      const next = focusAfterClose(focusGridRef.current, sessionId, (id) =>
        sessionsRef.current.find((session) => session.id === id)?.cwd,
      );
      setFocusPaneChoice(next);
    }
    setFocusGrid((grid) => removeFromFocusGrid(grid, sessionId));
  }, []);
  /**
   * Fork (L-158): a Focus project tab's close takes all of its chats out at
   * once. When the focused chat is among them, focus moves to the nearest chat
   * that stays, worked out on the grid without the others being closed.
   */
  const onCloseFocusPanes = useCallback((sessionIds: readonly string[]) => {
    const focused = focusPaneIdRef.current;
    if (focused && sessionIds.includes(focused)) {
      const remaining = sessionIds.reduce(
        (grid, id) => (id === focused ? grid : removeFromFocusGrid(grid, id)),
        focusGridRef.current,
      );
      setFocusPaneChoice(
        focusAfterClose(remaining, focused, (id) =>
          sessionsRef.current.find((session) => session.id === id)?.cwd,
        ),
      );
    }
    setFocusGrid((grid) =>
      sessionIds.reduce((next, id) => removeFromFocusGrid(next, id), grid),
    );
  }, []);

  /**
   * Puts a chat in the grid and focuses it. When it would land out of sight
   * ("+N more", or a column the window has no room for) it trades places
   * with the focused pane, which moves to "+N more".
   */
  const placeInFocus = useCallback((sessionId: string) => {
    if (zenModeRef.current) {
      // Zen shows it in the focused pane (L-230).
      setZenGrid((grid) => {
        const at = zenIds(grid).indexOf(focusPaneIdRef.current ?? "");
        return zenShow(grid, Math.max(0, at), sessionId);
      });
    } else {
      setFocusGrid((grid) => {
        const next = addToFocusGrid(grid, sessionId);
        const shown = visibleFocusGrid(next, focusColumnCapRef.current);
        if (!shown.hidden.includes(sessionId)) return next;
        const visibleIds = shown.columns.flat();
        const target =
          focusPaneIdRef.current && visibleIds.includes(focusPaneIdRef.current)
            ? focusPaneIdRef.current
            : visibleIds[0];
        return target ? swapInFocusGrid(next, sessionId, target) : next;
      });
    }
    setFocusPaneChoice(sessionId);
    setProjectTerminalFocused(false);
    setComposerFocused(true);
    setComposerFocusToken((token) => token + 1);
  }, []);
  const placeInFocusRef = useRef(placeInFocus);
  placeInFocusRef.current = placeInFocus;

  const onFocusStartNew = useCallback(
    (cwd: string) => {
      const session = newWorkspaceSession(cwd, sessionDefaults?.runtimeMode);
      setSessions((prev) => [...prev, session]);
      placeInFocus(session.id);
    },
    [placeInFocus, sessionDefaults?.runtimeMode, setSessions],
  );
  /** New chat in the focused pane's project, else the current project. */
  const onFocusNewChat = useCallback(() => {
    const focused = sessionsRef.current.find(
      (session) => session.id === focusPaneIdRef.current,
    );
    onFocusStartNew(focused?.cwd ?? sidebarCwd);
  }, [onFocusStartNew, sessionsRef, sidebarCwd]);

  const onFocusContinue = useCallback(
    async (sessionId: string) => {
      const session = await ensureOpenSession(sessionId).catch(() => null);
      if (session) placeInFocus(session.id);
    },
    [ensureOpenSession, placeInFocus],
  );

  // Fork (L-153): a sidebar session dropped on Focus opens there, as the
  // Continue picker does.
  const onFocusDropSession = useCallback(
    (sessionId: string) => void onFocusContinue(sessionId),
    [onFocusContinue],
  );
  // Fork (L-152): Focus in the new layout always shows the hover sidebar,
  // whatever the saved choice; leaving Focus shows the saved one again.
  const sidebarPinnedShown = sessionSidebarOpen && !(insetLayout && focusMode);

  /** A review opens in the workspace, so Focus steps aside for it. */
  const onFocusOpenDiff = useCallback(
    (path?: string, session?: { sessionId: string; cwd: string }) => {
      if (focusModeRef.current) onToggleFocusMode();
      onOpenDiff(path, session);
    },
    [onOpenDiff, onToggleFocusMode],
  );
  const onFocusColumnCapChange = useCallback((cap: number) => {
    focusColumnCapRef.current = cap;
  }, []);

  const onPrefetchHistorySession = useCallback(
    (sessionId: string) => {
      if (
        removingSessionIds.current.has(sessionId) ||
        sessionsRef.current.some((session) => session.id === sessionId) ||
        loadedSessionCache.current.has(sessionId) ||
        sessionLoads.current.has(sessionId) ||
        activeSessionPrefetch.current
      ) {
        return;
      }
      const loading = loadStoredSession(sessionId);
      activeSessionPrefetch.current = loading;
      void loading.then((loaded) => {
        if (
          loaded &&
          !removingSessionIds.current.has(sessionId) &&
          !sessionsRef.current.some((session) => session.id === sessionId)
        ) {
          rememberLoadedSession(loadedSessionCache.current, loaded);
        }
        if (activeSessionPrefetch.current === loading) {
          activeSessionPrefetch.current = null;
        }
      });
    },
    [loadStoredSession],
  );

  const revealLinkedSessionUpdate = useCallback(
    (sessionId: string, update: LinkedSessionUpdate) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (!session?.linkedWorkItem) return;
      if (
        session.linkedWorkItemUpdateCard?.updatedAt === update.updatedAt &&
        session.linkedWorkItemUpdateCard.status !== "error"
      ) {
        return;
      }
      if (
        linkedWorkItemActivityFetches.current.get(sessionId) ===
        update.updatedAt
      ) {
        return;
      }
      const pending = pendingLinkedWorkItemUpdateCard(update);
      linkedWorkItemActivityFetches.current.set(sessionId, update.updatedAt);
      // A stale/error card should not remain visible while fresh details load.
      // The session itself is already open; this request stays fully detached
      // from the navigation path.
      setLinkedWorkItemUpdateCard(sessionId, (current) =>
        current?.updatedAt === update.updatedAt && current.status === "ready"
          ? current
          : undefined,
      );

      void githubWorkItemThread(
        session.cwd,
        session.linkedWorkItem.repo,
        session.linkedWorkItem.kind,
        session.linkedWorkItem.number,
        { force: true },
      ).then(
        (thread) => {
          if (
            linkedWorkItemActivityFetches.current.get(sessionId) !==
            pending.updatedAt
          ) {
            return;
          }
          linkedWorkItemActivityFetches.current.delete(sessionId);
          if (
            linkedSessionUpdatesRef.current.get(sessionId)?.updatedAt !==
            pending.updatedAt
          ) {
            return;
          }
          setLinkedWorkItemUpdateCard(sessionId, () =>
            completeLinkedWorkItemUpdateCard(pending, thread),
          );
        },
        () => {
          if (
            linkedWorkItemActivityFetches.current.get(sessionId) !==
            pending.updatedAt
          ) {
            return;
          }
          linkedWorkItemActivityFetches.current.delete(sessionId);
          if (
            linkedSessionUpdatesRef.current.get(sessionId)?.updatedAt !==
            pending.updatedAt
          ) {
            return;
          }
          setLinkedWorkItemUpdateCard(sessionId, () =>
            failLinkedWorkItemUpdateCard(pending),
          );
        },
      );
    },
    [setLinkedWorkItemUpdateCard],
  );

  const onAskInboxItem = useCallback(
    (item: InboxItem): Promise<string> => {
      const key = inboxAskKey(item);
      const pending = openingInboxSessions.current.get(key);
      if (pending) return pending;
      const opening = (async () => {
        let session = sessionsRef.current.find(
          (entry) => entry.inboxAsk?.key === key,
        );
        if (!session) {
          const candidate = item.projectPath || sidebarCwd;
          const cwd =
            candidate && candidate !== "~"
              ? candidate
              : await invoke<string>("default_cwd");
          const description =
            item.provider === "linear" || item.provider === "jira"
              ? await inboxTrackerDescription(item)
              : item.provider === "gitlab" &&
                  (item.kind === "issue" || item.kind === "pr")
                ? (
                    peekGitlabWorkItemDetails(
                      item.repo,
                      item.kind,
                      item.number,
                    ) ??
                    (await gitlabWorkItemDetails(
                      item.repo,
                      item.kind,
                      item.number,
                    ))
                  ).body
                : item.provider === "azuredevops" &&
                    (item.kind === "issue" || item.kind === "pr")
                  ? (
                      peekAzureDevOpsWorkItemDetails(
                        item.repo,
                        item.kind,
                        item.number,
                      ) ??
                      (await azureDevOpsWorkItemDetails(
                        item.repo,
                        item.kind,
                        item.number,
                      ))
                    ).body
                  : undefined;
          session = {
            ...newDefaultSession(cwd),
            title: `Ask · ${item.title}`,
            inboxAsk: {
              key,
              title: item.title,
              url: item.url,
              provider: item.provider,
              description,
            },
          };
          sessionsRef.current = [...sessionsRef.current, session];
          setSessions(sessionsRef.current);
        }
        return session.id;
      })();
      openingInboxSessions.current.set(key, opening);
      void opening.then(
        () => openingInboxSessions.current.delete(key),
        () => openingInboxSessions.current.delete(key),
      );
      return opening;
    },
    [sidebarCwd],
  );

  const onRestartInboxAsk = useCallback(
    async (item: InboxItem): Promise<string> => {
      const id = await onAskInboxItem(item);
      const current = sessionsRef.current.find((session) => session.id === id)!;
      removingSessionIds.current.add(id);
      try {
        await stopSessionForRemoval(id);
        const stopped =
          sessionsRef.current.find((session) => session.id === id) ?? current;
        await Promise.all(
          sessionChildHarnesses(stopped).map((harness) =>
            forgetHarnessSession(harness, id),
          ),
        );
        const imagePaths = stopped.blocks.flatMap((block) =>
          block.role === "image" && block.image ? [block.image.path] : [],
        );
        await deleteSession(id, imagePaths);
        const fresh = {
          ...newSession(
            stopped.harness,
            stopped.cwd,
            stopped.model,
            stopped.runtimeMode,
            stopped.modelSettings,
          ),
          title: stopped.title,
          inboxAsk: stopped.inboxAsk,
        };
        const next = sessionsRef.current.map((session) =>
          session.id === id ? fresh : session,
        );
        sessionsRef.current = next;
        setSessions(next);
        setInboxAskPortal((portal) =>
          portal?.sessionId === id
            ? { ...portal, sessionId: fresh.id }
            : portal,
        );
        return fresh.id;
      } finally {
        removingSessionIds.current.delete(id);
      }
    },
    [onAskInboxItem, stopSessionForRemoval],
  );

  useEffect(() => {
    if (!inboxAskPortal || !inboxViewOpen) return;
    setComposerFocused(true);
  }, [inboxAskPortal, inboxViewOpen]);

  /** The last Mono opened, which the shortcut brings back. */
  const lastMonoIdRef = useRef<string | undefined>(undefined);

  /** A Mono's conversation is a view over the existing workspace tabs. */
  const onOpenMono = useCallback(
    async (monoId: string) => {
      setMonoActivity(null);
      workspaceNavigation.cancel();
      const request = ++monoViewRequest.current;
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      lastMonoIdRef.current = monoId;
      const session = await ensureMonoSession(monoId, {
        home: homeDir,
        load: ensureOpenSession,
        create: (path) => newDefaultSession(path),
        add: (created) => {
          sessionsRef.current = [...sessionsRef.current, created];
          setSessions(sessionsRef.current);
        },
      });
      if (!session || request !== monoViewRequest.current) return;
      // What the last Mono had open over its overview is its own; another
      // Mono opens on its list.
      if (monoViewIdRef.current !== session.id) {
        setMonoShownSession(null);
        setMonoShownSessionFocused(false);
        setMonoOverviewDocument(null);
      }
      monoViewIdRef.current = session.id;
      saveOpenMono(monoId);
      // App views close with the Mono's arrival, not before the await, so
      // the workspace tab never shows between them.
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setMonoViewId(session.id);
      if (insetLayoutRef.current) {
        setOpenMonoTabs((current) =>
          current.includes(monoId) ? current : [...current, monoId],
        );
      }
      setProjectTerminalFocused(false);
      setComposerFocused(true);
      setComposerFocusToken((token) => token + 1);
    },
    [ensureOpenSession, workspaceNavigation.cancel],
  );

  // Zen mode (fork, L-230): enter, leave, and what its panel can show.
  /** Running chats Zen can show, newest first. */
  const zenRunningIds = useMemo(
    () =>
      zenMode
        ? sessions
            .filter(
              (session) =>
                workingSessionIds.has(session.id) && isFocusEligible(session),
            )
            .map((session) => session.id)
            .reverse()
        : [],
    [sessions, workingSessionIds, zenMode],
  );
  // A panel left with no chat (it was closed or deleted) shows the next
  // running one; with none running it shows New chat.
  useEffect(() => {
    if (!zenMode || zenIds(zenGrid).length > 0) return;
    const next = zenRunningIds[0];
    if (next) setZenGrid(zenGridOf([next]));
  }, [zenGrid, zenMode, zenRunningIds]);
  /** Zen's rows, steady while the grid is (ZenView memoizes on them). */
  const zenRowsShown = useMemo(() => zenRows(zenGrid), [zenGrid]);
  /** Every chat Zen's dropdowns list, newest activity first. */
  const zenChatList = useMemo(() => {
    if (!zenMode) return [];
    return zenChats(
      zenChatSources({
        history,
        sessions,
        cards: sessionBoard.cards.map((card) => ({
          ...card,
          waiting: boardLane(card) === "needs_attention",
        })),
        working: workingSessionIds,
        listed: (open) => {
          const session = sessions.find((each) => each.id === open.id);
          return (
            !!session &&
            isFocusEligible(session) &&
            session.blocks.some((block) => block.role === "user")
          );
        },
        hiddenId: (id) =>
          isMonoSession(id) ||
          isActivityAskSession(id) ||
          isWhiteboardChatSession(id),
      }),
    );
  }, [history, sessionBoard.cards, sessions, workingSessionIds, zenMode]);

  // Chats side by side need room (L-230): the panel widens leftward to
  // ZEN_WIDE_MIN_WIDTH, and goes back to its width with one column again
  // unless it was resized meanwhile. One change at a time.
  const [zenWide, setZenWide] = useState(false);
  const zenWideRef = useRef(zenWide);
  zenWideRef.current = zenWide;
  const zenWidth = useRef<{ widen: ZenWiden | null; queue: Promise<void> }>({
    widen: null,
    queue: Promise.resolve(),
  });
  const syncZenWidth = useCallback((): Promise<void> => {
    const state = zenWidth.current;
    state.queue = state.queue.then(async () => {
      if (!zenModeRef.current || zenBusy.current) return;
      const smooth = !prefersReducedMotion();
      const label = zenWindowLabel();
      try {
        if (zenWideRef.current && !state.widen) {
          const widen = await zenWindowWiden(ZEN_WIDE_MIN_WIDTH, smooth);
          if (widen) {
            state.widen = widen;
            saveZenWiden(label, widen);
          }
        } else if (!zenWideRef.current && state.widen) {
          const widen = state.widen;
          state.widen = null;
          saveZenWiden(label, null);
          await zenWindowNarrow(widen, smooth);
        }
      } catch (error) {
        console.warn("Could not resize the Zen panel:", error);
      }
    });
    return state.queue;
  }, []);
  useEffect(() => {
    if (zenMode) void syncZenWidth();
  }, [syncZenWidth, zenMode, zenWide]);

  // Fade-through around Zen's window change (L-230): the layout fades out,
  // the window resizes unseen, then the new layout fades and scales in.
  const [zenFade, setZenFade] = useState<"out" | "in" | null>(null);
  const zenFadeTimer = useRef<number | null>(null);
  const zenFadeOut = useCallback(async (): Promise<boolean> => {
    if (prefersReducedMotion()) return false;
    if (zenFadeTimer.current != null) window.clearTimeout(zenFadeTimer.current);
    zenFadeTimer.current = null;
    setZenFade("out");
    await new Promise((resolve) => window.setTimeout(resolve, ZEN_FADE_OUT_MS));
    return true;
  }, []);
  const zenFadeIn = useCallback(() => {
    setZenFade("in");
    zenFadeTimer.current = window.setTimeout(() => {
      zenFadeTimer.current = null;
      setZenFade(null);
    }, ZEN_FADE_IN_MS);
  }, []);
  useEffect(
    () => () => {
      if (zenFadeTimer.current != null) window.clearTimeout(zenFadeTimer.current);
    },
    [],
  );

  const enterZen = useCallback(async () => {
    zenBusy.current = true;
    const faded = await zenFadeOut();
    const wasFocus = focusModeRef.current;
    const currentId = wasFocus
      ? focusPaneIdRef.current
      : activeSessionIdRef.current;
    const current = sessionsRef.current.find(
      (session) => session.id === currentId,
    );
    const running = sessionsRef.current
      .filter(
        (session) => isSessionWorking(session) && isFocusEligible(session),
      )
      .map((session) => session.id)
      .reverse();
    zenWasFocus.current = wasFocus;
    if (!wasFocus) focusEntryCwd.current = projectCwdRef.current;
    setZenGrid(
      zenEntryGrid(
        current && isFocusEligible(current) ? current.id : undefined,
        running,
      ),
    );
    setZenTool("chat");
    setZenMonoId(null);
    setZenMonoSessionId(null);
    setProjectTerminalFocused(false);
    setComposerFocused(true);
    setComposerFocusToken((token) => token + 1);
    setZenMode(true);
    setFocusMode(true);
    const label = zenWindowLabel();
    try {
      const restore = await zenWindowEnter(
        loadZenBounds(),
        !prefersReducedMotion(),
      );
      saveZenRestore(label, restore);
      if (zenPinnedRef.current)
        await zenWindowPin(true).catch(() => undefined);
    } catch (error) {
      // The window did not change, so the full layout comes back.
      console.warn("Could not enter Zen mode:", error);
      setZenMode(false);
      if (!wasFocus) {
        focusEntryCwd.current = null;
        setFocusMode(false);
      }
    } finally {
      zenBusy.current = false;
      if (faded) zenFadeIn();
    }
    // Chats side by side from the start widen the panel now it is ready.
    void syncZenWidth();
  }, [sessionsRef, syncZenWidth, zenFadeIn, zenFadeOut]);

  const leaveZen = useCallback(async (toWorkspace: boolean) => {
    if (zenBusy.current || !zenModeRef.current) return;
    zenBusy.current = true;
    const faded = await zenFadeOut();
    const label = zenWindowLabel();
    const restore = loadZenRestore(label);
    // A widening still under way finishes first; the panel's saved size is
    // its one-column width, so the next Zen opens narrow.
    await zenWidth.current.queue;
    const widen = zenWidth.current.widen;
    zenWidth.current.widen = null;
    try {
      // The window grows back first, so the full layout never draws narrow.
      if (restore)
        saveZenBounds(
          narrowedZenBounds(
            await zenWindowExit(restore, !prefersReducedMotion()),
            widen,
          ),
        );
    } catch (error) {
      console.warn("Could not restore the window after Zen mode:", error);
    }
    saveZenRestore(label, null);
    saveZenWiden(label, null);
    setZenWide(false);
    const shown = zenIds(focusGridRef.current);
    focusSeenIds.current.clear();
    setZenMode(false);
    setZenMonoId(null);
    setZenMonoSessionId(null);
    if (zenWasFocus.current && !toWorkspace) {
      // Back in Focus, Zen's chats are among its panes.
      setFocusModeGrid((grid) =>
        shown.reduce((next, id) => addToFocusGrid(next, id), grid),
      );
    } else {
      const entryCwd = focusEntryCwd.current;
      focusEntryCwd.current = null;
      if (entryCwd != null) setProjectCwd(entryCwd);
      setFocusMode(false);
    }
    setComposerFocusToken((token) => token + 1);
    zenBusy.current = false;
    if (faded) zenFadeIn();
  }, [zenFadeIn, zenFadeOut]);
  zenLeaveRef.current = (toWorkspace) => void leaveZen(toWorkspace);

  const onToggleZenMode = useCallback(() => {
    if (zenBusy.current) return;
    if (zenModeRef.current) void leaveZen(false);
    else void enterZen();
  }, [enterZen, leaveZen]);

  // A window closed while in Zen opens at its full size again. Once per page
  // load: React re-runs mount effects when the app reappears after a lazy
  // view suspends it (in development), which would undo a live Zen panel.
  useEffect(() => {
    if (zenStartupRestoreDone) return;
    zenStartupRestoreDone = true;
    const label = zenWindowLabel();
    const restore = loadZenRestore(label);
    const widen = loadZenWiden(label);
    saveZenWiden(label, null);
    if (!restore) return;
    saveZenRestore(label, null);
    void zenWindowExit(restore, false)
      .then((bounds) => saveZenBounds(narrowedZenBounds(bounds, widen)))
      .catch(() => undefined);
  }, []);

  const onToggleZenPin = useCallback(() => {
    const next = !zenPinnedRef.current;
    setZenPinned(next);
    saveZenPinned(next);
    void zenWindowPin(next).catch((error: unknown) =>
      console.warn("Could not change keep on top:", error),
    );
  }, []);

  /** Shows a chat in a Zen pane, or next to one, and focuses it. */
  const onZenShow = useCallback(
    async (at: ZenAt, sessionId: string) => {
      const session = await ensureOpenSession(sessionId).catch(() => null);
      if (!session || !zenModeRef.current) return;
      setZenGrid((grid) => zenPut(grid, at, session.id));
      setZenTool("chat");
      setFocusPaneChoice(session.id);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
      setComposerFocusToken((token) => token + 1);
    },
    [ensureOpenSession],
  );
  /** A new chat in a Zen pane or next to one, in `cwd` or that pane's project. */
  const onZenNewChat = useCallback(
    (at: ZenAt, cwd?: string) => {
      const ids = zenIds(focusGridRef.current);
      const paneId =
        (typeof at === "number" ? ids[at] : at.target) ?? ids[0];
      const paneCwd = sessionsRef.current.find(
        (session) => session.id === paneId,
      )?.cwd;
      const session = newWorkspaceSession(
        cwd ?? paneCwd ?? sidebarCwd,
        sessionDefaults?.runtimeMode,
      );
      setSessions((prev) => [...prev, session]);
      setZenGrid((grid) => zenPut(grid, at, session.id));
      setFocusPaneChoice(session.id);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
      setComposerFocusToken((token) => token + 1);
    },
    [sessionDefaults?.runtimeMode, sessionsRef, setSessions, sidebarCwd],
  );

  const zenMonoRequest = useRef(0);
  const onZenOpenMono = useCallback(
    async (monoId: string) => {
      const request = ++zenMonoRequest.current;
      setZenMonoId(monoId);
      setZenMonoSessionId(null);
      const session = await ensureMonoSession(monoId, {
        home: homeDir,
        load: ensureOpenSession,
        create: (path) => newDefaultSession(path),
        add: (created) => {
          sessionsRef.current = [...sessionsRef.current, created];
          setSessions(sessionsRef.current);
        },
      }).catch(() => null);
      if (session && request === zenMonoRequest.current)
        setZenMonoSessionId(session.id);
    },
    [ensureOpenSession],
  );

  // Fork (L-396): the Activity page's Ask chat. A scratch chat kept out of
  // the Chats list; see activityAsk.ts.
  const askRegistry = useSyncExternalStore(subscribeAsk, askRegistrySnapshot);
  const [askSessionId, setAskSessionId] = useState<string | null>(null);
  const [askStatus, setAskStatus] = useState<"idle" | "opening" | "error">(
    "idle",
  );
  const askRequest = useRef(0);
  const scratchHistoryRef = useRef<SessionSummary[]>([]);
  scratchHistoryRef.current = scratchHistory;
  /**
   * Opens an Ask chat: the given one, else the last one open, else a new one.
   * The id is registered before the session is added so the Chats list never
   * shows it. A newer call wins; an older one finishing late is ignored.
   */
  const onAskOpen = useCallback(
    async (id?: string, fresh = false): Promise<void> => {
      const request = ++askRequest.current;
      setAskStatus("opening");
      try {
        const wanted = fresh ? null : (id ?? lastOpenAskId());
        let session =
          wanted && isActivityAskSession(wanted)
            ? await ensureOpenSession(wanted).catch(() => null)
            : null;
        if (!session) {
          const draft = newDefaultSession("~", "auto");
          const cwd = await ensureScratchChat(draft.id);
          registerAskSession(draft.id);
          session = { ...draft, cwd };
          const created = session;
          sessionsRef.current = [...sessionsRef.current, created];
          setSessions(sessionsRef.current);
        }
        if (request !== askRequest.current) return;
        saveLastOpen(session.id);
        setAskSessionId(session.id);
        setAskStatus("idle");
        const known = new Map<string, { hasTurn: boolean }>();
        for (const entry of scratchHistoryRef.current)
          known.set(entry.id, { hasTurn: true });
        for (const live of sessionsRef.current)
          known.set(live.id, {
            hasTurn: live.blocks.some((block) => block.role === "user"),
          });
        pruneAskRegistry(known);
      } catch {
        if (request === askRequest.current) setAskStatus("error");
      }
    },
    [ensureOpenSession],
  );
  const askSession = askSessionId
    ? sessions.find((session) => session.id === askSessionId)
    : undefined;

  // Fork (L-403): each Whiteboard sheet's own chat, embedded in its Agent
  // panel. A scratch chat kept out of the Chats list; see whiteboardChats.ts.
  const whiteboardChats = useSyncExternalStore(
    subscribeWhiteboardChats,
    whiteboardChatsSnapshot,
  );
  const [whiteboardChatId, setWhiteboardChatId] = useState<string | null>(null);
  const [whiteboardChatStatus, setWhiteboardChatStatus] = useState<
    "idle" | "opening" | "error"
  >("idle");
  const whiteboardChatRequest = useRef(0);
  /**
   * Opens a sheet's chat, or starts one (`fresh` always starts one; the old
   * chat then shows in the Chats list). The link is saved before the session
   * is added so the Chats list never shows it. A newer call wins.
   */
  const onOpenSheetChat = useCallback(
    async (sheetId: string, fresh = false): Promise<void> => {
      const request = ++whiteboardChatRequest.current;
      setWhiteboardChatStatus("opening");
      try {
        const wanted = fresh ? null : whiteboardChatFor(sheetId);
        let session = wanted
          ? await ensureOpenSession(wanted).catch(() => null)
          : null;
        if (!session) {
          const draft = newDefaultSession("~", "auto");
          const cwd = await ensureScratchChat(draft.id);
          setWhiteboardChat(sheetId, draft.id);
          session = { ...draft, cwd };
          const created = session;
          sessionsRef.current = [...sessionsRef.current, created];
          setSessions(sessionsRef.current);
        }
        if (request !== whiteboardChatRequest.current) return;
        setWhiteboardChatId(session.id);
        setWhiteboardChatStatus("idle");
      } catch {
        if (request === whiteboardChatRequest.current)
          setWhiteboardChatStatus("error");
      }
    },
    [ensureOpenSession],
  );
  const whiteboardChatSession = whiteboardChatId
    ? sessions.find((session) => session.id === whiteboardChatId)
    : undefined;
  // Keep the embedded chats mounted though no tab holds them (L-404).
  embeddedChatIds.current = new Set(
    [askSessionId, whiteboardChatId].filter(
      (id): id is string => id !== null,
    ),
  );

  // A Mono open when the app last closed opens again; a moved window keeps
  // what it carried.
  const reopenedMono = useRef(false);
  useEffect(() => {
    if (reopenedMono.current) return;
    reopenedMono.current = true;
    if (windowTransfer || !monosEnabled) return;
    const monoId = loadOpenMono();
    if (monoId && findMono(monoId)) void onOpenMono(monoId);
    else if (monoId) saveOpenMono(undefined);
  }, [monosEnabled, onOpenMono, windowTransfer]);

  /** The shortcut opens the last Mono, or the first on the rail. */
  const onToggleMono = useCallback(() => {
    if (monoViewIdRef.current) {
      closeMonoView();
      setComposerFocused(true);
      return;
    }
    if (!monosEnabled) return;
    const last = lastMonoIdRef.current;
    const monoId =
      (last && findMono(last) ? last : undefined) ?? listMonos()[0]?.id;
    if (monoId) void onOpenMono(monoId);
  }, [closeMonoView, monosEnabled, onOpenMono]);

  /** A new Mono opens straight away, ready to be told what it works on. */
  const onCreateMono = useCallback((projects?: readonly string[]) => {
    const monoId = createMono(projects).id;
    setMonoSettingsFor(monoId);
    void onOpenMono(monoId);
  }, [onOpenMono]);

  const onResetMono = useCallback(
    async (sessionId: string): Promise<void> => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current || !isMonoSession(sessionId))
        throw new Error("This Mono's conversation is no longer available.");
      if (removingSessionIds.current.has(sessionId))
        throw new Error("This conversation is already being reset.");

      removingSessionIds.current.add(sessionId);
      pendingPersist.current.delete(sessionId);
      invalidateLoadedSession(sessionId);
      try {
        await resetMonoSession(current, {
          stop: async (id) => {
            const latest = (await stopSessionForRemoval(id)) ?? current;
            const stopped = {
              ...stopStreaming(latest),
              queueStatus: "paused" as const,
            };
            sessionsRef.current = sessionsRef.current.map((session) =>
              session.id === id ? stopped : session,
            );
            setSessions(sessionsRef.current);
            return stopped;
          },
          remove: async (stopped) => {
            await Promise.all(
              sessionChildHarnesses(stopped).map((harness) =>
                forgetHarnessSession(harness, sessionId),
              ),
            );
            await flushSessionCheckpoint(sessionId);
            const imagePaths = stopped.blocks.flatMap((block) =>
              block.role === "image" && block.image ? [block.image.path] : [],
            );
            await orchestrator.deleteSession(sessionId, () =>
              deleteSession(sessionId, imagePaths),
            );
          },
          replace: (fresh) => {
            pendingPersist.current.delete(sessionId);
            lastPersisted.current.delete(sessionId);
            lastPersistedUserBlock.current.delete(sessionId);
            lastBoundProvider.current.delete(sessionId);
            invalidateLoadedSession(sessionId);
            sessionsRef.current = sessionsRef.current.map((session) =>
              session.id === sessionId ? fresh : session,
            );
            setSessions(sessionsRef.current);
            setHistory((history) =>
              history.filter((entry) => entry.id !== sessionId),
            );
            setStoredLinkedSessions((history) =>
              history.filter((entry) => entry.id !== sessionId),
            );
            if (monoViewIdRef.current === sessionId) {
              monoViewRequest.current += 1;
              monoViewIdRef.current = fresh.id;
              setMonoViewId(fresh.id);
              setComposerFocused(true);
              setComposerFocusToken((token) => token + 1);
            }
          },
        });
      } finally {
        removingSessionIds.current.delete(sessionId);
      }
    },
    [invalidateLoadedSession, stopSessionForRemoval],
  );

  const onSelectHistorySession = useCallback(
    async (
      sessionId: string,
      intent?: { altKey?: boolean; newTab?: boolean },
    ) => {
      workspaceNavigation.cancel();
      let session = await ensureOpenSession(sessionId);
      if (!session || session.inboxAsk) return;
      const mono = monoForSession(session.id);
      if (mono) {
        await onOpenMono(mono.id);
        return;
      }
      const parentId =
        session.orchestrationLeadId ??
        orchestrator.forSession(sessionId)?.leadId;
      if (parentId && parentId !== sessionId) {
        setInspectedWorkerId(sessionId);
        session = await ensureOpenSession(parentId);
        if (!session) return;
      }
      setSearchViewOpen(false);
      setSettingsOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      if (looksLikeProject(session.cwd))
        setProjectCwd(normalizeProjectPath(session.cwd));
      const linkedUpdate = linkedSessionUpdatesRef.current.get(session.id);
      if (focusOpenSession(session.id)) {
        if (linkedUpdate) revealLinkedSessionUpdate(session.id, linkedUpdate);
        return;
      }
      const opening = resolveOpeningBehavior(
        loadSessionOpeningBehavior(),
        intent,
      );
      const currentTab = tabsRef.current.find(
        (tab) => tab.id === activeTabIdRef.current,
      );
      const currentSession = sessionsRef.current.find(
        (entry) => entry.id === currentTab?.focusedId,
      );
      const protectedInput =
        currentSession && protectSessionOpening(currentSession);
      if (
        opening.reuseCurrent &&
        currentTab &&
        currentSession &&
        !protectedInput
      ) {
        const next = switchSessionInTab(
          tabsRef.current,
          currentTab.id,
          currentSession.id,
          session.id,
        );
        if (next) {
          setTabs(next);
          setProjectCwd(session.cwd);
          setComposerFocused(true);
          if (linkedUpdate) revealLinkedSessionUpdate(session.id, linkedUpdate);
          return;
        }
      }
      if (replaceBlankPaneWithSession(session)) {
        if (linkedUpdate) revealLinkedSessionUpdate(session.id, linkedUpdate);
        return;
      }
      const tab = newTab(session.id);
      appendTab(tab, session.cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
      if (linkedUpdate) revealLinkedSessionUpdate(session.id, linkedUpdate);
    },
    [
      appendTab,
      ensureOpenSession,
      onOpenMono,
      focusOpenSession,
      replaceBlankPaneWithSession,
      revealLinkedSessionUpdate,
    ],
  );

  const onOpenMonoLaunchedSession = useCallback(
    async (sessionId: string) => {
      const session = await ensureOpenSession(sessionId);
      if (!session) throw new Error("This session is no longer available.");
      closeMonoView();
      setSidebarTab("sessions", session.cwd);
      await onSelectHistorySession(sessionId);
    },
    [ensureOpenSession, closeMonoView, setSidebarTab, onSelectHistorySession],
  );

  // A launched session opens over the overview, where it can be followed,
  // answered or stopped without leaving the chat. Back lands on every session
  // the Mono started; opening the one already shown hides it again.
  const showMonoLaunchedSession = useCallback(
    async (monoSessionId: string, launchedId: string) => {
      if (shownMonoSessionIdRef.current === launchedId) {
        setMonoShownSession(null);
        return;
      }
      // Load it first, then switch in one step: the overview goes straight
      // from what it shows to this session, never through the list.
      const session = await ensureOpenSession(launchedId).catch(() => null);
      if (monoViewIdRef.current !== monoSessionId) return;
      setMonoOverviewTab("sessions");
      setMonoOverviewDocument(null);
      setMonoOverviewOpen(true);
      // One that is gone leaves the sessions list open, which says so.
      if (!session) {
        setMonoShownSession(null);
        return;
      }
      setMonoShownSession(launchedId);
      setMonoShownSessionFocused(true);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
    },
    [ensureOpenSession],
  );
  const onOpenMonoSession = useCallback(
    (
      monoSessionId: string,
      _turnId: string,
      _blocks: Block[],
      launchedId: string,
    ) => showMonoLaunchedSession(monoSessionId, launchedId),
    [showMonoLaunchedSession],
  );

  const openReminderSession = useCallback(
    async (sessionId: string) => {
      const session = await ensureOpenSession(sessionId);
      if (!session)
        throw new Error("This conversation is no longer available.");
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setSettingsOpen(false);
      setFilePickerOpen(false);
      setSidebarTab("sessions", session.cwd);
      setProjectCwd(session.cwd);
      setRecents(rememberProject(session.cwd));
      await onSelectHistorySession(sessionId);
    },
    [ensureOpenSession, onSelectHistorySession],
  );

  const ensureReminderSessionsSaved = useCallback(
    async (ids: readonly string[]) => {
      for (const id of ids) {
        const session = sessionsRef.current.find(
          (session) => session.id === id,
        );
        if (session && !(await upsertSession(session))) {
          throw new Error(
            "Send a message in this conversation before setting a reminder.",
          );
        }
      }
    },
    [],
  );

  const sessionReminders = useSessionReminders(
    openReminderSession,
    ensureReminderSessionsSaved,
    sessions
      .filter((session) => !session.inboxAsk)
      .map((session) => session.id),
  );

  const dismissNoticesForContinuedSession = useCallback(
    (sessionId: string) => {
      void sessionReminders.dismissDue(sessionId);
      const updatedAt = sessionsRef.current.find(
        (session) => session.id === sessionId,
      )?.linkedWorkItemUpdateCard?.updatedAt;
      if (updatedAt == null) return;
      markLinkedSessionUpdateSeen(sessionId, updatedAt);
      setLinkedWorkItemUpdateCard(sessionId, (card) =>
        card?.updatedAt === updatedAt ? undefined : card,
      );
    },
    [sessionReminders.dismissDue, setLinkedWorkItemUpdateCard],
  );

  const onPlaceSessionOnPane = useCallback(
    async (sessionId: string, targetId: string, edge: PaneEdge) => {
      if (sessionId === targetId) return;
      const targetTab = tabsRef.current.find((tab) =>
        leafIds(tab.layout).includes(targetId),
      );
      if (!targetTab) return;

      const alreadyHere = leafIds(targetTab.layout).includes(sessionId);
      if (!alreadyHere) {
        const session = await ensureOpenSession(sessionId);
        if (!session) return;
      }

      const tab = tabsRef.current.find((entry) => entry.id === targetTab.id);
      if (!tab || !leafIds(tab.layout).includes(targetId)) return;

      const replaceTarget =
        !leafIds(tab.layout).includes(sessionId) &&
        isBlankSession(
          sessionsRef.current.find((entry) => entry.id === targetId),
        );

      if (replaceTarget) {
        lastPersisted.current.delete(targetId);
        queueSchedulerRef.current?.removeSession(targetId);
        const blank = sessionsRef.current.find(
          (entry) => entry.id === targetId,
        );
        if (blank) void forgetHarnessSession(blank.harness, targetId);
      }

      const result = applyPlaceSessionOnPane({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        sessionId,
        targetId,
        edge,
        replaceTarget,
        scope: tabCloseScope,
        createReplacement: (seed) =>
          newDefaultSession(
            seed?.cwd ?? projectCwdRef.current,
            seed?.runtimeMode,
          ),
      });
      if (!result) return;

      sessionsRef.current = result.sessions;
      tabsRef.current = result.tabs;
      setSessions(result.sessions);
      setTabs(result.tabs);
      setActiveTabId(result.activeTabId);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
    },
    [ensureOpenSession, tabCloseScope],
  );

  const onPlaceTabOnPane = useCallback(
    (sourceTabId: string, targetId: string, edge: PaneEdge) => {
      const targetTab = tabsRef.current.find((tab) =>
        leafIds(tab.layout).includes(targetId),
      );
      if (!targetTab || targetTab.id === sourceTabId) return;

      const blankTarget = sessionsRef.current.find(
        (session) => session.id === targetId && isBlankSession(session),
      );
      const result = applyPlaceTabOnPane({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        sourceTabId,
        targetId,
        edge,
        replaceTarget: blankTarget != null,
      });
      if (!result) return;

      if (blankTarget) {
        lastPersisted.current.delete(blankTarget.id);
        void forgetHarnessSession(blankTarget.harness, blankTarget.id);
      }
      sessionsRef.current = result.sessions;
      tabsRef.current = result.tabs;
      setSessions(result.sessions);
      setTabs(result.tabs);
      setActiveTabId(result.activeTabId);
      setProjectTerminalFocused(false);
      setComposerFocused(
        result.sessions.some((session) => session.id === result.focusedId),
      );
    },
    [],
  );

  const onRenameHistorySession = useCallback(
    async (sessionId: string, displayTitle: string) => {
      const trimmed = displayTitle.trim();
      if (!trimmed) return;
      invalidateLoadedSession(sessionId);

      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (open) {
        const title = formatSessionTitle(open.harness, trimmed);
        const updated = { ...open, title };
        setSessions((prev) =>
          prev.map((session) => (session.id === sessionId ? updated : session)),
        );
        if (updated.sidechat) {
          setSidechatHistory((current) =>
            mergeHistorySummary(current, summaryFromSession(updated)),
          );
        }
        loadedSessionCache.current.delete(sessionId);
        persistSession(updated);
      } else {
        const restored = await getSession(sessionId).catch(() => null);
        if (!restored) {
          void refreshHistory(sidebarCwd);
          return;
        }
        const updated = {
          ...restored,
          title: formatSessionTitle(restored.harness, trimmed),
        };
        await upsertSession(updated).catch(() => undefined);
        lastPersisted.current.set(sessionId, persistFingerprint(updated));
        const queueKey = queuePersistFingerprint(updated);
        queueSchedulerRef.current?.initSession(sessionId, queueKey);
      }
      void refreshHistory(sidebarCwd);
      void refreshSidechatHistory();
      // Fork (L-471): a closed chat's new name, for the sidebar's Chats.
      if (!open) void refreshScratchHistory();
    },
    [
      invalidateLoadedSession,
      persistSession,
      refreshHistory,
      refreshScratchHistory,
      refreshSidechatHistory,
      sidebarCwd,
    ],
  );

  const checkOpenWorktreeFiles = useCallback((path: string) => {
    assertWorktreeFilesClosed(path, [
      ...filesInWorkspaceTabs(tabsRef.current),
      ...projectTerminalsRef.current.flatMap((dock) => dock.pane.files),
    ]);
  }, []);

  const onCheckWorktreeRemoval = useCallback(
    async (cwd: string, path: string, force: boolean) => {
      checkOpenWorktreeFiles(path);
      await checkWorktreeRemoval(cwd, path, force);
      // Re-read UI state after the native check, before deleting sessions.
      checkOpenWorktreeFiles(path);
    },
    [checkOpenWorktreeFiles],
  );

  const onRemoveWorktree = useCallback(
    async (cwd: string, path: string, force: boolean, keepSessions = false) => {
      if (removingWorktreePaths.current.has(path)) {
        throw new Error("This worktree is already being deleted.");
      }
      removingWorktreePaths.current.add(path);
      const lockedIds = new Set<string>();
      const forgottenIds = new Set<string>();
      try {
        if (
          [...switchingWorktrees.current.values()].some((target) =>
            isEqualOrInside(target, path),
          )
        ) {
          throw new Error(
            "A session is selecting this worktree. Try deleting it again once selection finishes.",
          );
        }
        await onCheckWorktreeRemoval(cwd, path, force);
        const listed = await listWorktrees(cwd);
        const tree = listed.worktrees.find(
          (entry) => pathKey(entry.path) === pathKey(path),
        );
        if (!tree) throw new Error("This worktree is no longer available.");
        const ids = worktreeSessionIds(tree, sessionsRef.current);
        if (!keepSessions && ids.length) {
          throw new Error(
            "Move or delete the sessions using this worktree first.",
          );
        }
        if (
          ids.some(
            (id) =>
              removingSessionIds.current.has(id) ||
              switchingWorktrees.current.has(id),
          )
        ) {
          throw new Error(
            "Wait for these sessions to finish changing before deleting the worktree.",
          );
        }
        for (const id of ids) {
          removingSessionIds.current.add(id);
          lockedIds.add(id);
          pendingPersist.current.delete(id);
          invalidateLoadedSession(id);
        }
        for (const id of ids) {
          await stopSessionForRemoval(id);
          const session = sessionsRef.current.find((entry) => entry.id === id);
          if (!session) continue;
          await flushSessionCheckpoint(id);
          forgottenIds.add(id);
          for (const harness of sessionChildHarnesses(session)) {
            await forgetHarnessSession(harness, id);
          }
          const latest = sessionsRef.current.find((entry) => entry.id === id);
          if (!latest) continue;
          const stopped = {
            ...stopStreaming(latest),
            busy: false,
            queueStatus: "paused" as const,
            pendingQuestion: undefined,
            pendingForm: undefined,
          };
          sessionsRef.current = sessionsRef.current.map((entry) =>
            entry.id === id ? stopped : entry,
          );
          setSessions(sessionsRef.current);
          if (shouldPersistSession(stopped)) await upsertSession(stopped);
        }
        await flushSessionWrites();
        checkOpenWorktreeFiles(path);
        const removed = await removeWorktree(cwd, path, force, keepSessions);
        const affected = new Set([...ids, ...removed.sessionIds]);
        if (isEqualOrInside(projectCwdRef.current, path)) {
          setProjectCwd(removed.projectCwd);
          setRecents(rememberProject(removed.projectCwd));
        }
        for (const id of affected) {
          invalidateLoadedSession(id);
          pendingPersist.current.delete(id);
          lastPersisted.current.delete(id);
        }
        sessionsRef.current = sessionsRef.current.map((session) =>
          affected.has(session.id)
            ? detachSessionWorktree(session, removed.projectCwd, path)
            : session,
        );
        setSessions(sessionsRef.current);
        const patchSummary = (entry: SessionSummary) =>
          affected.has(entry.id)
            ? detachSessionWorktree(entry, removed.projectCwd, path)
            : entry;
        setHistory((current) => current.map(patchSummary));
        setStoredLinkedSessions((current) => current.map(patchSummary));
        for (const id of affected) notifyReviewChanged(id);
      } catch (error) {
        // Removal may fail after idle agent processes were stopped. Rebind
        // their saved threads so the unchanged working copy can still resume.
        const kept = sessionsRef.current.filter(
          (session) => forgottenIds.has(session.id) && !session.worktreeRemoved,
        );
        bindResumedSessions(kept);
        for (const session of kept) {
          const pending = session.pendingSwitch;
          if (pending?.fromProviderSessionId) {
            bindHarnessSession(
              pending.from,
              session.id,
              pending.fromProviderSessionId,
              sessionWorkCwd(session),
              pending.fromProviderAccountId,
              session.blocks,
            );
          }
        }
        throw error;
      } finally {
        removingWorktreePaths.current.delete(path);
        for (const id of lockedIds) removingSessionIds.current.delete(id);
      }
    },
    [
      checkOpenWorktreeFiles,
      invalidateLoadedSession,
      onCheckWorktreeRemoval,
      stopSessionForRemoval,
    ],
  );

  const onRemoveHistorySession = useCallback(
    async (
      sessionId: string,
      mode: "archive" | "delete",
      skipDeleteConfirm = false,
      origin: "ui" | "cli" = "ui",
    ): Promise<boolean> => {
      if (
        removingSessionIds.current.has(sessionId) ||
        switchingWorktrees.current.has(sessionId) ||
        deleteConfirmationPending.current
      )
        return false;
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const summary =
        history.find((entry) => entry.id === sessionId) ??
        sidechatHistory.find((entry) => entry.id === sessionId) ??
        scratchHistoryRef.current.find((entry) => entry.id === sessionId);
      const seed = open ?? summary;
      const label = seed
        ? sessionDisplayTitle(seed.title, seed.harness)
        : "this session";
      removingSessionIds.current.add(sessionId);
      sidechatContextPreflights.current.cancel(sessionId);
      // Fork (L-469): Rust deletes a no-project chat's folder with the chat;
      // ask first when it holds files.
      if (mode === "delete" && !skipDeleteConfirm && seed && isScratchCwd(seed.cwd)) {
        const fileCount = await scratchChatFileCount(seed.cwd).catch(() => null);
        if (fileCount) {
          deleteConfirmationPending.current = true;
          const confirmed = await new Promise<boolean>((resolve) => {
            setChatFilesDialog({ title: label, fileCount, folder: seed.cwd, resolve });
          });
          deleteConfirmationPending.current = false;
          if (!confirmed) {
            removingSessionIds.current.delete(sessionId);
            return false;
          }
        }
      }
      let deleteWorktreePath: string | undefined;
      if (mode === "delete" && !skipDeleteConfirm) {
        deleteConfirmationPending.current = true;
        let unusedWorktree: string | undefined;
        if (seed?.worktreeCwd) {
          try {
            const { worktrees } = await listWorktrees(seed.cwd);
            const tree = worktrees.find(
              (entry) => pathKey(entry.path) === pathKey(seed.worktreeCwd!),
            );
            if (
              tree &&
              !tree.isMain &&
              !tree.locked &&
              tree.branch &&
              worktreeSessionIds(tree, sessionsRef.current).every(
                (id) => id === sessionId,
              )
            )
              unusedWorktree = tree.path;
          } catch {
            // A failed lookup must never offer filesystem cleanup.
          }
        }
        if (!unusedWorktree) {
          deleteConfirmationPending.current = false;
        } else {
          const choice = await new Promise<SessionDeleteChoice>((resolve) => {
            setSessionDeleteDialog({ title: label, unusedWorktree, resolve });
          });
          deleteConfirmationPending.current = false;
          if (!choice.confirmed) {
            removingSessionIds.current.delete(sessionId);
            return false;
          }
          if (choice.deleteWorktree) deleteWorktreePath = unusedWorktree;
        }
      }
      invalidateLoadedSession(sessionId);
      pendingPersist.current.delete(sessionId);
      try {
        const remover = createSessionRemover({
          mode,
          preserveOpenFiles: origin === "cli",
          scope: tabCloseScope,
          replacement: {
            harness: seed?.harness ?? "cursor",
            cwd: seed?.cwd ?? sidebarCwd,
            model: seed?.model,
            runtimeMode: seed?.runtimeMode,
            modelSettings: open?.modelSettings,
          },
          workspace: {
            snapshot: () => ({
              tabs: tabsRef.current,
              sessions: sessionsRef.current,
              activeTabId: activeTabIdRef.current,
              dirtyFiles: dirtyFilesRef.current,
            }),
            apply: (change) => {
              if (change.type === "stopped") {
                const next = sessionsRef.current.map((session) =>
                  session.id === sessionId ? change.session : session,
                );
                sessionsRef.current = next;
                setSessions(next);
                return;
              }

              if (change.type === "orchestrationReleased") {
                const released = sessionsRef.current.map((session) =>
                  releaseOrchestrationWorker(session, change.leadId),
                );
                sessionsRef.current = released;
                setSessions(released);
                for (const [id, cached] of loadedSessionCache.current) {
                  if (
                    releaseOrchestrationWorker(cached, change.leadId) !== cached
                  )
                    invalidateLoadedSession(id);
                }
                // Pending reads may still carry the deleted lead's ownership.
                for (const id of sessionLoads.current.keys()) {
                  invalidateLoadedSession(id);
                }
                for (const [id, pending] of pendingPersist.current) {
                  pendingPersist.current.set(
                    id,
                    releaseOrchestrationWorker(pending, change.leadId),
                  );
                }
                const releaseSummary = (entry: SessionSummary) =>
                  entry.orchestrationLeadId === change.leadId
                    ? { ...entry, orchestrationLeadId: undefined }
                    : entry;
                setHistory((current) => current.map(releaseSummary));
                setStoredLinkedSessions((current) =>
                  current.map(releaseSummary),
                );
                return;
              }

              const { removal } = change;
              sidechatContextPreflights.current.cancel(sessionId);
              lastPersisted.current.delete(sessionId);
              pendingPersist.current.delete(sessionId);
              queueSchedulerRef.current?.removeSession(sessionId);
              const closingFiles = filesInWorkspaceTabs(removal.closedTabs);
              setDirtyFiles((current) => {
                const next = new Set(current);
                for (const file of closingFiles) next.delete(file.id);
                return next;
              });
              for (const id of disappearedTerminalIds(
                tabsRef.current,
                removal.tabs,
              )) {
                forgetTerminal(id);
                void killPty(id);
              }
              sessionsRef.current = removal.sessions;
              tabsRef.current = removal.tabs;
              setSessions(removal.sessions);
              setTabs(removal.tabs);
              if (removal.activeTabId !== activeTabIdRef.current) {
                activateTab(removal.activeTabId);
              }
              const activeTab = removal.tabs.find(
                (tab) => tab.id === removal.activeTabId,
              );
              setComposerFocused(
                removal.sessions.some(
                  (session) => session.id === activeTab?.focusedId,
                ),
              );
              if (change.mode === "archive") {
                if (change.session && shouldPersistSession(change.session)) {
                  rememberLoadedSession(
                    loadedSessionCache.current,
                    change.session,
                  );
                }
                const archived =
                  change.savedSummary ??
                  summary ??
                  (change.session && summaryFromSession(change.session));
                if (archived) {
                  setHistory((current) =>
                    mergeHistorySummary(current, {
                      ...archived,
                      archived: true,
                    }),
                  );
                }
                setSidechatHistory((current) =>
                  current.filter((entry) => entry.id !== sessionId),
                );
                // Fork (L-471): the sidebar's Chats section reads this list.
                setScratchHistory((current) =>
                  current.map((entry) =>
                    entry.id === sessionId ? { ...entry, archived: true } : entry,
                  ),
                );
              } else {
                setHistory((current) =>
                  current.filter((entry) => entry.id !== sessionId),
                );
                void refreshHistory(sidebarCwd);
                setSidechatHistory((current) =>
                  current.filter((entry) => entry.id !== sessionId),
                );
                setScratchHistory((current) =>
                  current.filter((entry) => entry.id !== sessionId),
                );
              }
            },
          },
          confirm: async (closedTabs, removalMode) => {
            if (origin === "cli") return true;
            const files = filesInWorkspaceTabs(closedTabs);
            const unsaved = files.some(
              (file) =>
                isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
            );
            if (
              unsaved &&
              !(await confirmDiscardUnsaved(
                `${removalMode === "archive" ? "Archive" : "Delete"} this conversation with unsaved files?`,
              ))
            )
              return false;
            const terminals = files.filter((file) => file.terminal);
            return (
              terminals.length === 0 || (await confirmCloseTerminals(terminals))
            );
          },
          stop: async () => {
            const run =
              mode === "delete"
                ? orchestrator.forSession(sessionId)
                : undefined;
            if (run && (run.status === "active" || run.status === "paused"))
              await orchestrator.stopRun(run.leadId);
            await stopSessionForRemoval(sessionId);
            if (mode === "delete") {
              const latest = sessionsRef.current.find(
                (s) => s.id === sessionId,
              );
              const harnesses: HarnessId[] = latest
                ? sessionChildHarnesses(latest)
                : [seed?.harness ?? "cursor"];
              // Release native processes before deleting the record, so a
              // following worktree removal cannot race fire-and-forget cleanup.
              await Promise.all(
                harnesses.map((harness) =>
                  forgetHarnessSession(harness, sessionId),
                ),
              );
            }
          },
        });
        const removed = await remover.remove(sessionId);
        if (removed) void refreshSidechatHistory();
        if (removed && mode === "delete") {
          // Provider files and the sticky archive flag stay; only the native
          // link and the Remote Control preference belong to this chat.
          removeClaudeRemoteControlPreference(sessionId);
          remoteControlSeeded.current.delete(sessionId);
          remoteControlInitialized.current.delete(sessionId);
          setRemoteControlDesired(loadRemoteControlSessions());
          nativeHistoryStore.forget(sessionId);
          // A deleted chat leaves Session Manager too.
          void forgetBoardSession(sessionId).catch(() => undefined);
          try {
            await detachProviderConversation(sessionId);
          } catch (error) {
            void message(
              `The conversation was deleted, but its link to the provider conversation could not be cleared.\n\n${String(error)}`,
              { title: "MonoCode", kind: "warning" },
            );
          }
        }
        if (removed && deleteWorktreePath && seed) {
          try {
            await onRemoveWorktree(seed.cwd, deleteWorktreePath, false);
          } catch (error) {
            void message(
              `The session was deleted. Its worktree was kept.\n\n${String(error)}\n\nYou can manage it in Settings → Worktrees.`,
              { title: "MonoCode", kind: "warning" },
            );
          }
        }
        return removed;
      } catch (error) {
        if (origin === "cli") throw error;
        const detail = error instanceof Error ? error.message : String(error);
        void message(`Could not ${mode} this conversation.\n\n${detail}`, {
          title: "MonoCode",
          kind: "error",
        });
        return false;
      } finally {
        removingSessionIds.current.delete(sessionId);
      }
    },
    [
      activateTab,
      history,
      invalidateLoadedSession,
      refreshHistory,
      refreshSidechatHistory,
      sidebarCwd,
      sidechatHistory,
      stopSessionForRemoval,
      tabCloseScope,
      onRemoveWorktree,
    ],
  );

  const onArchiveHistorySession = useCallback(
    async (sessionId: string, archived: boolean) => {
      if (archived) return onRemoveHistorySession(sessionId, "archive");
      if (removingSessionIds.current.has(sessionId)) return false;
      try {
        await setSessionArchived(sessionId, false);
        setHistory((current) =>
          current.map((entry) =>
            entry.id === sessionId ? { ...entry, archived: false } : entry,
          ),
        );
        void refreshSidechatHistory();
        return true;
      } catch (error) {
        void message(
          `Could not unarchive this conversation.\n\n${String(error)}`,
          {
            title: "MonoCode",
            kind: "error",
          },
        );
        return false;
      }
    },
    [onRemoveHistorySession, refreshSidechatHistory],
  );

  const onArchiveFocusedSession = useCallback(
    (event: KeyboardEvent) => {
      archiveFocusedSession(
        event,
        {
          activeTabId: activeTabIdRef.current,
          tabs: tabsRef.current,
          sessions: sessionsRef.current,
          projectTerminalFocused: projectTerminalFocusedRef.current,
          surfaceOpen: Boolean(
            monoViewIdRef.current ||
            searchViewOpenRef.current ||
            inboxViewOpenRef.current ||
            (recordsViewOpenRef.current && !boardPaneVisibleRef.current) ||
            automationsViewOpenRef.current ||
            whiteboardViewOpenRef.current ||
            clickupViewOpenRef.current ||
            shareViewOpenRef.current ||
            browserViewOpenRef.current ||
            settingsOpenRef.current ||
            filePickerOpenRef.current ||
            whatsNewVersionRef.current,
          ),
        },
        (sessionId) => {
          void onArchiveHistorySession(sessionId, true);
        },
      );
    },
    [onArchiveHistorySession],
  );

  const onPinHistorySession = useCallback(
    async (sessionId: string, pinned: boolean) => {
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (open && shouldPersistSession(open)) {
        const queueKeyWritten = queuePersistFingerprint(open);
        await upsertSession(open)
          .then((summary) => {
            if (summary) {
              lastPersisted.current.set(open.id, persistFingerprint(open));
              queueSchedulerRef.current?.setPersistedKey(
                open.id,
                queueKeyWritten,
              );
            }
          })
          .catch(() => undefined);
      }
      await setSessionPinned(sessionId, pinned).catch(() => undefined);
      setHistory((current) => {
        const existing = current.find((entry) => entry.id === sessionId);
        if (existing) {
          return mergeProjectHistorySummary(current, { ...existing, pinned });
        }
        if (!open) return current;
        return mergeProjectHistorySummary(current, {
          ...summaryFromSession(open),
          pinned,
        });
      });
      setSidechatHistory((current) => {
        const existing = current.find((entry) => entry.id === sessionId);
        if (existing) {
          return mergeHistorySummary(current, { ...existing, pinned });
        }
        if (!open?.sidechat) return current;
        return mergeHistorySummary(current, {
          ...summaryFromSession(open),
          pinned,
        });
      });
      // Fork (L-471): the sidebar's Chats section.
      setScratchHistory((current) =>
        current.map((entry) =>
          entry.id === sessionId ? { ...entry, pinned } : entry,
        ),
      );
    },
    [],
  );

  const onSetHistorySessionLinkedWorkItem = useCallback(
    (sessionId: string, linkedWorkItem: LinkedWorkItem | undefined) => {
      const previousLinkedWorkItem =
        sessionsRef.current.find((session) => session.id === sessionId)
          ?.linkedWorkItem ??
        history.find((session) => session.id === sessionId)?.linkedWorkItem;
      invalidateLoadedSession(sessionId);
      loadedSessionCache.current.delete(sessionId);

      const nextSessions = sessionsRef.current.map((session) =>
        session.id === sessionId ? { ...session, linkedWorkItem } : session,
      );
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      setHistory((current) =>
        current.map((session) =>
          session.id === sessionId ? { ...session, linkedWorkItem } : session,
        ),
      );
      setStoredLinkedSessions((current) =>
        linkedWorkItem
          ? current.map((session) =>
              session.id === sessionId
                ? { ...session, linkedWorkItem }
                : session,
            )
          : current.filter((session) => session.id !== sessionId),
      );
      setLinkedWorkItemPanels((current) => {
        if (!current.has(sessionId)) return current;
        const next = new Map(current);
        next.delete(sessionId);
        return next;
      });

      void setSessionLinkedWorkItem(sessionId, linkedWorkItem).catch(
        (error) => {
          const rolledBackSessions = sessionsRef.current.map((session) =>
            session.id === sessionId &&
            session.linkedWorkItem === linkedWorkItem
              ? { ...session, linkedWorkItem: previousLinkedWorkItem }
              : session,
          );
          sessionsRef.current = rolledBackSessions;
          setSessions(rolledBackSessions);
          setHistory((current) =>
            current.map((session) =>
              session.id === sessionId &&
              session.linkedWorkItem === linkedWorkItem
                ? { ...session, linkedWorkItem: previousLinkedWorkItem }
                : session,
            ),
          );
          setStoredLinkedSessions((current) =>
            previousLinkedWorkItem
              ? current.map((session) =>
                  session.id === sessionId
                    ? {
                        ...session,
                        linkedWorkItem: previousLinkedWorkItem,
                      }
                    : session,
                )
              : current.filter((session) => session.id !== sessionId),
          );
          void refreshHistory(sidebarCwd);
          void message(
            `Could not update this conversation's GitHub link.\n\n${String(error)}`,
            { title: "MonoCode", kind: "error" },
          );
        },
      );
    },
    [history, invalidateLoadedSession, refreshHistory, sidebarCwd],
  );

  const onArchiveHistorySessions = useCallback(
    async (sessionIds: readonly string[], archived: boolean) => {
      for (const sessionId of sessionIds) {
        if (!(await onArchiveHistorySession(sessionId, archived))) break;
      }
    },
    [onArchiveHistorySession],
  );

  // Seed saved Remote Control intent for Claude chats as they load. This only
  // tells the adapter what was wanted; it never starts a provider process.
  useEffect(() => {
    const fresh = sessions.filter(
      (session) =>
        session.harness === "claude" &&
        !isRemoteProjectPath(session.cwd) &&
        !remoteControlSeeded.current.has(session.id),
    );
    if (fresh.length === 0) return;
    for (const session of fresh) remoteControlSeeded.current.add(session.id);
    try {
      restoreClaudeRemoteControlPreferences(fresh);
      for (const id of loadRemoteControlChoices())
        remoteControlInitialized.current.add(id);
      for (const session of fresh) {
        if (
          session.blocks.length === 0 &&
          !session.providerSessionId &&
          !session.sidechat &&
          !session.inboxAsk &&
          !remoteControlInitialized.current.has(session.id)
        ) {
          initializeNewClaudeRemoteControlPreference(session);
          remoteControlInitialized.current.add(session.id);
        }
      }
    } catch {
      // The adapter may be unavailable; the saved choice itself is untouched.
    }
    setRemoteControlDesired(loadRemoteControlSessions());
  }, [sessions]);

  const onChangeRemoteControl = useCallback(
    async (sessionId: string, enabled: boolean): Promise<void> => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (
        !session ||
        session.harness !== "claude" ||
        isRemoteProjectPath(session.cwd)
      )
        return;
      // An explicit choice on a new chat must outlive the first-send default.
      remoteControlInitialized.current.add(sessionId);
      try {
        await changeClaudeRemoteControl({
          sessionId,
          cwd: sessionWorkCwd(session),
          model: session.model,
          modelSettings: session.modelSettings,
          providerAccountId:
            session.providerAccountId ??
            selectedProviderAccountId("claude", session.cwd),
          runtimeMode: session.runtimeMode,
          enabled,
          name: session.title,
          onEvent: (event) => {
            if (
              event.type === "remoteControl.changed" ||
              event.type.startsWith("externalTurn.")
            )
              routeRemoteControlEvent(sessionId, event);
          },
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        flushHarnessEvents();
        const status =
          error instanceof HarnessRemoteControlError ? error.status : "failed";
        const latest = sessionsRef.current.find(
          (entry) => entry.id === sessionId,
        );
        // The adapter reports its own failures as events; only add one when
        // the error came from somewhere that could not (e.g. a missing native source).
        if (
          latest?.remoteControlStatus !== status ||
          !latest.remoteControlMessage
        )
          routeRemoteControlEvent(sessionId, {
            type: "remoteControl.changed",
            status,
            message: reason,
          });
      } finally {
        setRemoteControlDesired(loadRemoteControlSessions());
      }
    },
    [flushHarnessEvents, routeRemoteControlEvent],
  );

  /** Fork (L-437): switches Tasks mode on or off for a chat; later messages see the new state. */
  const onToggleTasks = useCallback(
    (sessionId: string, enabled: boolean): void => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (
        !current ||
        current.busy ||
        current.externalTurnId ||
        tasksEnabledInThread(current.blocks) === enabled
      )
        return;
      if (enabled && current.worktreeRemoved) {
        enqueueHarnessEvent(sessionId, {
          type: "status",
          text: "This chat's worktree was removed, so Tasks mode cannot start.",
        });
        flushHarnessEvents();
        return;
      }
      // Fork (L-467): Interactive Claude keeps app access between turns (its
      // terminal takes turns too), so switching off closes it at once.
      if (!enabled && !operatorEnabledInThread(current.blocks))
        void invoke("control_revoke_app_access", { sessionId }).catch(
          () => undefined,
        );
      // Switching on makes the next turn carry the instructions.
      if (enabled) forgetTasksContext(sessionId);
      const block: Block = {
        id: crypto.randomUUID(),
        role: "system",
        text: enabled
          ? "Tasks mode on. This chat has a task list you and Claude both edit."
          : "Tasks mode off.",
        tasksAccess: enabled,
      };
      const update = (sessions: Session[]): Session[] =>
        sessions.map((session) =>
          session.id === sessionId
            ? { ...session, blocks: [...session.blocks, block] }
            : session,
        );
      // A send arriving before React's next render must already see the switch.
      sessionsRef.current = update(sessionsRef.current);
      setSessions(update);
    },
    [enqueueHarnessEvent, flushHarnessEvents],
  );

  /**
   * Fork (L-478, L-575): sets a chat's Visual answers mode; later messages see
   * it. Before the first message it is only a choice, so the chat stays blank.
   */
  const onVisualMode = useCallback((sessionId: string, mode: VisualMode): void => {
    const current = sessionsRef.current.find((session) => session.id === sessionId);
    if (
      !current ||
      current.busy ||
      current.externalTurnId ||
      visualModeInThread(current, isMonoSession(sessionId) ? "off" : loadVisualDefault()) === mode
    )
      return;
    const block: Block | null = visualThreadStarted(current)
      ? {
          id: crypto.randomUUID(),
          role: "system",
          text: {
            auto: "Visual answers automatic. The agent adds one when it reads quicker.",
            on: "Visual answers on. Replies can add cards, tables and charts.",
            off: "Visual answers off.",
          }[mode],
          visuals: mode,
        }
      : null;
    const update = (sessions: Session[]): Session[] =>
      sessions.map((session) =>
        session.id === sessionId
          ? block
            ? { ...session, blocks: [...session.blocks, block] }
            : { ...session, visualChoice: mode }
          : session,
      );
    // A send arriving before React's next render must already see the switch.
    sessionsRef.current = update(sessionsRef.current);
    setSessions(update);
  }, []);

  /** Fork (L-439): the composer's Send as task. Creates the task; nothing goes to the agent. */
  const onSendAsTask = useCallback(
    async (
      sessionId: string,
      input: { text: string; attachments: Attachment[]; parentTaskId?: string },
    ): Promise<boolean> => {
      const current = sessionsRef.current.find((session) => session.id === sessionId);
      if (!current) return false;
      const say = (text: string): void => {
        enqueueHarnessEvent(sessionId, { type: "status", text });
        flushHarnessEvents();
      };
      const plan = planSendAsTask(input.text, input.attachments, input.parentTaskId);
      if (plan.kind === "refused") {
        say(plan.reason);
        return false;
      }
      const result = await sendAsTask(plan, {
        sessionId,
        projectCwd: current.cwd || undefined,
      });
      if (!result.ok) {
        say(result.reason);
        return false;
      }
      if (result.note) say(result.note);
      return true;
    },
    [enqueueHarnessEvent, flushHarnessEvents],
  );

  const onDisableOperator = useCallback(
    (sessionId: string): void => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (
        !current ||
        current.busy ||
        current.externalTurnId ||
        operatorRevocations.current.has(sessionId)
      )
        return;
      operatorRevocations.current.add(sessionId);
      void (async () => {
        try {
          await invoke("control_revoke_app_access", { sessionId });
          const block: Block = {
            id: crypto.randomUUID(),
            role: "system",
            text: "Operator access disabled. Later messages use normal chat access.",
            operatorAccess: false,
          };
          const update = (sessions: Session[]): Session[] =>
            sessions.map((session) =>
              session.id === sessionId &&
              !session.blocks.some((saved) => saved.id === block.id)
                ? { ...session, blocks: [...session.blocks, block] }
                : session,
            );
          // A send arriving before React's next render must already see Off.
          sessionsRef.current = update(sessionsRef.current);
          setSessions(update);
        } catch (error) {
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: `Could not disable Operator: ${String(error)}`,
          });
          flushHarnessEvents();
        } finally {
          operatorRevocations.current.delete(sessionId);
        }
      })();
    },
    [enqueueHarnessEvent, flushHarnessEvents],
  );

  const onSelectProvider = useCallback((provider: NativeProvider) => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setRecordsViewOpen(false);
    setAutomationsViewOpen(false);
    setWhiteboardViewOpen(false);
    setClickupViewOpen(false);
    setBrowserViewOpen(false);
    setSelectedProvider((current) => (current === provider ? null : provider));
    setSessionSidebarOpen(true);
    saveSessionSidebarOpen(true);
  }, []);

  const onResumeNativeSession = useCallback(
    async (row: ProviderConversation): Promise<void> => {
      const previouslyStored = row.monocodeSessionId
        ? await getSession(row.monocodeSessionId)
        : null;
      const dependencies = liveNativeDependencies({
        liveSessions: () => sessionsRef.current,
        getStored: getSession,
        saveNative: upsertNativeResumeSession,
      });
      // Never rebind/reload a running MonoCode chat underneath its stream.
      const live = await dependencies.findNativeSession?.(row);
      const newlyAttached = !live && !previouslyStored;
      const session = live?.busy
        ? live
        : await openProviderConversation(row, dependencies);
      if (row.archived) {
        if (!(await onArchiveHistorySession(session.id, false)))
          throw new Error("Could not restore the archived MonoCode session.");
        await setProviderConversationArchived(row.key, false);
      }
      if (!session.busy) nativeHistoryStore.forget(session.id);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setSettingsOpen(false);
      setFilePickerOpen(false);
      setSelectedProvider(null);
      if (focusModeRef.current) {
        // In Focus the resumed chat joins the grid instead of a project tab.
        if (await ensureOpenSession(session.id))
          placeInFocusRef.current(session.id);
      } else {
        await onSelectHistorySession(session.id);
      }
      if (!session.busy) {
        await nativeHistoryStore.ensureLoaded(
          session.id,
          session.harness,
          session.providerAccountId ?? "default",
        );
        const history = nativeHistoryStore.get(session.id);
        const current = sessionsRef.current.find(
          (entry) => entry.id === session.id,
        );
        const matchesNativeSession = (entry: Session | undefined): boolean =>
          !!entry &&
          entry.id === session.id &&
          entry.harness === session.harness &&
          entry.providerSessionId === session.providerSessionId &&
          (entry.providerAccountId ?? "default") ===
            (session.providerAccountId ?? "default") &&
          sameProjectPath(entry.cwd, session.cwd);
        const matchesCapturedComposer = (entry: Session | undefined): boolean =>
          !!entry &&
          matchesNativeSession(entry) &&
          entry.model === session.model &&
          JSON.stringify(entry.modelSettings) ===
            JSON.stringify(session.modelSettings) &&
          !entry.busy &&
          !entry.externalTurnId &&
          !entry.blocks.some((block) => block.role === "user");
        if (
          newlyAttached &&
          current &&
          matchesCapturedComposer(current)
        ) {
          const seeded =
            history.status === "ready"
              ? seedClaudeComposerFromHistory(current, history.items)
              : current;
          if (seeded !== current) {
            const result = await saveClaudeComposerSeed(seeded, {
              getLatest: () =>
                sessionsRef.current.find((entry) => entry.id === session.id),
              isAvailable: () =>
                !removingSessionIds.current.has(session.id),
              isSameNativeSession: matchesNativeSession,
              canSeed: matchesCapturedComposer,
              save: async (candidate) =>
                !!(await upsertNativeResumeSession(candidate)),
              apply: (candidate) => {
                const next = sessionsRef.current.map((entry) =>
                  entry.id === session.id ? candidate : entry,
                );
                sessionsRef.current = next;
                setSessions(next);
              },
            });
            if (result.kind === "error") {
              const stillOpen = sessionsRef.current.some(
                (entry) =>
                  entry.id === session.id &&
                  entry.providerSessionId === session.providerSessionId &&
                  entry.harness === session.harness,
              );
              if (
                stillOpen &&
                !removingSessionIds.current.has(session.id)
              ) {
                enqueueHarnessEvent(session.id, {
                  type: "status",
                  text: `Could not save the imported Claude model choice: ${String(result.error)}`,
                });
                flushHarnessEvents();
              }
            }
          }
        }
      }
      void refreshHistory(sidebarCwdRef.current);
    },
    [
      onSelectHistorySession,
      onArchiveHistorySession,
      ensureOpenSession,
      enqueueHarnessEvent,
      flushHarnessEvents,
      refreshHistory,
    ],
  );

  const providerRailEntries = useMemo<ProviderRailEntry[]>(
    () =>
      enabledNativeProviders
        .filter(
          (provider) =>
            cloudRecords.records.some(
              (record) => record.provider === provider,
            ) || !!cloudRecords.errors[provider],
        )
        .map((provider) => ({
          provider,
          label: PROVIDER_LABEL[provider],
          count: cloudRecords.records.filter(
            (record) => record.provider === provider,
          ).length,
          refreshing: cloudRecords.refreshing,
          failed: !!cloudRecords.errors[provider],
        })),
    [
      cloudRecords.errors,
      cloudRecords.records,
      cloudRecords.refreshing,
      enabledNativeProviders,
    ],
  );

  const onCloudLaunchOutcome = useCallback(
    (outcome: CloudLaunchOutcome) => {
      cloudRecords.add(outcome.record);
      setCloudDialog({
        record: outcome.record,
        ...(outcome.kind === "unsaved"
          ? { unsavedMessage: outcome.message }
          : {}),
      });
    },
    [cloudRecords.add],
  );

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<CloudLaunchOutcome>(
      CLOUD_LAUNCH_OUTCOME_EVENT,
      ({ payload }) => {
        if (isCloudLaunchOutcome(payload)) onCloudLaunchOutcome(payload);
      },
    )
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [onCloudLaunchOutcome]);

  const providerPanel = selectedProvider ? (
    <ProviderConversationList
      provider={selectedProvider}
      state={{ ...emptyProviderListState, status: "ready" }}
      cloudOnly
      showArchived={false}
      openingKey={null}
      actionError={null}
      activeSessionId={active?.id}
      sessions={sessions}
      remoteControlDesired={remoteControlDesired}
      onShowArchivedChange={() => undefined}
      onRefresh={cloudRecords.refresh}
      onLoadMore={() => undefined}
      onOpen={() => undefined}
      onArchive={() => undefined}
      onDismissActionError={() => undefined}
      cloudError={cloudRecords.errors[selectedProvider] ?? null}
      cloudRefreshing={cloudRecords.refreshing}
      cloudRecords={cloudRecords.records.filter(
        (record) => record.provider === selectedProvider,
      )}
      onOpenCloud={(record) => setCloudDialog({ record })}
    />
  ) : null;

  const onPinHistorySessions = useCallback(
    async (sessionIds: readonly string[], pinned: boolean) => {
      await Promise.all(
        sessionIds.map((sessionId) => onPinHistorySession(sessionId, pinned)),
      );
    },
    [onPinHistorySession],
  );

  const onDeleteWorktreeSessions = useCallback(
    async (sessionIds: readonly string[]): Promise<boolean> => {
      for (const sessionId of sessionIds) {
        if (!(await onRemoveHistorySession(sessionId, "delete", true))) {
          return false;
        }
      }
      return true;
    },
    [onRemoveHistorySession],
  );

  const onDeleteHistorySession = useCallback(
    (sessionId: string) => onRemoveHistorySession(sessionId, "delete"),
    [onRemoveHistorySession],
  );

  const onAskDelete = useCallback(
    async (id: string): Promise<void> => {
      if (!isActivityAskSession(id)) return;
      const confirmed = await ask("Delete this Ask chat? This can’t be undone.", {
        title: "MonoCode",
        kind: "warning",
      });
      if (!confirmed) return;
      const removed = await onRemoveHistorySession(id, "delete", true);
      if (!removed) return;
      unregisterAskSession(id);
      setAskSessionId(null);
      const next = askRegistrySnapshot().ids[askRegistrySnapshot().ids.length - 1];
      if (next) void onAskOpen(next);
      else setAskStatus("idle");
    },
    [onAskOpen, onRemoveHistorySession],
  );
  /** Deletes the Mono's conversation, then the Mono. Its files stay on disk. */
  const onDeleteMono = useCallback(
    async (monoId: string) => {
      const mono = findMono(monoId);
      if (!mono) return;
      const { name } = monoLook(mono);
      const confirmed = await ask(
        `Delete ${name}? Its conversation will be deleted and its habits stop. This can’t be undone.`,
        { title: "MonoCode", kind: "warning" },
      );
      if (!confirmed) return;
      if (mono.sessionId) {
        if (monoViewIdRef.current === mono.sessionId) closeMonoView();
        if (
          sessionsRef.current.some(
            (session) => session.id === mono.sessionId,
          ) ||
          history.some((entry) => entry.id === mono.sessionId)
        ) {
          const removed = await onRemoveHistorySession(
            mono.sessionId,
            "delete",
            true,
          );
          if (!removed) return;
        }
      }
      removeMono(monoId);
      if (lastMonoIdRef.current === monoId) lastMonoIdRef.current = undefined;
    },
    [closeMonoView, history, onRemoveHistorySession],
  );

  const onDeleteHistorySessions = useCallback(
    async (sessionIds: readonly string[]) => {
      if (sessionIds.length === 0) return;
      // Fork (L-469): no-project chats take their folders with them.
      const scratchCwds = sessionIds.flatMap((id) => {
        const cwd =
          sessionsRef.current.find((session) => session.id === id)?.cwd ??
          scratchHistoryRef.current.find((entry) => entry.id === id)?.cwd;
        return cwd && isScratchCwd(cwd) ? [cwd] : [];
      });
      const counts = await Promise.all(
        scratchCwds.map((cwd) => scratchChatFileCount(cwd).catch(() => null)),
      );
      const fileCount = counts.reduce<number>((total, count) => total + (count ?? 0), 0);
      const files = fileCount
        ? ` Their chat folders hold ${describeFileCount(fileCount)}, which will be deleted too.`
        : "";
      if (
        !window.confirm(
          `Delete ${sessionIds.length} selected conversations? This can’t be undone.${files}`,
        )
      )
        return;
      for (const sessionId of sessionIds) {
        if (!(await onRemoveHistorySession(sessionId, "delete", true))) break;
      }
    },
    [onRemoveHistorySession],
  );

  const sessionIdsInTitleTab = useCallback((tabId: string): string[] => {
    const tab = tabsRef.current.find((entry) => entry.id === tabId);
    if (!tab) return [];
    const openSessionIds = new Set(
      sessionsRef.current.map((session) => session.id),
    );
    return leafIds(tab.layout).filter((id) => openSessionIds.has(id));
  }, []);

  const onArchiveTitleTab = useCallback(
    (tabId: string) => {
      const sessionIds = sessionIdsInTitleTab(tabId);
      void onArchiveHistorySessions(sessionIds, true);
    },
    [onArchiveHistorySessions, sessionIdsInTitleTab],
  );

  const onDeleteTitleTab = useCallback(
    (tabId: string) => {
      const sessionIds = sessionIdsInTitleTab(tabId);
      if (sessionIds.length === 1) {
        void onDeleteHistorySession(sessionIds[0]);
      } else if (sessionIds.length > 1) {
        void onDeleteHistorySessions(sessionIds);
      }
    },
    [onDeleteHistorySession, onDeleteHistorySessions, sessionIdsInTitleTab],
  );

  const onFocusDir = useCallback(
    (dir: FocusDir) => {
      if (!activeTab) return;
      const next = neighborLeafId(activeTab.layout, activeTab.focusedId, dir);
      if (next) onFocusPane(next);
    },
    [activeTab, onFocusPane],
  );

  const onRatio = useCallback(
    (tabId: string, splitId: string, index: number, ratio: number) => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tabId
            ? { ...t, layout: setSplitRatio(t.layout, splitId, index, ratio) }
            : t,
        ),
      );
    },
    [],
  );

  const onCwdChange = useCallback(
    (sessionId: string, cwd: string) => {
      const normalized = normalizeProjectPath(cwd);
      const current = sessionsRef.current.find((s) => s.id === sessionId);
      const previous = current?.cwd;
      // Threads stay bound to their project. Switching from the composer opens a
      // new tab instead of retargeting the conversation.
      if (
        current &&
        previous &&
        looksLikeProject(previous) &&
        !sameProjectPath(previous, normalized) &&
        !isBlankSession(current)
      ) {
        setProjectCwd(normalized);
        setRecents(rememberProject(normalized));
        const session = newSession(
          current.harness,
          normalized,
          current.model,
          current.runtimeMode,
          current.modelSettings,
        );
        const tab = newTab(session.id);
        setSessions((prev) => [...prev, session]);
        appendTab(tab, normalized);
        setActiveTabId(tab.id);
        setComposerFocused(true);
        return;
      }
      if (previous && !sameProjectPath(previous, normalized)) {
        // Clear bindings left by older versions before reusing a local shell.
        if (remoteSessionFor(sessionId)) rememberRemoteSession(sessionId);
        if (remotePendingWorktree(sessionId))
          rememberRemotePendingWorktree(sessionId);
      }
      if (
        previous &&
        !sameProjectPath(previous, normalized) &&
        previous !== "~"
      ) {
        void keepSessionChanges(sessionId, previous).catch(() => undefined);
      }
      setProjectCwd(normalized);
      setRecents(rememberProject(normalized));
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s;
          // A blank session moving into a project adopts its provider defaults;
          // a conversation keeps its own provider.
          const base = isBlankSession(s)
            ? retargetSessionToProject(s, normalized)
            : s;
          return {
            ...base,
            cwd: normalized,
            branch: undefined,
            worktreeCwd: undefined,
            worktreeRemoved: undefined,
            workspaceMode: undefined,
            worktreeBase: undefined,
          };
        }),
      );
      // The session's project just moved in place; a group only holds tabs that
      // share one project, so drop this tab out if it no longer matches.
      setTabs((prev) => {
        const tab = prev.find((t) => leafIds(t.layout).includes(sessionId));
        // The tab's visible project follows its focused pane; a background
        // pane changing project doesn't change what the group check should see.
        if (!tab?.groupId || tab.focusedId !== sessionId) return prev;
        const newProject = projectName(normalized);
        const othersProject = tabGroupProject(
          prev.filter((t) => t.id !== tab.id),
          tab.groupId,
          projectOfTab,
        );
        if (othersProject && newProject && othersProject !== newProject) {
          return removeTabFromGroup(prev, tab.id);
        }
        return prev;
      });
      notifyReviewChanged(sessionId);
    },
    [appendTab, projectOfTab],
  );

  const onBranchChange = useCallback(
    (sessionId: string) => {
      notifyGitChanged();
      const current = sessionsRef.current.find((s) => s.id === sessionId);
      if (!current) return;
      void forgetHarnessSession(current.harness, sessionId);
      const next = {
        ...current,
        branch: undefined,
        providerSessionId: undefined,
        context: undefined,
      };
      sessionsRef.current = sessionsRef.current.map((s) =>
        s.id === sessionId ? next : s,
      );
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? next : s)));
      persistSession(next);
      notifyReviewChanged(sessionId);
    },
    [persistSession],
  );

  const onWorkspaceModeChange = useCallback(
    (sessionId: string, mode: WorkspaceMode, base?: string) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (
            session.id !== sessionId ||
            (!isBlankSession(session) &&
              !(session.workspaceMode && !session.worktreeCwd && !session.busy))
          ) {
            return session;
          }
          return mode === "worktree"
            ? base || session.worktreeBase
              ? {
                  ...session,
                  workspaceMode: "worktree",
                  worktreeBase: base || session.worktreeBase,
                }
              : session
            : {
                ...session,
                workspaceMode: undefined,
                worktreeBase: undefined,
              };
        }),
      );
    },
    [],
  );

  const onWorktreeBaseChange = useCallback(
    (sessionId: string, base: string) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId &&
          (isBlankSession(session) ||
            (!!session.workspaceMode &&
              !session.worktreeCwd &&
              !session.busy)) &&
          session.workspaceMode === "worktree"
            ? { ...session, worktreeBase: base }
            : session,
        ),
      );
    },
    [],
  );

  const onWorktreeChange = useCallback(
    async (
      sessionId: string,
      tree: Worktree,
      fromComposer = false,
      isCurrent: () => boolean = () => true,
    ) => {
      if (!isCurrent()) return;
      const current = sessionsRef.current.find((s) => s.id === sessionId);
      if (
        !current ||
        current.busy ||
        removingSessionIds.current.has(sessionId) ||
        switchingWorktrees.current.has(sessionId)
      ) {
        throw new Error(
          "Wait for this session to finish before changing working copies.",
        );
      }
      if (
        !current.worktreeRemoved &&
        pathKey(sessionWorkCwd(current)) === pathKey(tree.path)
      )
        return;
      if (
        [...removingWorktreePaths.current].some((path) =>
          isEqualOrInside(tree.path, path),
        )
      ) {
        throw new Error(
          "This worktree is being deleted. Select another working copy.",
        );
      }
      if (!current.worktreeRemoved && current.queuedMessages?.length) {
        throw new Error(
          "Clear queued messages before changing working copies.",
        );
      }
      const run = orchestrator.forSession(sessionId);
      if (run && ["active", "paused"].includes(run.status)) {
        throw new Error(
          "Stop this orchestration run before changing working copies.",
        );
      }
      switchingWorktrees.current.set(sessionId, tree.path);
      pendingPersist.current.delete(sessionId);
      try {
        const listed = await listWorktrees(current.cwd);
        if (!isCurrent()) return;
        const target = listed.worktrees.find(
          (entry) =>
            pathKey(entry.path) === pathKey(tree.path) && !entry.missing,
        );
        if (!target) {
          throw new Error(
            "This worktree is no longer available. Refresh the picker.",
          );
        }
        const source = sessionsRef.current.find((s) => s.id === sessionId);
        if (
          !source ||
          source.busy ||
          source.cwd !== current.cwd ||
          sessionWorkCwd(source) !== sessionWorkCwd(current)
        ) {
          throw new Error(
            "The session changed. Try selecting the working copy again.",
          );
        }
        const selected = sessionInWorktree(source, target);
        if (selected.id !== sessionId) {
          // Leave the original conversation, checkpoints, and live provider
          // context attached to the files they describe.
          const tab = newTab(selected.id);
          if (fromComposer)
            workspacePins.current.set(
              selected.id,
              currentWorkspace(source.cwd),
            );
          sessionsRef.current = [...sessionsRef.current, selected];
          setSessions(sessionsRef.current);
          appendTab(tab, selected.cwd);
          setActiveTabId(tab.id);
          setComposerFocused(true);
          return;
        }
        await flushSessionCheckpoint(sessionId);
        if (!isCurrent()) return;
        for (const harness of sessionChildHarnesses(source)) {
          await forgetHarnessSession(harness, sessionId);
          if (!isCurrent()) return;
        }
        const latest = sessionsRef.current.find((s) => s.id === sessionId);
        if (
          !latest ||
          (!latest.worktreeRemoved && !isBlankSession(latest)) ||
          latest.cwd !== current.cwd ||
          sessionWorkCwd(latest) !== sessionWorkCwd(current)
        ) {
          throw new Error(
            "The session changed. Try selecting the working copy again.",
          );
        }
        const next = sessionInWorktree(latest, target);
        if (fromComposer)
          workspacePins.current.set(sessionId, currentWorkspace(latest.cwd));
        else workspacePins.current.delete(sessionId);
        if (latest.worktreeRemoved)
          await keepSessionChanges(sessionId, target.path);
        pendingPersist.current.delete(sessionId);
        if (shouldPersistSession(next)) await upsertSession(next);
        if (!isCurrent()) return;
        invalidateLoadedSession(sessionId);
        sessionsRef.current = sessionsRef.current.map((s) =>
          s.id === sessionId ? next : s,
        );
        setSessions(sessionsRef.current);
        notifyGitChanged();
        notifyReviewChanged(sessionId);
        void refreshHistory(next.cwd);
      } finally {
        switchingWorktrees.current.delete(sessionId);
      }
    },
    [appendTab, invalidateLoadedSession, refreshHistory],
  );

  const onComposerWorktreeChange = useCallback(
    (sessionId: string, tree: Worktree) =>
      onWorktreeChange(sessionId, tree, true),
    [onWorktreeChange],
  );

  const onSelectWorkspace = useCallback(
    (focus?: WorktreeFocus) => {
      closeMonoView();
      setProjectCwd(sidebarCwdRef.current);
      workspaceNavigation.selectWorkspace(sidebarCwdRef.current, focus);
    },
    [workspaceNavigation.selectWorkspace, closeMonoView],
  );

  /**
   * Open a run of folders from one snapshot, committed in a single transition.
   *
   * Planning per folder from refs would read state React has not rendered yet,
   * so the whole run is planned first and applied here in selection order.
   */
  const openProjects = useCallback(
    (paths: readonly string[]) => {
      const steps = planProjectOpenRun({
        memory: readProjectReturnMemory(),
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        activeTabId: activeTabIdRef.current,
        paths,
      });
      const last = steps[steps.length - 1];
      if (!last) return;

      // After the early return, not before it. `pickFolders` hands back an
      // empty list when the picker is dismissed, and every path failing
      // `looksLikeProject` comes out the same way — so closing these first
      // meant cancelling a folder picker shut whatever the user had open.
      // Nothing below opens a project without also leaving one of these views.
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);

      // At most one folder can take the blank session, and it keeps the
      // retargeting rules `onCwdChange` already owns.
      const blank = steps.find(
        (step): step is Extract<ProjectOpenStep, { action: "reuse-blank" }> =>
          step.action === "reuse-blank",
      );
      if (blank) onCwdChange(blank.sessionId, blank.path);

      const created = steps.filter(
        (step): step is Extract<ProjectOpenStep, { action: "create" }> =>
          step.action === "create",
      );
      if (created.length > 0) {
        setSessions((prev) => [
          ...prev,
          ...created.map((step) => step.session),
        ]);
        // Each tab sits beside the one before it in the run, so the folders keep
        // their selection order.
        setTabs((prev) =>
          created.reduce(
            (tabs, step) =>
              insertBeside(tabs, step.tab, step.besideTabId, step.path),
            prev,
          ),
        );
      }

      // The folder chosen last ends up focused.
      switch (last.action) {
        case "create":
          setProjectCwd(last.path);
          setActiveTabId(last.tab.id);
          setComposerFocused(true);
          break;
        case "activate":
          setProjectCwd(last.path);
          activateTab(last.tabId, last.paneId);
          break;
        case "keep":
          setProjectCwd(last.path);
          break;
        case "reuse-blank":
          // `onCwdChange` already moved to it.
          break;
      }
      // Every project opened is remembered, the one chosen last most recently.
      for (const step of steps) setRecents(rememberProject(step.path));
    },
    [activateTab, insertBeside, onCwdChange, readProjectReturnMemory],
  );

  const onSelectProject = useCallback(
    (path: string) => {
      closeMonoView();
      workspaceNavigation.cancel();
      openProjects([path]);
      workspaceNavigation.selectProject(path);
    },
    [
      openProjects,
      closeMonoView,
      workspaceNavigation.cancel,
      workspaceNavigation.selectProject,
    ],
  );

  const onSelectProjectFromRail = useCallback(
    (path: string) => {
      setSelectedProvider(null);
      onSelectProject(path);
    },
    [onSelectProject],
  );

  const pickProject = useCallback(async () => {
    // Several folders can be taken at once; each opens as its own project, and
    // the last one selected ends up focused.
    openProjects(await pickFolders());
  }, [openProjects]);

  const onPlaceSessionInFolder = useCallback(
    (sessionId: string, target: SessionFolderTarget) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!source || !looksLikeProject(source.cwd)) return;
      const folders = loadSessionFolders(source.cwd);
      if (
        target.kind === "existing" &&
        !folders.some((folder) => folder.id === target.folderId)
      ) {
        return;
      }
      saveSessionFolders(
        source.cwd,
        placeSessionInFolder(
          folders,
          isRemoteProjectPath(source.cwd)
            ? (remoteSessionFor(sessionId) ?? sessionId)
            : sessionId,
          target,
        ),
      );
    },
    [],
  );

  const onRemoveProject = useCallback(
    (path: string, options: { purgeData: boolean }) => {
      const normalized = normalizeProjectPath(path);
      const wasCurrent = sameProjectPath(projectCwdRef.current, normalized);
      const remaining = options.purgeData
        ? forgetProject(normalized)
        : archiveProject(normalized);
      if (options.purgeData) {
        forgetProjectLocation(normalized);
        setSidebarTabSelection((current) =>
          sameProjectPath(current.project, normalized)
            ? { project: "~", tab: loadProjectSidebarTab("~") }
            : current,
        );
      }
      setRecents(remaining);

      const tabs = tabsRef.current;
      const sessions = sessionsRef.current;
      const projectTabs = filterTabsForProject(tabs, sessions, normalized);
      const projectTabIds = new Set(projectTabs.map((tab) => tab.id));
      const projectSessions = sessions.filter((session) =>
        sameProjectPath(session.cwd, normalized),
      );
      const projectSessionIds = new Set(
        projectSessions.map((session) => session.id),
      );

      if (options.purgeData) {
        const cachedOrLoading = new Set([
          ...loadedSessionCache.current.keys(),
          ...sessionLoads.current.keys(),
        ]);
        for (const sessionId of cachedOrLoading) {
          invalidateLoadedSession(sessionId);
        }
        for (const session of projectSessions) {
          pendingPersist.current.delete(session.id);
          if (session.busy) {
            turnGen.current.set(
              session.id,
              (turnGen.current.get(session.id) ?? 0) + 1,
            );
            for (const id of sessionChildHarnesses(session)) {
              void cancelHarnessTurn(id, session.id);
            }
          }
          for (const id of sessionChildHarnesses(session)) {
            void forgetHarnessSession(id, session.id);
          }
          lastPersisted.current.delete(session.id);
          queueSchedulerRef.current?.removeSession(session.id);
        }
        void removeProjectData(normalized);
      } else {
        for (const session of projectSessions) {
          if (session.busy) continue;
          if (shouldPersistSession(session)) {
            rememberLoadedSession(loadedSessionCache.current, session);
          }
          persistSession(session);
          pendingPersist.current.delete(session.id);
          for (const id of sessionChildHarnesses(session)) {
            void forgetHarnessSession(id, session.id);
          }
        }
      }

      let nextTabs = tabs.filter((tab) => !projectTabIds.has(tab.id));
      let nextSessions = sessions.filter((session) => {
        if (!projectSessionIds.has(session.id)) return true;
        return !options.purgeData && session.busy;
      });
      let nextActiveTabId = activeTabIdRef.current;

      if (nextTabs.length === 0) {
        const fallback = nextSessions[0];
        const session = newDefaultSession("~", fallback?.runtimeMode);
        const tab = newTab(session.id);
        nextSessions = [...nextSessions, session];
        nextTabs = [tab];
        nextActiveTabId = tab.id;
      } else if (projectTabIds.has(nextActiveTabId)) {
        nextActiveTabId = nextTabs[0]?.id ?? nextActiveTabId;
      }

      sessionsRef.current = nextSessions;
      tabsRef.current = nextTabs;
      activeTabIdRef.current = nextActiveTabId;
      setSessions(nextSessions);
      setTabs(nextTabs);
      if (nextActiveTabId !== activeTabId) {
        setActiveTabId(nextActiveTabId);
      }
      setDirtyFiles((prev) => {
        const updated = new Set(prev);
        for (const tab of projectTabs) {
          for (const file of [
            ...tab.editorPanes.flatMap((pane) => pane.files),
            ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
          ]) {
            updated.delete(file.id);
          }
        }
        return updated;
      });
      for (const tab of projectTabs) {
        for (const pane of tab.terminalPanes ?? []) {
          for (const file of pane.files) {
            forgetTerminal(file.id);
            void killPty(file.id);
          }
        }
      }
      // Updaters must stay pure (Strict Mode double-invokes them), so the
      // kills happen here in the handler body, not inside setState.
      for (const dock of projectTerminalsRef.current) {
        if (!sameProjectPath(dock.projectPath, normalized)) continue;
        for (const file of dock.pane.files) {
          forgetTerminal(file.id);
          void killPty(file.id);
        }
      }
      setProjectTerminals((prev) =>
        prev.filter((dock) => !sameProjectPath(dock.projectPath, normalized)),
      );

      if (wasCurrent) {
        const next = remaining.find((item) => looksLikeProject(item.path));
        if (next) {
          onSelectProject(next.path);
          setProjectCwd(next.path);
        } else {
          setProjectCwd("~");
          setComposerFocused(true);
        }
      }
    },
    [activeTabId, invalidateLoadedSession, onSelectProject, persistSession],
  );

  const onRestoreProject = useCallback(
    (path: string) => {
      setRecents(rememberProject(path));
      onSelectProject(path);
    },
    [onSelectProject],
  );

  const onFileMoved = useCallback((from: string, to: string) => {
    invalidateProjectFiles();
    setTabs((prev) =>
      prev.map((tab) => {
        return {
          ...tab,
          editorPanes: tab.editorPanes.map((pane) => ({
            ...pane,
            files: pane.files.map((file) =>
              isFilesystemTab(file)
                ? { ...file, path: rebasePath(file.path, from, to) }
                : file,
            ),
          })),
        };
      }),
    );
  }, []);

  const applyProjectLocationChange = useCallback(
    async (from: string, to: string) => {
      await rebaseProjectSessions(from, to);
      rebaseCiRepairs(from, to);

      const nextSessions = sessionsRef.current.map((session) =>
        sameProjectPath(session.cwd, from) ? { ...session, cwd: to } : session,
      );
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      for (const [id, session] of loadedSessionCache.current) {
        if (sameProjectPath(session.cwd, from)) {
          loadedSessionCache.current.set(id, { ...session, cwd: to });
        }
      }
      for (const [id, session] of pendingPersist.current) {
        if (sameProjectPath(session.cwd, from)) {
          pendingPersist.current.set(id, { ...session, cwd: to });
        }
      }
      setHistory((current) =>
        current.map((session) =>
          sameProjectPath(session.cwd, from)
            ? { ...session, cwd: to }
            : session,
        ),
      );
      setStoredLinkedSessions((current) =>
        current.map((session) =>
          sameProjectPath(session.cwd, from)
            ? { ...session, cwd: to }
            : session,
        ),
      );
      setLoadedProjects((current) => {
        const next = new Set(current);
        next.delete(normalizeProjectPath(from));
        next.add(normalizeProjectPath(to));
        return next;
      });

      if (sameProjectPath(projectCwdRef.current, from)) {
        projectCwdRef.current = to;
        setProjectCwd(to);
      }
      const nextDocks = projectTerminalsRef.current.map((dock) =>
        sameProjectPath(dock.projectPath, from)
          ? { ...dock, projectPath: to }
          : dock,
      );
      projectTerminalsRef.current = nextDocks;
      setProjectTerminals(nextDocks);
      rebaseProjectData(from, to);
      setSidebarTabSelection((current) =>
        sameProjectPath(current.project, from)
          ? { ...current, project: pathKey(to) }
          : current,
      );
      setRecents(replaceProjectPath(from, to));
      onFileMoved(from, to);
      notifyDirsChanged();
    },
    [onFileMoved],
  );

  const onFileDeleted = useCallback((path: string) => {
    invalidateProjectFiles();
    const dropped = new Set<string>();
    for (const tab of tabsRef.current) {
      for (const pane of tab.editorPanes) {
        for (const file of pane.files) {
          if (isFilesystemTab(file) && isEqualOrInside(file.path, path)) {
            dropped.add(file.id);
          }
        }
      }
    }
    setTabs((prev) =>
      prev.map((tab) =>
        dropOpenFiles(tab, (filePath) => isEqualOrInside(filePath, path)),
      ),
    );
    if (dropped.size === 0) return;
    setDirtyFiles((prev) => {
      const next = new Set(prev);
      for (const id of dropped) next.delete(id);
      return next;
    });
  }, []);

  const onOpenFile = useCallback<OpenFileFn>(
    (path, navigation, options) => {
      closeMonoView();
      void (async () => {
        const fileCwd = gitCwdRef.current;
        const fileProjectCwd = sidebarCwdRef.current;
        const resolved = await resolveFileOpenRequest(fileCwd, path, options);
        rememberOpenedFile(fileCwd, resolved);
        const tab = tabsRef.current.find(
          (entry) => entry.id === activeTabIdRef.current,
        );
        if (!tab) return;
        const file = newFileTab(
          resolved,
          fileCwd,
          false,
          undefined,
          fileProjectCwd,
        );
        const opening = resolveOpeningBehavior(
          loadFileOpeningBehavior(),
          options,
        );
        const pin = opening.pin;
        if (loadFileTabMode() === "workspace") {
          // Built once: the updater may run twice in StrictMode.
          const created = newEditorWorkspaceTab(
            pin ? file : { ...file, preview: true },
          );
          let target: { tabId: string; paneId?: string } | undefined;
          // Select inside the updater, not from `tabsRef`: two opens resuming
          // before a render would otherwise both miss the preview and append
          // twice. flushSync runs the updater now so `target` is set below.
          flushSync(() => {
            setTabs((prev) => {
              const result = openWorkspaceFile(
                prev,
                file,
                created,
                (tabs, tab) => insertBesideActive(tabs, tab, fileProjectCwd),
                pin,
                {
                  reuseTabId: opening.reuseCurrent ? tab.id : undefined,
                  dirtyFileIds: dirtyFilesRef.current,
                },
              );
              target = result;
              return result.tabs;
            });
          });
          if (target?.paneId) activateTab(target.tabId, target.paneId);
          else if (target) setActiveTabId(target.tabId);
          setProjectTerminalFocused(false);
          setComposerFocused(false);
          if (navigation) {
            editorNavigationToken.current += 1;
            setEditorNavigation({
              path: resolved,
              ...navigation,
              token: editorNavigationToken.current,
            });
          }
          return;
        }
        setTabs((prev) =>
          prev.map((entry) => {
            if (entry.id !== tab.id) return entry;
            const focusedSession = sessionsRef.current.find(
              (session) => session.id === entry.focusedId,
            );
            return openEditorTab(entry, file, {
              split: focusedSession?.blocks.length === 0 ? "left" : "right",
              pin,
              reuseCurrent: opening.reuseCurrent,
              dirtyFileIds: dirtyFilesRef.current,
            });
          }),
        );
        if (navigation) {
          editorNavigationToken.current += 1;
          setEditorNavigation({
            path: resolved,
            ...navigation,
            token: editorNavigationToken.current,
          });
        }
        setComposerFocused(false);
      })();
    },
    [activateTab, insertBesideActive, closeMonoView],
  );

  /** Opens a task as a pinned tab beside the session, like a file. */
  const onOpenTaskBeside = useCallback(
    (task: Task) => {
      const file = newTaskTab(task);
      setRecordsViewOpen(false);
      const tab = tabsRef.current.find(
        (entry) => entry.id === activeTabIdRef.current,
      );
      if (!tab) {
        const created = newEditorWorkspaceTab(file);
        setTabs((prev) => insertBesideActive(prev, created, file.projectCwd));
        setActiveTabId(created.id);
      } else if (loadFileTabMode() === "workspace") {
        const created = newEditorWorkspaceTab(file);
        let target: { tabId: string; paneId?: string } | undefined;
        flushSync(() => {
          setTabs((prev) => {
            const result = openWorkspaceFile(
              prev,
              file,
              created,
              (tabs, inserted) =>
                insertBesideActive(tabs, inserted, file.projectCwd),
              true,
              { dirtyFileIds: dirtyFilesRef.current },
            );
            target = result;
            return result.tabs;
          });
        });
        if (target?.paneId) activateTab(target.tabId, target.paneId);
        else if (target) setActiveTabId(target.tabId);
      } else {
        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === tab.id
              ? openEditorTab(entry, file, {
                  split: "right",
                  pin: true,
                  dirtyFileIds: dirtyFilesRef.current,
                })
              : entry,
          ),
        );
      }
      setProjectTerminalFocused(false);
      setComposerFocused(false);
    },
    [activateTab, insertBesideActive],
  );

  const onOpenTaskSource = useCallback(
    async (sessionId: string, blockId?: string) => {
      if (!(await ensureOpenSession(sessionId)))
        throw new Error("The source session is no longer available");
      setRecordsViewOpen(false);
      if (blockId) requestTranscriptJump(sessionId, blockId);
      await onSelectHistorySession(sessionId);
    },
    [ensureOpenSession, onSelectHistorySession],
  );
  const taskTabActions = useMemo(
    () => ({ onOpenSource: onOpenTaskSource }),
    [onOpenTaskSource],
  );

  const onOpenPlan = useCallback(
    (sessionId: string, blockId: string) => {
      const tab = tabsRef.current.find((entry) => entry.id === activeTabId);
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      const block = session?.blocks.find((entry) => entry.id === blockId);
      if (!tab || !session || !block) return;
      const file = {
        ...newPlanTab(
          session.id,
          block.id,
          planTitle(block.text),
          sessionWorkCwd(session),
        ),
        ...(session.worktreeCwd ? { projectCwd: session.cwd } : {}),
      };
      setTabs((prev) =>
        prev.map((entry) =>
          entry.id === tab.id ? openEditorTab(entry, file) : entry,
        ),
      );
      setComposerFocused(false);
    },
    [activeTabId],
  );

  const onPinFile = useCallback((fileId: string) => {
    setTabs((prev) => {
      const next = prev.map((tab) => pinEditorFile(tab, fileId));
      return next.some((tab, index) => tab !== prev[index]) ? next : prev;
    });
  }, []);

  const onFileDirtyChange = useCallback(
    (fileId: string, dirty: boolean) => {
      // An edited preview must not be replaced by the next click.
      if (dirty) onPinFile(fileId);
      setDirtyFiles((prev) => {
        if (prev.has(fileId) === dirty) return prev;
        const next = new Set(prev);
        if (dirty) next.add(fileId);
        else next.delete(fileId);
        return next;
      });
    },
    [onPinFile],
  );

  /** The editor reports 0 as it unmounts, so closed tabs drop out on their own. */
  const onFileErrorCountChange = useCallback(
    (fileId: string, count: number) => {
      setFileErrorCounts((prev) => {
        if ((prev.get(fileId) ?? 0) === count) return prev;
        const next = new Map(prev);
        if (count > 0) next.set(fileId, count);
        else next.delete(fileId);
        return next;
      });
    },
    [],
  );

  const onSelectFileSurface = useCallback((paneId: string, fileId: string) => {
    // Selecting a dormant workspace terminal file is an explicit start for
    // that file only. Focusing an editor file never starts a terminal.
    const tab = tabsRef.current.find((entry) => findSurfacePane(entry, paneId));
    const file = tab
      ? findSurfacePane(tab, paneId)?.pane.files.find(
          (entry) => entry.id === fileId,
        )
      : undefined;
    if (file?.terminal) startTerminal(fileId);
    closeMonoView();
    setTabs((prev) =>
      prev.map((tab) => {
        const found = findSurfacePane(tab, paneId);
        if (!found) return tab;
        return withSurfacePanes(
          { ...tab, focusedId: paneId },
          found.kind,
          surfacePanes(tab, found.kind).map((pane) =>
            pane.id === paneId ? { ...pane, activeFileId: fileId } : pane,
          ),
        );
      }),
    );
    setComposerFocused(false);
  }, []);

  const onModelChange = useCallback(
    (
      sessionId: string,
      harness: HarnessId,
      model: string,
      switchChoice?: ModelSwitchChoice,
    ) => {
      const current = sessionsRef.current.find((s) => s.id === sessionId);
      if (!current) return;
      if (isPreparingHandoff(current)) return;
      const resolved = resolveModel(harness, model);
      saveRecentModelChoice(resolved.harness, resolved.id);
      if (current.modelSettings) {
        saveLastModelSettings(
          isMonoSession(sessionId)
            ? withoutClaudeExecution(current.modelSettings)
            : current.modelSettings,
          "fill",
        );
      }
      const preferredSettings = preferredModelSettings(
        resolved,
        current.modelSettings,
      );
      // Fork (L-455): a provider switch starts that provider fresh, so the
      // account and Claude mode chosen in the picker apply with the model.
      const switching = current.harness !== harness;
      const switchExecution =
        switching && harness === "claude" ? switchChoice?.claudeExecution : undefined;
      const modelSettings = switchExecution
        ? { ...preferredSettings, claudeExecution: switchExecution }
        : preferredSettings;
      const switchAccountId =
        switching &&
        switchChoice?.accountId &&
        supportsProviderAccounts(harness) &&
        providerAccountExists(harness, switchChoice.accountId)
          ? switchChoice.accountId
          : undefined;
      const plan = planComposerSwitch(current, harness);
      const recoverLimit =
        !current.busy &&
        !!current.usageLimit &&
        (current.harness !== harness || current.model !== resolved.id);
      if (plan.kind === "empty") {
        void forgetHarnessSession(plan.forget, sessionId);
      }
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s;
          let next = withHarnessChoice(s, harness, resolved.id, modelSettings);
          if (switchAccountId) {
            next = { ...next, providerAccountId: switchAccountId };
          }
          if (plan.kind === "arm") {
            next = { ...next, pendingSwitch: plan.pending };
          } else if (plan.kind === "revert") {
            next = {
              ...next,
              pendingSwitch: undefined,
              ...(plan.restoreProviderSessionId
                ? { providerSessionId: plan.restoreProviderSessionId }
                : { providerSessionId: undefined }),
              ...(plan.restoreProviderAccountId
                ? { providerAccountId: plan.restoreProviderAccountId }
                : { providerAccountId: undefined }),
            };
          } else if (plan.kind === "empty") {
            next = { ...next, pendingSwitch: undefined };
          }
          return recoverLimit
            ? isMonoSession(sessionId)
              ? resumeMonoUsageLimit(next)
              : resumeUsageLimitedSession(next)
            : next;
        }),
      );
    },
    [],
  );

  const onModelSettingsChange = useCallback(
    (sessionId: string, modelSettings: Record<string, string>) => {
      // Fork (L-569): a Mono's mode is its own; new chats keep theirs.
      saveLastModelSettings(
        isMonoSession(sessionId)
          ? withoutClaudeExecution(modelSettings)
          : modelSettings,
      );
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, modelSettings } : s)),
      );
    },
    [],
  );

  const onRuntimeModeChange = useCallback(
    (sessionId: string, runtimeMode: RuntimeMode) => {
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, runtimeMode } : s)),
      );
    },
    [],
  );

  const onSaveDraft = useCallback(
    (
      sessionId: string,
      text: string,
      attachments: Attachment[] = [],
      appRequestId?: string,
    ) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (current && remoteProjectFor(current.cwd))
        return !!remoteSessionActions(sessionId)?.saveDraft(text, attachments);
      if (
        !current ||
        current.busy ||
        sessionDraftBlock(current) ||
        current.inboxAsk ||
        current.worktreeRemoved ||
        (!text.trim() && attachments.length === 0)
      ) {
        return false;
      }
      const placeholderTitle = canReplaceSessionTitle(
        current.title,
        current.harness,
        HARNESS_LABEL[current.harness],
      );
      const title = placeholderTitle
        ? titleFromPrompt(text, current.harness, attachments)
        : current.title;
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId && !sessionDraftBlock(session)
            ? {
                ...session,
                title,
                blocks: [
                  ...session.blocks,
                  {
                    id: crypto.randomUUID(),
                    role: "user",
                    text,
                    ...(attachments.length > 0 ? { attachments } : {}),
                    draft: true,
                    ...(appRequestId ? { appRequestId } : {}),
                  },
                ],
              }
            : session,
        ),
      );
      return true;
    },
    [],
  );

  const onRemoveDraft = useCallback(
    (sessionId: string, draftBlockId: string) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current) return false;
      const withoutDraft = removeSessionDraft(current, draftBlockId);
      if (!withoutDraft) return false;

      if (!shouldPersistSession(withoutDraft)) {
        pendingPersist.current.delete(sessionId);
        lastPersisted.current.delete(sessionId);
        lastPersistedUserBlock.current.delete(sessionId);
        invalidateLoadedSession(sessionId);
        setHistory((history) =>
          history.filter((session) => session.id !== sessionId),
        );
        setStoredLinkedSessions((history) =>
          history.filter((session) => session.id !== sessionId),
        );
        void discardDraftSessionRecord(sessionId).catch(() => undefined);
      }

      setSessions((sessions) =>
        sessions.map((session) =>
          session.id === sessionId
            ? (removeSessionDraft(session, draftBlockId) ?? session)
            : session,
        ),
      );
      return true;
    },
    [invalidateLoadedSession],
  );

  // Interactive Claude's Send now (Ctrl+Enter while busy) queues the message,
  // then stops the turn and sends it as the queued Steer does (fork, L-193).
  const sendQueuedNowRef = useRef<
    ((sessionId: string, messageId: string) => void) | null
  >(null);

  const submitSession = useCallback(
    (
      sessionId: string,
      text: string,
      attachments: Attachment[] = [],
      options?: SubmitOptions,
    ): SubmissionAcceptance => {
      const remote = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (remote && remoteProjectFor(remote.cwd))
        return !!remoteSessionActions(sessionId)?.submit(
          text,
          attachments,
          options,
        );
      if (editedResends.isActive(sessionId)) return false;
      // Fork (L-449): a chat Aside runs takes messages typed here through
      // Aside, so both apps show one conversation; Aside's own turns pass.
      const asideChat =
        !options?.appRequestId?.startsWith("aside:") &&
        Object.keys(options ?? {}).every((key) => ASIDE_PLAIN_SEND.has(key))
          ? asideChatFor(window.localStorage, sessionId)
          : undefined;
      if (asideChat) {
        if (attachments.length) {
          setAsideSendProblem(sessionId, {
            message: "Attach pictures and files in Aside for this chat; only text goes through from here.",
            text,
          });
          return false;
        }
        if (!text.trim()) return false;
        return resumeInAside(sessionId, asideChat.chat, text, !!remote?.busy);
      }
      // Output already received belongs before the submitted user message.
      // Flush before reading the session too, since pending errors can settle it.
      flushHarnessEvents();
      const controlError = orchestrator.submissionError(
        sessionId,
        options?.managed,
      );
      if (controlError) {
        enqueueHarnessEvent(sessionId, { type: "status", text: controlError });
        flushHarnessEvents();
        return false;
      }
      if (options?.managed) {
        const target = sessionsRef.current.find((s) => s.id === sessionId);
        if (
          !target ||
          target.busy ||
          target.pendingSwitch ||
          isPreparingHandoff(target) ||
          removingSessionIds.current.has(sessionId)
        ) {
          options.onSettled?.({
            status: "failed",
            text: "",
            error: "Session is unavailable or already running",
          });
          return false;
        }
      }
      if (
        removingSessionIds.current.has(sessionId) ||
        switchingWorktrees.current.has(sessionId) ||
        operatorRevocations.current.has(sessionId) ||
        workspaceNavigation.isSwitching(sessionId)
      )
        return false;
      const storedCurrent = sessionsRef.current.find((s) => s.id === sessionId);
      if (sidechatContextPreflights.current.has(sessionId)) return false;
      if (options?.appRequestId && !options.followsUp && storedCurrent?.busy)
        return false;
      if (
        options?.ciRepair &&
        storedCurrent &&
        (storedCurrent.busy ||
          storedCurrent.pendingSwitch ||
          isPreparingHandoff(storedCurrent))
      )
        return false;
      if (
        !storedCurrent ||
        storedCurrent.worktreeRemoved ||
        [...removingWorktreePaths.current].some((path) =>
          isEqualOrInside(sessionWorkCwd(storedCurrent), path),
        )
      )
        return false;
      if (storedCurrent.sidechat && !options?.sidechatContextPrepared) {
        if (
          !tabsRef.current.some((tab) => leafIds(tab.layout).includes(sessionId))
        ) {
          return false;
        }
        const sidechat = storedCurrent.sidechat;
        return sidechatContextPreflights.current.submit({
          sessionId,
          sourceSessionId: sidechat.sourceSessionId,
          fallback: {
            sourceTitle: sidechat.sourceTitle,
            ...(sidechat.sourceContext
              ? { sourceContext: sidechat.sourceContext }
              : {}),
          },
          findLiveSource: () =>
            sessionsRef.current.find(
              (session) => session.id === sidechat.sourceSessionId,
            ),
          loadSavedSource: getSession,
          isStillOpen: () =>
            !removingSessionIds.current.has(sessionId) &&
            sessionsRef.current.some((session) => session.id === sessionId) &&
            tabsRef.current.some((tab) =>
              leafIds(tab.layout).includes(sessionId),
            ),
          submitPrepared: (preparedSessionId, prepared) =>
            submitAfterProjectSyncRef.current(
              preparedSessionId,
              text,
              attachments,
              { ...options, sidechatContextPrepared: prepared },
            ),
          onAsyncFailure: (message) => {
            const existingTurnInput =
              !!options?.draftBlockId ||
              !!options?.resendBlockId ||
              !!options?.queuedMessageId;
            const savedAsDraft = existingTurnInput
              ? false
              : onSaveDraft(sessionId, text, attachments);
            if (!existingTurnInput && !savedAsDraft)
              restoreComposerInput({ sessionId, text, attachments });
            const statusText = savedAsDraft
              ? `${message} The message was saved as a draft.`
              : existingTurnInput
                ? `${message} The original message remains available to retry.`
                : `${message} The message remains in the composer.`;
            enqueueHarnessEvent(sessionId, {
              type: "status",
              text: statusText,
            });
            flushHarnessEvents();
            options?.onSettled?.({
              status: "failed",
              text: "",
              error: message,
            });
          },
        });
      }
      const draftBlock = options?.draftBlockId
        ? storedCurrent.blocks.find(
            (block) =>
              block.id === options.draftBlockId &&
              block.role === "user" &&
              block.draft,
          )
        : undefined;
      if (options?.draftBlockId && !draftBlock) return false;
      const draftCleared = draftBlock
        ? {
            ...storedCurrent,
            blocks: storedCurrent.blocks.filter(
              (block) => block.id !== draftBlock.id,
            ),
          }
        : storedCurrent;
      // Fork (L-584): Resend replaces the failed turn, and only while it is
      // still the latest one and nothing is running.
      const resendBlockId = options?.resendBlockId;
      if (resendBlockId) {
        if (
          draftCleared.busy ||
          !resendPlan(draftCleared) ||
          lastUserTurnBlock(draftCleared.blocks)?.id !== resendBlockId
        )
          return false;
        if (isInteractiveClaudeWorkingElsewhere(draftCleared)) {
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: "Claude is still working in its terminal. Resend when it finishes.",
          });
          flushHarnessEvents();
          return false;
        }
      }
      const cleared = resendBlockId
        ? {
            ...draftCleared,
            blocks: withoutFailedTurn(draftCleared.blocks, resendBlockId),
          }
        : draftCleared;
      let current = options?.buildTarget
        ? withPlanBuildTarget(cleared, options.buildTarget)
        : cleared;
      if (current.sidechat && options?.sidechatContextPrepared) {
        current = {
          ...current,
          sidechat: {
            ...current.sidechat,
            sourceTitle: options.sidechatContextPrepared.sourceTitle,
            ...(options.sidechatContextPrepared.sourceContext
              ? {
                  sourceContext:
                    options.sidechatContextPrepared.sourceContext,
                }
              : {}),
          },
        };
      }
      const editedResend = options?.resendEdited
        ? createEditedResendAttempt(current, options.onResendRejected)
        : undefined;
      if (options?.resendEdited && !editedResend) return false;
      const editedProviderTurnId = editedResend?.providerTurnId;
      if (editedResend) {
        current = { ...current, blocks: editedResend.blocks };
      }
      const intent = options?.intent ?? "default";
      if (intent === "orchestrate") {
        try {
          const run = orchestrator.forSession(sessionId);
          if (run && ["active", "paused"].includes(run.status))
            throw new Error(
              "Stop the current orchestration run before preparing another proposal.",
            );
        } catch (error) {
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: error instanceof Error ? error.message : String(error),
          });
          flushHarnessEvents();
          return false;
        }
      }
      const approvedPlan = options?.planBlockId
        ? current.blocks.find(
            (block) =>
              block.id === options.planBlockId && block.role === "plan",
          )
        : undefined;
      if (intent === "build" && !approvedPlan?.text.trim()) return false;
      if (options?.queuedMessageId) {
        const mode =
          options.followUpBehavior === "steer" ? "steer" : "dispatch";
        if (!queuedMessageForSubmit(current, options.queuedMessageId, mode)) {
          return false;
        }
      }
      // Attach the source thread's state to the first send only; the native
      // conversation keeps it after that (fork, L-187, L-188). Saved sidechats
      // also keep a bounded source snapshot for recovery after the parent
      // closes; visible turns remain independent in the sidechat.
      const sidechatContext = sidechatContextForSend(
        current,
        options?.sidechatContextPrepared,
      );
      const sendText = sidechatContext
        ? `${sidechatContext}\n\n---\n\n${text}`
        : text;
      const noteCard =
        options && "noteCard" in options ? options.noteCard : current.noteCard;
      const handoffCard =
        options && "handoffCard" in options
          ? options.handoffCard
          : current.handoffCard;
      if (
        !text.trim() &&
        attachments.length === 0 &&
        !noteCard &&
        !handoffCard
      ) {
        return false;
      }
      if (isPreparingHandoff(current)) return false;
      saveRecentModelChoice(current.harness, current.model);
      const initialWorkCwd = sessionWorkCwd(current);
      const createDraftWorktree =
        !current.worktreeCwd && current.workspaceMode === "worktree";
      const accountProvider = supportsProviderAccounts(current.harness)
        ? current.harness
        : undefined;
      const providerAccountId = accountProvider
        ? (current.providerAccountId ??
          selectedProviderAccountId(accountProvider, current.cwd))
        : undefined;
      if (
        accountProvider &&
        providerAccountId &&
        !providerAccountExists(accountProvider, providerAccountId)
      ) {
        enqueueHarnessEvent(sessionId, {
          type: "session.error",
          message:
            "This conversation uses a removed provider account. Switch accounts from the usage control to start a new conversation.",
        });
        flushHarnessEvents();
        return false;
      }
      const submittedText = intent === "build" ? "Build approved plan" : text;
      const operatorCommand = consumeOperatorCommand(submittedText);
      if (
        operatorCommand.matched &&
        (intent !== "default" ||
          current.orchestrationLeadId ||
          current.inboxAsk ||
          orchestrator.run(sessionId))
      ) {
        enqueueHarnessEvent(sessionId, {
          type: "status",
          text: "Use /operator from a regular session turn, outside an orchestration run.",
        });
        flushHarnessEvents();
        return false;
      }
      // The Mono has app access in every turn, without the command.
      const mono = isMonoSession(sessionId);
      const queuedMonoMessage =
        mono && options?.queuedMessageId
          ? current.queuedMessages?.find(
              (message) => message.id === options.queuedMessageId,
            )
          : undefined;
      const activityAsk = isActivityAskSession(sessionId);
      // Fork (L-403): a Whiteboard sheet's chat reads and draws on its sheet.
      const whiteboardSheet = whiteboardChatSheet(sessionId);
      const operatorAccess =
        operatorCommand.matched ||
        mono ||
        activityAsk ||
        whiteboardSheet !== null ||
        operatorEnabledInThread(current.blocks);
      // Fork (L-437): Tasks mode lends the app CLI for tasks.* only.
      const tasksMode =
        !mono &&
        !activityAsk &&
        whiteboardSheet === null &&
        tasksEnabledInThread(current.blocks);
      // Fork (L-478, L-575): Visual answers only adds instructions; no app access.
      // The default for new chats covers chats a person starts, not agents' own.
      const visualMode: VisualMode =
        activityAsk || whiteboardSheet !== null
          ? "off"
          : visualModeInThread(
              current,
              mono ||
                current.inboxAsk ||
                current.sidechat ||
                current.ephemeral ||
                current.orchestrationLeadId ||
                options?.managed
                ? "off"
                : loadVisualDefault(),
            );
      const visualStart = visualMode !== "off" && !visualThreadStarted(current);
      const monoFirstTurn =
        mono &&
        !current.blocks.some((block) => block.role === "user" && !block.draft);
      const promptText = operatorCommand.matched
        ? operatorCommand.text.trim() ||
          (operatorCommand.whiteboard
            ? "Ask me what I would like drawn on the Whiteboard."
            : operatorCommand.resources
              ? "Ask me what I am looking for in my Resources library."
              : "Explain what you can do in MonoCode with the app CLI.")
        : sendText;
      const rawCommand =
        !operatorCommand.matched &&
        isNativeCommandPrompt(submittedText, current.harness);
      const ciContext = options?.ciRepair?.prompt ?? options?.ciContext;
      const harnessText =
        options?.ciRepair?.prompt ??
        (rawCommand ? submittedText : composeNoteMessage(noteCard, promptText));

      const pendingSwitch = pendingComposerSwitch(current);

      const diagnosticPurpose = mono ? "Mono" : current.sidechat ? "sidechat" : options?.managed ? "automation" : "chat";
      const observeSubmission = (identity: string, state: string): void => {
        recordTrace({ ...sessionContext({ ...current, sessionId, providerAccountId }, current.harness, diagnosticPurpose,
          { submissionId: identity, turnId: identity }), authorship: options?.managed ? "automation" : "user" }, "submission", identity,
          { source: "accepted MonoCode submission", state });
      };

      // A Mono accepts consecutive messages before its provider is connected.
      // The pending head is delivered once ready; later messages cannot overtake it.
      if (
        mono &&
        !options?.queuedMessageId &&
        (current.busy || current.queuedMessages?.length)
      ) {
        const queuedSubmissionId = crypto.randomUUID();
        const next = sessionsRef.current.map((session) =>
          session.id === sessionId
            ? enqueueMonoMessage(
                {
                  ...session,
                  inboxCard: rawCommand ? session.inboxCard : undefined,
                  noteCard: rawCommand ? session.noteCard : undefined,
                  handoffCard: rawCommand ? session.handoffCard : undefined,
                },
                {
                  id: queuedSubmissionId,
                  text,
                  attachments,
                  noteCard,
                  handoffCard,
                  intent,
                },
                rawCommand ? undefined : userTurnCards(noteCard),
              )
            : session,
        );
        sessionsRef.current = next;
        setSessions(next);
        observeSubmission(queuedSubmissionId, "queued");
        dismissNoticesForContinuedSession(sessionId);
        return true;
      }

      if (mono && current.busy && options?.queuedMessageId) {
        const message = current.queuedMessages?.find(
          (entry) => entry.id === options.queuedMessageId,
        );
        if (
          !message ||
          !canSteerQueuedHead(current) ||
          !canSteerSession(current) ||
          operatorCommand.matched
        )
          return false;
        const gen = turnGen.current.get(sessionId);
        const change = (update: (session: Session) => Session) => {
          const next = sessionsRef.current.map((session) =>
            session.id === sessionId ? update(session) : session,
          );
          sessionsRef.current = next;
          setSessions(next);
        };
        return deliverQueuedFollowUp({
          message,
          current: () =>
            sessionsRef.current.find((session) => session.id === sessionId),
          isCurrentTurn: () => turnGen.current.get(sessionId) === gen,
          prepare: async () => {
            const latest = sessionsRef.current.find(
              (session) => session.id === sessionId,
            );
            if (latest) await upsertSession(latest);
            return {
              attachments: await prepareAttachments(attachments),
              text: await preparePrompt(
                harnessText,
                {
                  harness: current.harness,
                  sessionId,
                  cwd: initialWorkCwd,
                },
                { claudeLoadsSkills: isInteractiveClaudeSession(current) },
              ),
            };
          },
          steer: (prepared) =>
            steerHarnessTurn({
              harness: current.harness,
              sessionId,
              cwd: initialWorkCwd,
              model: current.model,
              modelSettings: current.modelSettings,
              text: inboxAskPrompt(
                rawCommand ? undefined : current.inboxAsk,
                prepared.text,
              ),
              attachments: prepared.attachments,
              diagnostic: { submissionId: message.id, purpose: diagnosticPurpose },
            }),
          delivered: () => {
            change((session) =>
              acknowledgeMonoMessage(session, message, {
                mode: "follow-up",
                text: submittedText,
                attachments: displayAttachments(attachments),
                cards: userTurnCards(noteCard),
              }),
            );
            flushHarnessEvents();
          },
          deferred: () =>
            change((session) => ({ ...session, turnReady: false })),
          failed: (error) =>
            change((session) => ({
              ...session,
              queueStatus: "paused",
              queuedMessages: session.queuedMessages?.map((entry) =>
                entry.id === message.id ? { ...entry, error } : entry,
              ),
            })),
        });
      }

      if (
        (current.busy || isInteractiveClaudeWorkingElsewhere(current)) &&
        !pendingSwitch
      ) {
        if (
          operatorCommand.matched &&
          options?.queuedMessageId &&
          options.followUpBehavior === "steer"
        ) {
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: "/operator starts a new turn after the current turn finishes.",
          });
          flushHarnessEvents();
          return false;
        }
        const steerable =
          isLiveHarness(current.harness) && canSteerSession(current);
        const followUpBehavior =
          current.worktreePreparing ||
          intent === "plan" ||
          intent === "orchestrate" ||
          operatorCommand.matched ||
          // Interactive Claude rejects steers, which would fail the running
          // turn, so its follow-ups always wait in the queue (fork, L-100).
          isInteractiveClaudeSession(current)
            ? "queue"
            : // The agent has yielded and only background work is left, which
              // may never end (a dev server). Queuing would park the message
              // behind it, so hand it to the agent now.
              current.backgroundTasks?.length
              ? "steer"
              : // Messaging a Mono mid-reply is like texting a friend twice:
                // it reads the new message now, or right after if it can't.
                mono
                ? steerable
                  ? "steer"
                  : "queue"
                : (options?.followUpBehavior ?? loadFollowUpBehavior());
        if (followUpBehavior === "queue") {
          // Steer or Resume on a queued message that still has to wait leaves
          // it where it is instead of queueing a copy (L-186).
          if (
            options?.queuedMessageId &&
            current.queuedMessages?.some(
              (entry) => entry.id === options.queuedMessageId,
            )
          )
            return true;
          // An app request's ID, so a retried request finds it queued.
          const queuedSubmissionId =
            options?.appRequestId ?? crypto.randomUUID();
          const sendNow =
            isInteractiveClaudeSession(current) &&
            options?.followUpBehavior === "steer" &&
            !options.queuedMessageId &&
            !options.appRequestId &&
            !current.worktreePreparing &&
            intent !== "plan" &&
            intent !== "orchestrate" &&
            !operatorCommand.matched;
          const queue = (prev: Session[]): Session[] =>
            prev.map((s) =>
              s.id === sessionId
                ? appendQueuedMessage(
                    {
                      ...s,
                    ...(current.sidechat
                      ? { sidechat: current.sidechat }
                      : {}),
                      inboxCard: rawCommand ? s.inboxCard : undefined,
                      noteCard: rawCommand ? s.noteCard : undefined,
                      handoffCard: rawCommand ? s.handoffCard : undefined,
                    },
                    {
                      id: queuedSubmissionId,
                      text,
                      attachments,
                      noteCard,
                      handoffCard,
                      intent,
                    },
                  )
                : s,
            );
          if (sendNow) {
            const queued = queue(sessionsRef.current);
            sessionsRef.current = queued;
            setSessions(queued);
          } else setSessions(queue);
          observeSubmission(queuedSubmissionId, "queued");
          dismissNoticesForContinuedSession(sessionId);
          if (sendNow) {
            // A permission or question dialog is open: stopping now would
            // throw away the answer it waits for, so the message waits.
            if (sessionNeedsInput(current)) {
              enqueueHarnessEvent(sessionId, {
                type: "status",
                text: "Claude is waiting for your answer. Your message is queued and sends after this turn.",
              });
              flushHarnessEvents();
            } else sendQueuedNowRef.current?.(sessionId, queuedSubmissionId);
          }
          return true;
        }
        if (!steerable) {
          // Harnesses that cannot steer (fx) used to drop the message on the
          // floor here, so a follow-up sent mid-turn just vanished. Say so.
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: `${current.harness} cannot take a follow-up mid-turn — wait for this turn to finish, or stop it first.`,
          });
          flushHarnessEvents();
          return false;
        }
        dismissNoticesForContinuedSession(sessionId);
        const visible = displayAttachments(attachments);
        const cards = userTurnCards(noteCard);
        const nextSessions = sessionsRef.current.map((s) => {
          if (s.id !== sessionId) return s;
          let next: Session = {
            ...s,
            ...(current.sidechat ? { sidechat: current.sidechat } : {}),
            inboxCard: rawCommand ? s.inboxCard : undefined,
            noteCard: rawCommand ? s.noteCard : undefined,
            handoffCard: rawCommand ? s.handoffCard : undefined,
          };
          if (options?.queuedMessageId) {
            next = dequeueQueuedMessage(next, options.queuedMessageId);
          }
          return appendSteerUser(next, submittedText, visible, {
            ...cards,
            ...(options?.appRequestId
              ? { appRequestId: options.appRequestId }
              : {}),
          });
        });
        sessionsRef.current = nextSessions;
        setSessions(nextSessions);
        const steeringSubmissionId = options?.queuedMessageId ?? nextSubmissionIdentity();
        observeSubmission(steeringSubmissionId, "steering");
        void (async () => {
          try {
            const prepared = await prepareAttachments(attachments);
            const prompt = await preparePrompt(
              harnessText,
              {
                harness: current.harness,
                sessionId,
                cwd: initialWorkCwd,
              },
              { claudeLoadsSkills: isInteractiveClaudeSession(current) },
            );
            await steerHarnessTurn({
              harness: current.harness,
              sessionId,
              cwd: initialWorkCwd,
              model: current.model,
              modelSettings: current.modelSettings,
              text: inboxAskPrompt(
                rawCommand ? undefined : current.inboxAsk,
                prompt,
              ),
              attachments: prepared,
              diagnostic: { submissionId: steeringSubmissionId, purpose: diagnosticPurpose },
            });
          } catch (error: unknown) {
            const message =
              error instanceof Error
                ? error.message
                : `${current.harness} could not steer the active turn`;
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message,
            });
            flushHarnessEvents();
          }
        })();
        return true;
      }

      if (
        !options?.projectLocationReady &&
        looksLikeProject(current.cwd) &&
        !current.worktreeCwd
      ) {
        const key = pathKey(current.cwd);
        let sync = projectLocationSyncs.current.get(key);
        if (!sync) {
          sync = synchronizeProjectLocation(current.cwd);
          projectLocationSyncs.current.set(key, sync);
          void sync.then(
            () => projectLocationSyncs.current.delete(key),
            () => projectLocationSyncs.current.delete(key),
          );
        }
        return submitAfterProjectSync({
          cwd: current.cwd,
          sync,
          applyLocationChange: applyProjectLocationChange,
          submit: async () => {
            const accepted = await submitAfterProjectSyncRef.current(
              sessionId,
              text,
              attachments,
              { ...options, projectLocationReady: true },
            );
            if (!accepted) {
              editedResend?.reject();
              options?.onSettled?.({
                status: "failed",
                text: "",
                error:
                  "The chat became unavailable before the request could start. Try again when it is ready.",
              });
            }
            return accepted;
          },
          onError: (error: unknown) => {
            const message =
              error instanceof Error
                ? error.message
                : "The project folder could not be opened.";
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message,
            });
            flushHarnessEvents();
            editedResend?.reject();
            options?.onSettled?.({
              status: "failed",
              text: "",
              error: message,
            });
          },
        });
      }

      // A Mono's chat never ends, but the provider session behind it does:
      // once it fills most of the model's context window, this turn starts
      // a fresh one, briefed on where the conversation was.
      const monoRotationReason =
        mono && !pendingSwitch && !editedResend
          ? rotationReason(current)
          : undefined;
      const monoRotation = monoRotationReason
        ? planRotation(
            current.blocks,
            loadMonoRotation(sessionId),
            monoRotationReason,
            Date.now(),
          )
        : undefined;

      const gen = (turnGen.current.get(sessionId) ?? 0) + 1;
      turnGen.current.set(sessionId, gen);
      const diagnosticSubmissionId = options?.queuedMessageId ?? nextSubmissionIdentity();
      observeSubmission(diagnosticSubmissionId, "dispatching");
      const proposalId =
        intent === "orchestrate" ? crypto.randomUUID() : undefined;
      let proposalDraft: OrchestrationProposal | undefined = proposalId
        ? {
            version: 1,
            leadId: sessionId,
            cwd: current.cwd,
            checkoutCwd: initialWorkCwd,
            request: harnessText,
            author: {
              harness: current.harness,
              model: current.model,
              name: resolveModel(current.harness, current.model).name,
            },
            settings: { choices: [], maxWorkers: 2 },
            status: "planning",
            title: "Orchestration plan",
            summary: "",
            tasks: [],
          }
        : undefined;
      // A resent first message keeps the title it already gave the chat.
      const isFirstTurn = current.blocks.length === 0 && !resendBlockId;
      const placeholderTitle =
        canReplaceSessionTitle(
          current.title,
          current.harness,
          HARNESS_LABEL[current.harness],
        ) || !!draftBlock;
      const titleSeed =
        isFirstTurn &&
        !current.inboxCard &&
        !current.noteCard &&
        placeholderTitle
          ? titleFromPrompt(
              operatorCommand.matched ? promptText : submittedText,
              current.harness,
              attachments,
            )
          : current.title;
      const visible = displayAttachments(attachments);
      const card =
        options?.secondOpinion ??
        (handoffCard ? handoffTurnCard(handoffCard) : undefined);
      const visibleText = operatorCommand.matched
        ? promptText
        : card?.kind === "handoff"
          ? submittedText
          : card
            ? SECOND_OPINION_TITLE
            : submittedText;
      const cards = {
        ...(rawCommand ? undefined : userTurnCards(noteCard, card)),
        ...(ciContext ? { ciContext } : {}),
        ...(operatorCommand.matched ? { monocode: true } : {}),
        // Fork (L-575): the chat keeps the mode it started with.
        ...(visualStart ? { visuals: visualMode } : {}),
        ...(intent === "plan" || intent === "orchestrate" ? { intent } : {}),
        ...(options?.appRequestId
          ? { appRequestId: options.appRequestId }
          : {}),
        // The orchestrator writes these turns, not the user; hide them.
        ...(options?.managed || options?.monoSessionCompletion
          ? { internal: true }
          : {}),
        ...(options?.monoSessionCompletion
          ? { monoSessionCompletion: options.monoSessionCompletion }
          : {}),
      };
      const live = isLiveHarness(current.harness);
      const queuedHandoff =
        live && !pendingSwitch ? pendingHandoff(current) : null;

      if (pendingSwitch && current.busy) {
        void cancelHarnessTurn(pendingSwitch.from, sessionId);
      }

      dismissNoticesForContinuedSession(sessionId);
      const commitSubmittedTurn = () => {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== sessionId) return s;
            const draftRemoved = draftBlock
              ? {
                  ...s,
                  blocks: s.blocks.filter(
                    (block) => block.id !== draftBlock.id,
                  ),
                }
              : resendBlockId
                ? { ...s, blocks: withoutFailedTurn(s.blocks, resendBlockId) }
                : s;
            // A resend sends its own cards, never the composer's current ones.
            const keepCards =
              rawCommand || !!options?.ciRepair || !!resendBlockId;
            const selected = options?.buildTarget
              ? withPlanBuildTarget(draftRemoved, options.buildTarget)
              : draftRemoved;
            const titled = isFirstTurn ? titleSeed : selected.title;
            let next: Session = {
              ...selected,
              ...(current.sidechat ? { sidechat: current.sidechat } : {}),
              providerAccountId,
              usageLimit: undefined,
              worktreePreparing: createDraftWorktree
                ? true
                : selected.worktreePreparing,
              inboxCard: keepCards ? s.inboxCard : undefined,
              noteCard: keepCards ? s.noteCard : undefined,
              handoffCard: keepCards ? s.handoffCard : undefined,
            };
            if (editedResend) {
              next = editedResend.replace(next);
            }
            if (approvedPlan && intent === "build") {
              next = {
                ...next,
                blocks: next.blocks.map((block) =>
                  block.id === approvedPlan.id && block.role === "plan"
                    ? {
                        ...block,
                        plan: {
                          ...(block.plan ?? { status: "ready" as const }),
                          status: "building" as const,
                          approvedText: block.text,
                        },
                      }
                    : block,
                ),
              };
            }
            if (options?.queuedMessageId) {
              next = dequeueQueuedMessage(next, options.queuedMessageId);
            }
            if (!live) {
              return {
                ...next,
                title: titled,
                pendingSwitch: undefined,
                busy: false,
                blocks: [
                  ...next.blocks,
                  ...(queuedMonoMessage?.blockId
                    ? []
                    : [
                        {
                          id: crypto.randomUUID(),
                          role: "user",
                          text: visibleText,
                          ...(visible.length > 0
                            ? { attachments: visible }
                            : {}),
                          ...cards,
                        } as Block,
                      ]),
                  {
                    id: crypto.randomUUID(),
                    role: "system",
                    text: `${next.harness} is not connected yet — install and sign in to that provider, then retry.`,
                    notice: "error",
                  },
                ],
              };
            }
            if (pendingSwitch) {
              const sealed = stopStreaming({
                ...next,
                title: titled,
                pendingSwitch: undefined,
              });
              const prepared = appendPreparingHandoff(
                sealed,
                pendingSwitch.from,
                next.harness,
              );
              return queuedMonoMessage
                ? acknowledgeMonoMessage(prepared, queuedMonoMessage, {
                    mode: "new-turn",
                    text: visibleText,
                    attachments: visible,
                    cards,
                  })
                : appendUser(prepared, visibleText, visible, cards);
            }
            return queuedMonoMessage
              ? acknowledgeMonoMessage(
                  { ...next, title: titled },
                  queuedMonoMessage,
                  {
                    mode: "new-turn",
                    text: visibleText,
                    attachments: visible,
                    cards,
                  },
                )
              : appendUser(
                  { ...next, title: titled },
                  visibleText,
                  visible,
                  cards,
                );
          }),
        );
      };
      if (!options?.resendEdited) {
        flushSync(commitSubmittedTurn);
      }

      const launchTitleGeneration = (workCwd: string) => {
        if (
          (current.harness === "claude" &&
            current.modelSettings?.claudeExecution === "interactive") ||
          !live ||
          !shouldGenerateSessionTitle(
            isFirstTurn,
            placeholderTitle,
            options?.refreshTitle,
          )
        ) {
          return;
        }
        const titleMessage =
          withoutSharedNotes(harnessText) || attachments.map((file) => file.name).join(", ");
        void generateHelperTitle({
          chatHarness: current.harness,
          sessionId,
          cwd: workCwd,
          message: titleMessage,
          providerAccountId,
        })
          .then(async (generated) => {
            if (
              options?.refreshTitle &&
              !isFirstTurn &&
              turnGen.current.get(sessionId) !== gen
            ) {
              return;
            }
            const linkedWorkItem = await resolveLinkedWorkItem(
              titleMessage,
              workCwd,
              generated?.workItem ?? null,
            );
            if (!generated && !linkedWorkItem) return;
            setSessions((prev) =>
              prev.map((s) => {
                if (s.id !== sessionId) return s;
                let next = s;
                if (
                  generated &&
                  (options?.refreshTitle ||
                    canReplaceSessionTitle(s.title, s.harness, titleSeed))
                ) {
                  next = {
                    ...next,
                    title: formatSessionTitle(s.harness, generated.title),
                  };
                }
                if (linkedWorkItem && !next.linkedWorkItem) {
                  next = { ...next, linkedWorkItem };
                }
                return next;
              }),
            );
          })
          .catch(() => undefined);
      };

      if (!live) {
        if (pendingSwitch) {
          void forgetHarnessSession(pendingSwitch.from, sessionId);
        }
        editedResend?.reject();
        options?.onSettled?.({
          status: "failed",
          text: "",
          error: "Harness is not connected",
        });
        return true;
      }
      if (editedResend && canRewindHarnessLastTurn(current.harness)) {
        editedResends.start(sessionId);
        const locked = sessionsRef.current.map((session) =>
          session.id === sessionId ? { ...session, busy: true } : session,
        );
        sessionsRef.current = locked;
        syncDockBadge(locked);
        setSessions(locked);
      }

      if (proposalId && proposalDraft) {
        const draft = proposalDraft;
        setSessions((prev) =>
          prev.map((session) =>
            session.id === sessionId
              ? {
                  ...session,
                  blocks: [...session.blocks, proposalBlock(proposalId, draft)],
                }
              : session,
          ),
        );
      }

      let controlOutcome: ControlOutcome = {
        status: "failed",
        text: "",
        error: "Turn did not complete",
      };
      let controlText = "";
      let proposalText = "";
      let nativeProposalText = "";
      let completedProposal: OrchestrationProposal | undefined;
      void (async () => {
        let workCwd = initialWorkCwd;
        if (createDraftWorktree) {
          const tree = await createWorktree(
            current.cwd,
            temporaryWorktreeBranchName(),
            current.worktreeBase || "HEAD",
            false,
          );
          workCwd = tree.path;
          workspacePins.current.set(sessionId, currentWorkspace(current.cwd));
          if (proposalDraft)
            proposalDraft = { ...proposalDraft, checkoutCwd: tree.path };
          setSessions((prev) =>
            prev.map((session) =>
              session.id === sessionId
                ? {
                    ...session,
                    worktreeCwd: tree.path,
                    branch: tree.branch ?? undefined,
                    workspaceMode: undefined,
                    worktreeBase: undefined,
                    worktreePreparing: undefined,
                  }
                : session,
            ),
          );
          notifyReviewChanged(sessionId);

          const branchMessage =
            withoutSharedNotes(harnessText) || attachments.map((file) => file.name).join(", ");
          const branchName = current.harness === "claude" && current.modelSettings?.claudeExecution === "interactive"
            ? Promise.resolve(null)
            : generateHarnessBranchName(
            pickTextHarness(current.harness),
            workCwd,
            branchMessage,
          );
          void branchName
            .then(async (fragment) => {
              const branch = fragment ? namedWorktreeBranch(fragment) : null;
              if (!branch) return;
              const renamed = await renameWorktreeBranch(
                current.cwd,
                tree.path,
                branch,
              );
              setSessions((prev) =>
                prev.map((session) =>
                  session.id === sessionId &&
                  pathKey(sessionWorkCwd(session)) === pathKey(tree.path)
                    ? { ...session, branch: renamed.branch ?? undefined }
                    : session,
                ),
              );
            })
            .catch(() => undefined);
        }
        launchTitleGeneration(workCwd);
        if (turnGen.current.get(sessionId) !== gen) return;
        if (proposalDraft && proposalId) {
          const settings = await discoverOrchestrationSettings();
          if (turnGen.current.get(sessionId) !== gen) return;
          proposalDraft = { ...proposalDraft, settings };
          const discovering = proposalDraft;
          setSessions((prev) =>
            prev.map((session) =>
              session.id === sessionId
                ? withOrchestrationProposal(session, proposalId, discovering)
                : session,
            ),
          );
        }
        // Continue mode: a message sent before the card is ready waits for it here.
        const continueJob =
          handoffCard?.kind === "continue" && handoffCard.jobId
            ? continueJobs.current.get(handoffCard.jobId)
            : undefined;
        const continueBrief = continueJob ? await continueJob.promise : undefined;
        if (handoffCard?.jobId) continueJobs.current.delete(handoffCard.jobId);
        if (turnGen.current.get(sessionId) !== gen) return;
        let wrap: {
          from: HarnessId;
          to: HarnessId;
          text: string;
          continued?: boolean;
        } | null = handoffCard
          ? {
              from: handoffCard.from,
              to: current.harness,
              text: continueBrief ?? handoffCard.brief,
              ...(handoffCard.kind === "continue" ? { continued: true } : {}),
            }
          : queuedHandoff;
        if (pendingSwitch) {
          let agentText = "";
          if (
            shouldAskOutgoingAgent(current) &&
            isLiveHarness(pendingSwitch.from)
          ) {
            try {
              agentText = await requestOutgoingHandoff({
                harness: pendingSwitch.from,
                sessionId,
                cwd: sessionWorkCwd(current),
                model: pendingSwitch.fromModel,
                modelSettings: pendingSwitch.fromSettings,
                providerAccountId: pendingSwitch.fromProviderAccountId,
                userRequest: text,
              });
            } catch {
              agentText = "";
            }
          }
          if (turnGen.current.get(sessionId) !== gen) return;
          const latest = sessionsRef.current.find((s) => s.id === sessionId);
          const brief = chooseHandoffBrief(agentText, latest ?? current, text);
          await forgetHarnessSession(pendingSwitch.from, sessionId);
          if (turnGen.current.get(sessionId) !== gen) return;
          wrap = { from: pendingSwitch.from, to: current.harness, text: brief };
        }

        const revealHandoff = (brief: string) => {
          setSessions((prev) =>
            prev.map((s) => {
              if (s.id !== sessionId || !isPreparingHandoff(s)) return s;
              return { ...completeHandoff(s, brief), busy: true };
            }),
          );
        };

        const planEventKey = planTurnKey(gen);
        let nativePlanSeen = false;
        let providerFailureSeen = false;
        const routePlanEvent = (event: HarnessEvent): HarnessEvent | null => {
          if (event.type === "session.error") providerFailureSeen = true;
          if (proposalDraft) {
            if (event.type === "message.delta") {
              proposalText = (proposalText + event.text).slice(-200_000);
              return null;
            }
            // The raw proposal is parsed, not shown (L-554).
            if (event.type === "message.preview") return null;
            if (event.type === "message.completed") {
              proposalText += "\n";
              return null;
            }
            if (event.type === "plan") {
              nativeProposalText = event.append
                ? nativeProposalText + event.text
                : event.text;
              return null;
            }
          }
          if (intent !== "plan") return event;
          if (event.type === "plan") {
            nativePlanSeen = true;
            return {
              ...event,
              key: planEventKey,
            };
          }
          return event;
        };

        const pendingEditedEvents: HarnessEvent[] = [];
        const applyTurnEvent = (event: HarnessEvent) => {
          orchestrator.observe(sessionId, event);
          if (options?.onSettled && event.type === "message.delta")
            controlText = (controlText + event.text).slice(-20_000);
          if (options?.onSettled && event.type === "message.completed")
            controlText += "\n";
          if (event.type === "session.error")
            controlOutcome.error = event.message;
          if (
            wrap &&
            (event.type === "session.started" ||
              event.type === "session.providerBound")
          ) {
            revealHandoff(wrap.text);
          }
          nudgeOpenEditors(event, workCwd);
          if (!orchestrator.forSession(sessionId))
            trackSessionEdits(sessionId, workCwd, event);
          const routed = routePlanEvent(event);
          if (routed) enqueueHarnessEvent(sessionId, routed);
        };
        const routeTurnEvent = (event: HarnessEvent) => {
          if (turnGen.current.get(sessionId) !== gen) return;
          if (editedResend && !editedResend.isAccepted()) {
            pendingEditedEvents.push(event);
            return;
          }
          applyTurnEvent(event);
        };
        const acceptEditedResend = () => {
          if (!editedResend || editedResend.isAccepted()) return;
          flushSync(commitSubmittedTurn);
          editedResend.markAccepted();
          for (const event of pendingEditedEvents) applyTurnEvent(event);
          pendingEditedEvents.length = 0;
        };
        const recoverEditedResend = () => {
          if (!editedResend || editedResend.isAccepted()) return;
          pendingEditedEvents.length = 0;
          const previous = sessionsRef.current.find(
            (session) => session.id === sessionId,
          );
          const recovered = previous
            ? editedResend.recoverAfterFailure(previous)
            : undefined;
          flushSync(() => {
            setSessions((prev) =>
              prev.map((session) =>
                session.id === sessionId && recovered ? recovered : session,
              ),
            );
          });
        };

        const checkpointTurnId =
          !current.inboxAsk && !orchestrator.forSession(sessionId)
            ? await beginSessionTurn(
                sessionId,
                workCwd,
                sessionEditPaths(current.blocks),
              )
            : undefined;
        if (turnGen.current.get(sessionId) !== gen) {
          if (checkpointTurnId) {
            await finishSessionTurn(sessionId, workCwd, {
              turnId: checkpointTurnId,
            });
          }
          return;
        }
        let buildSucceeded = false;
        let visualTurn: { sent: string | null; told: boolean } | null = null;
        let preserveProviderForAttention = false;
        try {
          const prepared = await prepareAttachments(attachments);
          const prompt =
            intent === "build" && approvedPlan
              ? buildPlanPrompt(approvedPlan.text)
              : current.researchOnly
                ? // Fork (L-583): a stranger's text must not pull in files, notes or skills.
                  harnessText
                : await preparePrompt(
                    harnessText,
                    {
                      harness: current.harness,
                      sessionId,
                      cwd: sessionWorkCwd(current),
                    },
                    { claudeLoadsSkills: isInteractiveClaudeSession(current) },
                  );
          const turnPrompt = proposalDraft
            ? options?.orchestrationRetry?.response
              ? orchestrationRepairPrompt({
                  ...proposalDraft,
                  error: options.orchestrationRetry.error,
                  response: options.orchestrationRetry.response,
                })
              : orchestrationPlanningPrompt(
                  prompt,
                  proposalDraft.settings,
                  proposalDraft.checkoutCwd ?? proposalDraft.cwd,
                )
            : intent === "plan" && !rawCommand
              ? planTurnPrompt(prompt)
              : prompt;
          const earlier = queuedHandoff
            ? userMessagesAfterHandoff(current)
            : [];
          if (editedResend && canRewindHarnessLastTurn(current.harness)) {
            try {
              await rewindHarnessLastTurn(
                await prepareNativeInput(current.harness, {
                harness: current.harness,
                sessionId,
                cwd: sessionWorkCwd(current),
                model: current.model,
                modelSettings: current.modelSettings,
                providerAccountId,
                runtimeMode: current.runtimeMode,
                ephemeral: current.ephemeral === true,
                codexStore: mono ? "mono" : undefined,
                controlsAgents: operatorAccess ||
                  orchestrator.run(sessionId)?.status === "active",
                leadsAgents: orchestrator.run(sessionId)?.status === "active",
                ...(editedProviderTurnId
                  ? { providerTurnId: editedProviderTurnId }
                  : {}),
                onEvent: (event) => {
                  if (
                    event.type === "remoteControl.changed" ||
                    event.type.startsWith("externalTurn.")
                  ) {
                    routeRemoteControlEvent(sessionId, event);
                    return;
                  }
                  // Fork (L-489): which tasks run in the background belongs to the chat,
                  // not to one turn. A newer (even failed) send must not drop it.
                  if (outlivesTurn(event)) {
                    enqueueHarnessEvent(sessionId, event);
                    return;
                  }
                  if (turnGen.current.get(sessionId) !== gen) return;
                  enqueueHarnessEvent(sessionId, event);
                },
              }),
              );
            } catch (error) {
              flushHarnessEvents();
              editedResend.reject();
              throw error;
            }
            editedResend.markProviderRewound();
            flushHarnessEvents();
            if (turnGen.current.get(sessionId) !== gen) {
              const latest = sessionsRef.current.find(
                (session) => session.id === sessionId,
              );
              if (
                !latest ||
                (!latest.busy &&
                  latest.providerSessionId === current.providerSessionId)
              ) {
                await forgetHarnessSession(current.harness, sessionId);
                if (latest) {
                  setSessions((prev) =>
                    prev.map((session) =>
                      session.id === sessionId &&
                      session.providerSessionId === current.providerSessionId
                        ? { ...session, providerSessionId: undefined }
                        : session,
                    ),
                  );
                }
              }
              recoverEditedResend();
              return;
            }
          }
          const sendTurn = async (
            text: string,
            turnAttachments = prepared,
            fork?: NativeForkRequest,
            onSummaryBinding?: (id: string) => void,
          ) => {
            const nativeInput: Parameters<typeof sendHarnessTurn>[0] =
              await prepareNativeInput(current.harness, {
                diagnostic: { submissionId: diagnosticSubmissionId, turnId: diagnosticSubmissionId, purpose: diagnosticPurpose },
                ...(fork ? { fork } : {}),
                harness: current.harness,
                sessionId,
                cwd: sessionWorkCwd(current),
                model: current.model,
                modelSettings: current.modelSettings,
                providerAccountId,
                runtimeMode: current.runtimeMode,
                researchOnly: current.researchOnly,
                ephemeral: current.ephemeral === true,
                codexStore: mono ? "mono" : undefined,
                intent: intent === "orchestrate" ? "plan" : intent,
                // A /operator user turn enables app access for this thread;
                // orchestration leads retain their separate control access.
                controlsAgents:
                  operatorAccess ||
                  orchestrator.run(sessionId)?.status === "active",
                leadsAgents: orchestrator.run(sessionId)?.status === "active",
                appAccess: operatorAccess || tasksMode,
                text,
                attachments: turnAttachments,
                ...(editedResend ? { onAccepted: acceptEditedResend } : {}),
                humanAuthored: !options?.managed,
                onEvent: (event) => {
                  if (
                    event.type === "remoteControl.changed" ||
                    event.type.startsWith("externalTurn.")
                  ) {
                    routeRemoteControlEvent(sessionId, event);
                    return;
                  }
                  // Fork (L-489): which tasks run in the background belongs to the chat,
                  // not to one turn. A newer (even failed) send must not drop it.
                  if (outlivesTurn(event)) {
                    enqueueHarnessEvent(sessionId, event);
                    return;
                  }
                  if (
                    event.type === "session.providerBound" &&
                    onSummaryBinding
                  ) {
                    if (turnGen.current.get(sessionId) === gen)
                      onSummaryBinding(event.providerSessionId);
                  } else routeTurnEvent(event);
                },
              });
            if (turnGen.current.get(sessionId) !== gen) return;
            if (mono && current.harness === "codex") {
              const threadId =
                nativeInput.nativeResume?.providerSessionId ??
                current.providerSessionId;
              if (threadId) {
                await migrateMonoCodexSession({
                  sessionId,
                  threadId,
                  cwd: sessionWorkCwd(current),
                  providerAccountId,
                });
                if (turnGen.current.get(sessionId) !== gen) return;
              }
            }
            // Source validation may read files asynchronously. Stop must still
            // cancel this send if it arrived while native identity was checked.
            if (turnGen.current.get(sessionId) !== gen) return;
            const resumedInput: HarnessSessionInput = nativeInput;
            // A genuinely new local Claude chat takes the saved default once,
            // before its first send; resumed/discovered chats keep their intent.
            if (
              current.harness === "claude" &&
              current.modelSettings?.claudeExecution !== "interactive" &&
              !resumedInput.nativeResume &&
              !current.providerSessionId &&
              !remoteControlInitialized.current.has(sessionId)
            ) {
              remoteControlInitialized.current.add(sessionId);
              initializeNewClaudeRemoteControlPreference({
                id: sessionId,
                harness: "claude",
                title: current.title,
              });
              setRemoteControlDesired(loadRemoteControlSessions());
            }
            return sendHarnessTurn(nativeInput);
          };
          let sendText = orchestrator.prompt(
            sessionId,
            inboxAskPrompt(
              rawCommand ? undefined : current.inboxAsk,
              wrap && !rawCommand
                ? (wrap.continued ? wrapContinuePrompt : wrapHandoffPrompt)(
                    wrap.text,
                    wrap.from,
                    turnPrompt.trim() || CONTINUE_PROMPT,
                    earlier,
                  )
                : turnPrompt,
            ),
          );
          const canPrefixBranch =
            !wrap && !current.inboxAsk && sendText === turnPrompt;
          if (monoRotation) {
            if (turnGen.current.get(sessionId) !== gen) return;
            if (current.harness === "codex" && current.providerSessionId) {
              await migrateMonoCodexSession({
                sessionId,
                threadId: current.providerSessionId,
                cwd: sessionWorkCwd(current),
                providerAccountId,
              });
            }
            if (turnGen.current.get(sessionId) !== gen) return;
            await forgetHarnessSession(current.harness, sessionId);
            if (turnGen.current.get(sessionId) !== gen) return;
            const fresh = (session: Session) =>
              session.id === sessionId
                ? {
                    ...session,
                    providerSessionId: undefined,
                    context: undefined,
                  }
                : session;
            current = fresh(current);
            sessionsRef.current = sessionsRef.current.map(fresh);
            setSessions((prev) => prev.map(fresh));
            saveMonoRotation(sessionId, monoRotation.rotation);
          }
          // The agent's soul and memory live in its folder. A native session
          // is handed them once, and memory again only when it changes.
          const monoRecord = mono ? monoForSession(sessionId) : undefined;
          const agentLook = monoRecord ? monoLook(monoRecord) : undefined;
          const agentFiles = monoRecord
            ? await loadMonoFiles(monoRecord.id).catch(() => undefined)
            : undefined;
          // Who it is counts as part of its soul: a rename or a change to its
          // projects is handed over too, and so is a change to the fixed rules.
          const handedFiles = agentFiles &&
            agentLook && {
              ...agentFiles,
              soulHash: `${agentFiles.soulHash}:${agentLook.name}:${agentLook.projects
                .map((project) => project.path)
                .join("|")}:${MONO_PROMPT_VERSION}`,
            };
          const agentPlan = handedFiles
            ? planAgentContext(
                sessionId,
                current.providerSessionId,
                handedFiles,
              )
            : undefined;
          const handAgent = agentPlan ? agentPlan.soul : monoFirstTurn;
          // What the app adds to the user's message rather than them.
          const appContext: string[] = [];
          if (monoRotation) {
            appContext.push(monoRotation.brief(sessionId));
          }
          // Habit posts land in the chat outside any turn, so the Mono's
          // session has not seen them; the next message carries them once.
          const habitPosts = mono ? unseenHabitPosts(current.blocks) : [];
          if (habitPosts.length) {
            appContext.push(habitPostsContext(habitPosts));
          }
          if (
            agentFiles &&
            agentLook &&
            agentPlan &&
            (agentPlan.soul || agentPlan.memory)
          ) {
            appContext.push(monoContext(agentLook, agentFiles, agentPlan));
          }
          if (activityAsk) {
            const cli = `${shellPath(await invoke<string>("app_cli_path"))} app`;
            appContext.push(
              activityAskContext(cli, new Date(), tzOffsetMinutes()),
            );
          } else if (whiteboardSheet) {
            const cli = `${shellPath(await invoke<string>("app_cli_path"))} app`;
            appContext.push(whiteboardSheetChatContext(cli, whiteboardSheet));
          } else if (operatorCommand.matched || handAgent) {
            const cli = `${shellPath(await invoke<string>("app_cli_path"))} app`;
            appContext.push(
              `<monocode_app>\n${handAgent ? "App access is always enabled in this thread, limited to your assigned projects." : "The user's Operator command enables app access in this thread, including later turns without the command."} You can start session tabs or split session panes right or down, list and create project worktrees, choose a new session's checkout, read, continue, stop, archive or delete other in-scope project sessions, save unsent drafts, organize session folders, read or write saved notes and Tasks, search, read and save items in the user's Resources library (resources.*), and draw diagrams on the Whiteboard (whiteboard.draw) through the local CLI. Use the supported CLI/API to create, submit and track sessions. Never insert or edit MonoCode internal SQLite database rows: that bypasses live agents, request receipts and the Session Manager run ledger, and stored assistant text is not proof a worker ran. Session Manager supports prepared Todos with session_manager.list/read/write/delete/start, plus run-scoped remove/clear of done and stopped cards (both shown in the Done column). Saving a Todo does not launch an agent; start it explicitly. Todos preserve project, provider/model/settings/effort, permissions, prompt, files/images, and workspace/base. Operator can manage Todos across local projects via projectCwd; Monos and habit runs must stay within their assigned projects. Task Manager uses the existing tasks.* actions. Tasks support status, tags, Personal/project association, source links, completion and deletion; tasks.list filters by status/statuses, tags (all or any), projectCwd and query with pagination. Only stop, archive, or delete eligible project sessions returned by sessions.list; never target this caller session, a Mono, a habit run, or an orchestrator session. Run \`${cli} --help\` for exact commands and JSON fields, then use it as needed for the user's request. When reading another session, start with its latest two or three user/assistant exchanges. Request older exchanges with nextBefore or a larger excerpt only if needed. The CLI uses a session credential already in your environment; never print it. New sessions inherit this session's permission mode unless runtimeMode is set explicitly. For a new session with a draft, call sessions.start with its prompt and draft:true; do not submit a seed prompt. Sessions you start appear in the sidebar under this session without opening; set placement right/down or reveal:true only when the user asks to see them. The returned ID can be used as besideSessionId to split its pane again or moved into a folder immediately. A normal sessions.start submits its prompt but returns after acceptance, so do not wait for that agent to finish before organizing it.\n</monocode_app>`,
            );
            // Fork (L-394): the composer's Whiteboard item asks for a drawing.
            if (operatorCommand.whiteboard) appContext.push(whiteboardToolContext(cli));
            // Fork (L-535): /resources adds the library instructions.
            if (operatorCommand.resources) appContext.push(resourcesToolContext(cli));
          }
          // Fork (L-437): the task-list instructions go out once, then again after
          // a compaction or a new native session.
          const handTasks =
            tasksMode &&
            !rawCommand &&
            tasksContextDue(
              tasksContextReceipt(sessionId),
              current.providerSessionId,
            );
          if (handTasks) {
            const cli = `${shellPath(await invoke<string>("app_cli_path"))} app`;
            appContext.push(tasksModeContext(cli));
          }
          // Fork (L-478): the Visual answers instructions go out the same way.
          const visualReceipt = visualContextReceipt(sessionId);
          const handVisual = rawCommand
            ? null
            : visualContextDue(visualMode, visualReceipt, current.providerSessionId);
          if (handVisual) appContext.push(handVisual);
          visualTurn = { sent: handVisual, told: !!visualReceipt };
          // A Mono reads who it is ahead of the message, so it never takes it
          // for something the user pasted. A command must stay first.
          if (mono && !rawCommand) sendText = monoTurn(sendText, appContext);
          else if (appContext.length)
            sendText += `\n\n${appContext.join("\n\n")}`;
          // Branch handling owns this submission, including ordinary turns.
          // Prepare Operator context first so there is exactly one user send.
          if (turnGen.current.get(sessionId) !== gen) return;
          await sendBranchTurn({
            session: current,
            text: sendText,
            canPrefix: canPrefixBranch,
            isCurrent: () => turnGen.current.get(sessionId) === gen,
            readSession: () => {
              flushHarnessEvents();
              return (
                sessionsRef.current.find(
                  (session) => session.id === sessionId,
                ) ?? current
              );
            },
            readSource: async (id) =>
              sessionsRef.current.find((session) => session.id === id) ??
              (await getSession(id)) ??
              undefined,
            updateSession: (update) => {
              flushHarnessEvents();
              const next = sessionsRef.current.map((session) =>
                session.id === sessionId ? update(session) : session,
              );
              sessionsRef.current = next;
              setSessions(next);
            },
            send: (text, fork, onSummaryBinding) =>
              sendTurn(text, prepared, fork, onSummaryBinding),
          });
          if (turnGen.current.get(sessionId) !== gen) return;
          if (agentFiles) {
            recordAgentContext(
              sessionId,
              sessionsRef.current.find((session) => session.id === sessionId)
                ?.providerSessionId ?? current.providerSessionId,
              handedFiles ?? agentFiles,
            );
          }
          if (handTasks && !providerFailureSeen) {
            recordTasksContext(
              sessionId,
              sessionsRef.current.find((session) => session.id === sessionId)
                ?.providerSessionId ?? current.providerSessionId,
            );
          }
          if (handVisual && !providerFailureSeen) {
            recordVisualContext(
              sessionId,
              sessionsRef.current.find((session) => session.id === sessionId)
                ?.providerSessionId ?? current.providerSessionId,
              visualMode,
            );
          }
          acceptEditedResend();
          if (proposalDraft && !providerFailureSeen) {
            completedProposal = await completeOrRepairOrchestrationProposal(
              proposalDraft,
              nativeProposalText || proposalText,
              async (repairPrompt) => {
                proposalText = "";
                nativeProposalText = "";
                await sendTurn(repairPrompt, []);
                if (providerFailureSeen)
                  throw new Error(
                    controlOutcome.error ??
                      "The lead could not repair the proposal.",
                  );
                return nativeProposalText || proposalText;
              },
              () =>
                turnGen.current.get(sessionId) === gen &&
                !isProviderFailureText(nativeProposalText || proposalText),
            );
          }
          if (turnGen.current.get(sessionId) !== gen) return;
          if (wrap) {
            // Settle the ref too: the flush in `finally` rebuilds sessions from
            // it, and a stale ref would drop the consumed flag and resend the
            // recap with every later turn.
            sessionsRef.current = sessionsRef.current.map((s) => {
              if (s.id !== sessionId) return s;
              const ready = isPreparingHandoff(s)
                ? completeHandoff(s, wrap.text)
                : s;
              // A command owns its arguments; deliver the recap with the next chat prompt.
              return rawCommand ? ready : consumeHandoff(ready);
            });
            setSessions(sessionsRef.current);
          }
          buildSucceeded = true;
        } catch (error: unknown) {
          preserveProviderForAttention = error instanceof HarnessNeedsAttentionError;
          recoverEditedResend();
          if (turnGen.current.get(sessionId) !== gen) return;
          if (wrap) revealHandoff(wrap.text);
          const message =
            error instanceof Error
              ? error.message
              : String(error) || `${current.harness} adapter failed`;
          controlOutcome.error = message;
          if (!providerFailureSeen) {
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message,
            });
          }
          providerFailureSeen = true;
          // Fork (L-584): it never left the app, so say so on the message
          // itself and offer Resend. An edited resend restores its old turn,
          // and a Mono's queue marks its own message and offers Retry.
          if (
            error instanceof PromptNotSentError &&
            !editedResend &&
            !queuedMonoMessage
          ) {
            flushHarnessEvents();
            const plain =
              intent !== "build" &&
              !ciContext &&
              !options?.managed &&
              !options?.monoSessionCompletion &&
              !options?.orchestrationRetry;
            const notSent: NotSent = {
              reason: message,
              ...(plain
                ? {
                    resend: {
                      text,
                      ...(intent === "default" ? {} : { intent }),
                      ...(noteCard ? { noteCard } : {}),
                      ...(handoffCard
                        ? {
                            handoffCard: {
                              ...handoffCard,
                              brief: wrap?.text ?? handoffCard.brief,
                              status: "ready" as const,
                            },
                          }
                        : {}),
                      ...(options?.secondOpinion
                        ? { secondOpinion: options.secondOpinion }
                        : {}),
                    },
                  }
                : {}),
            };
            sessionsRef.current = sessionsRef.current.map((session) =>
              session.id === sessionId ? markNotSent(session, notSent) : session,
            );
            setSessions(sessionsRef.current);
          }
        } finally {
          // A failed provider can leave its process writing after the event
          // stream ends. Keep a live setup/menu owner available for recovery.
          if (
            providerFailureSeen &&
            !preserveProviderForAttention &&
            turnGen.current.get(sessionId) === gen
          ) {
            await stopHarnessSession(current.harness, sessionId).catch(
              () => undefined,
            );
          }
          if (checkpointTurnId) {
            await finishSessionTurn(sessionId, workCwd, {
              turnId: checkpointTurnId,
            });
          }
          if (turnGen.current.get(sessionId) !== gen) return;
          flushHarnessEvents();
          await orchestrateTurnCompletion({
            sessionId,
            getSessions: () => sessionsRef.current,
            setSessions: (next) => {
              sessionsRef.current = next;
              setSessions(next);
            },
            syncDockBadge,
            flushCheckpoint: flushSessionCheckpoint,
            beforeFailureCheckpoint: () =>
              preserveProviderForAttention
                ? Promise.resolve()
                : stopHarnessSession(current.harness, sessionId).catch(
                    () => undefined,
                  ),
            providerFailureSeen,
            intent,
            approvedPlanId: approvedPlan?.id,
            buildSucceeded,
            nativePlanSeen,
            planEventKey,
            // Streaming, plan promotion and plan status are already settled
            // there; only the orchestration proposal is left to close.
            finalizeSession: (session, providerFailed) =>
              proposalDraft && proposalId
                ? withOrchestrationProposal(
                    session,
                    proposalId,
                    completedProposal && !providerFailed && buildSucceeded
                      ? completedProposal
                      : completeOrchestrationProposal(
                          proposalDraft,
                          nativeProposalText || proposalText,
                          providerFailed || !buildSucceeded
                            ? ((providerFailureSeen
                                ? controlOutcome.error
                                : undefined) ??
                                "The lead could not finish planning.")
                            : undefined,
                        ),
                  )
                : session,
          });
          // The session now belongs to the queue, which may already have
          // started the next turn. Do not seal or stop streaming again here.
          controlOutcome = {
            status:
              providerFailureSeen ||
              isProviderFailureText(controlText) ||
              !buildSucceeded
                ? "failed"
                : "completed",
            text: controlText.trim(),
            ...(providerFailureSeen ? { error: controlOutcome.error } : {}),
          };
          if (providerFailureSeen) finishGoOnRef.current(sessionId, "error");
          // Fork (L-576): what visuals added to this turn, for the cost figures.
          if (visualTurn && visualMode !== "off" && !providerFailureSeen) {
            const settled = sessionsRef.current.find((session) => session.id === sessionId);
            const cost = settled
              ? visualTurnCost({ ...settled, ...visualTurn })
              : null;
            if (cost) recordVisualCost(cost);
          }
          await flushSessionCheckpoint(sessionId);
          // A worktree removed outside the app fails every turn. Detach the
          // session as an in-app removal would, so it can pick a new checkout.
          const worktreePath = current.worktreeCwd;
          if (providerFailureSeen && worktreePath) {
            void worktreeDeletedExternally(worktreePath)
              .then((deleted) => {
                if (!deleted || switchingWorktrees.current.has(sessionId))
                  return;
                // Through the ref too, or a pending event flush puts it back.
                sessionsRef.current = sessionsRef.current.map((s) =>
                  s.id === sessionId &&
                  !s.busy &&
                  !s.worktreeRemoved &&
                  s.worktreeCwd === worktreePath
                    ? detachSessionWorktree(s, s.cwd, worktreePath)
                    : s,
                );
                setSessions(sessionsRef.current);
              })
              .catch(() => undefined);
          }
          // Next tick: the flush above has rendered by then, so the banner
          // quotes the reply's final text rather than the previous batch.
          window.setTimeout(() => {
            const finished = sessionsRef.current.find(
              (s) => s.id === sessionId,
            );
            const visible = sessionId === activeSessionIdRef.current;
            // A habit's hidden run speaks through its Mono's chat instead.
            if (finished && !isHabitRun(sessionId))
              void (providerFailureSeen
                ? announceSessionFailed(finished, visible)
                : announceSessionFinished(finished, visible));
          }, 0);
          notifyReviewChanged(sessionId);
          notifyGitChanged();
          nudgeWorkspace(workCwd);
          nudgeWatchedFiles();
          window.setTimeout(() => nudgeWatchedFiles(), 150);
        }
      })()
        .catch((error: unknown) => {
          controlOutcome = {
            status: "failed",
            text: controlText,
            error: error instanceof Error ? error.message : String(error),
          };
          if (turnGen.current.get(sessionId) === gen) {
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message: controlOutcome.error!,
            });
            flushHarnessEvents();
            setSessions((prev) =>
              prev.map((session) => {
                if (session.id !== sessionId) return session;
                const stopped = {
                  ...stopStreaming(session),
                  worktreePreparing: undefined,
                };
                return proposalId && proposalDraft
                  ? withOrchestrationProposal(
                      stopped,
                      proposalId,
                      completeOrchestrationProposal(
                        proposalDraft,
                        "",
                        controlOutcome.error,
                      ),
                    )
                  : stopped;
              }),
            );
          }
        })
        .finally(() => {
          if (turnGen.current.get(sessionId) === gen) {
            const completed = sessionsRef.current.find(
              (entry) => entry.id === sessionId,
            );
            if (completed)
              void recordBoardOutcome(
                completed,
                controlOutcome.status === "completed" ? "done" : "blocked",
                controlOutcome.error,
              ).catch(() => {});
          }
          editedResend?.reject();
          if (editedResend) editedResends.finish(sessionId);
          options?.onSettled?.(
            turnGen.current.get(sessionId) !== gen
              ? { status: "cancelled", text: controlText }
              : controlOutcome,
          );
        });
      return true;
    },
    [
      applyProjectLocationChange,
      dismissNoticesForContinuedSession,
      enqueueHarnessEvent,
      flushHarnessEvents,
      onSaveDraft,
      routeRemoteControlEvent,
    ],
  );
  submitAfterProjectSyncRef.current = submitSession;
  // Interactive callers use the immediate result to clear their composer. The
  // queued-launch receiver uses submitSession to await the actual acceptance.
  const onSubmit = useCallback(
    (...args: Parameters<Submit>): boolean => {
      // Reject before async preparation can make the composer clear its draft.
      if (
        workspaceNavigation.isSwitching(args[0]) ||
        operatorRevocations.current.has(args[0])
      )
        return false;
      const result = submitSession(...args);
      if (typeof result === "boolean") return result;
      // Deferred errors have already been displayed by submitAfterProjectSync.
      void result.catch(() => undefined);
      return true;
    },
    [submitSession],
  );
  // Fork (L-584): the Resend button under a message and in its alert.
  const onResendTurn = useCallback(
    (sessionId: string): void => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      const block = session && lastUserTurnBlock(session.blocks);
      const plan = session ? resendPlan(session) : null;
      if (!block || !plan) return;
      onSubmit(sessionId, plan.text, plan.attachments, {
        resendBlockId: block.id,
        intent: plan.intent,
        noteCard: plan.noteCard,
        handoffCard: plan.handoffCard,
        secondOpinion: plan.secondOpinion,
      });
    },
    [onSubmit],
  );
  const onDismissUnsent = useCallback(
    (sessionId: string, blockId: string): void => {
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? dismissUnsent(s, blockId) : s)),
      );
    },
    [],
  );

  // onApproval is created once; it reaches the current helper through this.
  const decideMonoBlockRef = useRef<
    (
      monoId: string,
      blockId: string,
      decided: "allow" | "deny" | "cancelled",
    ) => void
  >(() => {});
  /** Adds a block to a Mono's chat outside any turn, once no reply is streaming. */
  const appendToMono = (
    monoId: string,
    block: Block,
    then?: (mono: Session) => void,
    attempt = 0,
  ) => {
    const mono = sessionsRef.current.find((session) => session.id === monoId);
    if (!mono) return;
    if (mono.busy && attempt < 120) {
      window.setTimeout(
        () => appendToMono(monoId, block, then, attempt + 1),
        5_000,
      );
      return;
    }
    const next: Session = { ...mono, blocks: [...mono.blocks, block] };
    sessionsRef.current = sessionsRef.current.map((session) =>
      session.id === monoId ? next : session,
    );
    setSessions(sessionsRef.current);
    persistSession(next);
    then?.(next);
  };
  const decideMonoBlock = (
    monoId: string,
    blockId: string,
    decided: "allow" | "deny" | "cancelled",
  ) => {
    const decide = (session: Session) =>
      session.id === monoId
        ? {
            ...session,
            blocks: session.blocks.map((block) =>
              block.id === blockId && block.approval
                ? { ...block, approval: { ...block.approval, decided } }
                : block,
            ),
          }
        : session;
    sessionsRef.current = sessionsRef.current.map(decide);
    setSessions(sessionsRef.current);
    persistSession(
      sessionsRef.current.find((session) => session.id === monoId),
    );
  };
  decideMonoBlockRef.current = decideMonoBlock;

  useMonoHabits({
    sessions: () => sessionsRef.current,
    open: async (id) => (await ensureOpenSession(id)) ?? undefined,
    add: (session) => {
      sessionsRef.current = [...sessionsRef.current, session];
      setSessions(sessionsRef.current);
    },
    run: (id, prompt) =>
      new Promise((resolve) => {
        void submitWithSettlement({
          submit: (onSettled) => submitSession(id, prompt, [], { onSettled }),
          onSettled: resolve,
          rejectionMessage: "The habit's run could not start.",
        });
      }),
    remove: async (id) => {
      const open = await stopSessionForRemoval(id);
      if (open)
        await Promise.all(
          sessionChildHarnesses(open).map((harness) =>
            forgetHarnessSession(harness, id),
          ),
        );
      await deleteSession(id, []);
      sessionsRef.current = sessionsRef.current.filter(
        (session) => session.id !== id,
      );
      setSessions(sessionsRef.current);
    },
    post: (monoId, habit, text, name, artifacts, launches) =>
      appendToMono(
        monoId,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text,
          monoHabit: { id: habit.id, name: habit.name, at: Date.now() },
          ...(artifacts?.length ? { artifactCards: artifacts } : {}),
          ...(launches?.length ? { monoSpawnedSessions: launches } : {}),
        },
        (posted) => {
          monoReplies.noteReply(monoId);
          void announceSessionFinished(
            { ...posted, title: name },
            monoId === activeSessionIdRef.current,
          );
        },
      ),
    // The chat shows it like any approval, and the usual approval banner
    // fires for the Mono; the answer is routed back in onApproval.
    askApproval: (monoId, habit, runId, block) => {
      const blockId = crypto.randomUUID();
      const requestId = relayApproval({
        monoId,
        runId,
        requestId: block.approval!.requestId,
        blockId,
      });
      appendToMono(monoId, {
        id: blockId,
        role: "approval",
        text: block.text,
        ...(block.tool ? { tool: block.tool } : {}),
        approval: { requestId },
        monoHabit: { id: habit.id, name: habit.name, at: Date.now() },
      });
    },
    endApprovals: (runId) => {
      for (const relay of dropRelays(runId))
        decideMonoBlock(relay.monoId, relay.blockId, "cancelled");
    },
  });

  // Fork (L-534): AI analysis of Resources items, one hidden session at a time.
  useResourceAnalysis({
    sessions: () => sessionsRef.current,
    add: (session) => {
      sessionsRef.current = [...sessionsRef.current, session];
      setSessions(sessionsRef.current);
    },
    run: async (id, prompt, pictures) => {
      const attachments = await attachmentsFromPaths(pictures);
      return new Promise((resolve) => {
        void submitWithSettlement({
          submit: (onSettled) => submitSession(id, prompt, attachments, { onSettled }),
          onSettled: resolve,
          rejectionMessage: "The analysis run could not start.",
        });
      });
    },
    remove: async (id) => {
      const open = await stopSessionForRemoval(id);
      if (open)
        await Promise.all(
          sessionChildHarnesses(open).map((harness) =>
            forgetHarnessSession(harness, id),
          ),
        );
      await deleteSession(id, []);
      sessionsRef.current = sessionsRef.current.filter(
        (session) => session.id !== id,
      );
      setSessions(sessionsRef.current);
    },
    automatic: zenWindowLabel() === "main",
  });

  const automationSessionReservations = useRef(new Set<string>());
  const automationRecoveryRef = useRef<Promise<void> | null>(null);
  const automationRecoveryCutoffRef = useRef(Date.now());

  const launchAutomation = useCallback(
    async (
      automation: Automation,
      run: AutomationRun,
      reveal = false,
      prompt = run.prompt ?? automation.prompt,
      sourceWorkItem?: LinkedWorkItem,
    ) => {
      let reservationId: string | undefined;
      let releaseAfterSettle = false;
      const releaseReservation = () => {
        if (!reservationId) return;
        automationSessionReservations.current.delete(reservationId);
        reservationId = undefined;
      };
      try {
        const eventRun = run.trigger === "event";
        const linkedWorkItem =
          sourceWorkItem ?? linkedWorkItemFromAutomationEvent(run);
        let session =
          automation.reuseSession && automation.lastSessionId
            ? sessionsRef.current.find(
                (entry) =>
                  entry.id === automation.lastSessionId &&
                  entry.harness === automation.harness &&
                  !entry.busy &&
                  !entry.worktreeRemoved &&
                  !automationSessionReservations.current.has(entry.id) &&
                  (automation.workspaceMode === "current"
                    ? entry.workspaceMode !== "worktree" &&
                      !entry.worktreeCwd &&
                      pathKey(entry.cwd) === pathKey(automation.cwd)
                    : automation.workspaceMode === "existing"
                      ? pathKey(sessionWorkCwd(entry)) ===
                        pathKey(automation.worktreeCwd ?? "")
                      : false),
              )
            : undefined;

        if (!session) {
          session = {
            ...newSession(
              automation.harness,
              automation.cwd,
              automation.model,
              automation.runtimeMode,
              automation.modelSettings,
            ),
            title: eventRun
              ? HARNESS_LABEL[automation.harness]
              : formatSessionTitle(automation.harness, automation.name),
            automationId: automation.id,
            ...(linkedWorkItem ? { linkedWorkItem } : {}),
            ...(automation.workspaceMode === "worktree"
              ? { workspaceMode: "worktree" as const, worktreeBase: "HEAD" }
              : automation.workspaceMode === "existing" &&
                  automation.worktreeCwd
                ? { worktreeCwd: automation.worktreeCwd }
                : {}),
          };
          const nextSessions = [...sessionsRef.current, session];
          sessionsRef.current = nextSessions;
          setSessions(nextSessions);
          const tab = newTab(session.id);
          appendTab(tab, automation.cwd);
          if (reveal) {
            setActiveTabId(tab.id);
            setComposerFocused(false);
          }
        } else {
          const stamped = {
            ...session,
            automationId: automation.id,
            model: automation.model,
            modelSettings: automation.modelSettings ?? {},
            runtimeMode: automation.runtimeMode,
            ...(linkedWorkItem ? { linkedWorkItem } : {}),
          };
          session = stamped;
          const nextSessions = sessionsRef.current.map((entry) =>
            entry.id === stamped.id ? stamped : entry,
          );
          sessionsRef.current = nextSessions;
          setSessions(nextSessions);
          if (reveal) {
            focusOpenSession(session.id);
          }
        }

        reservationId = session.id;
        automationSessionReservations.current.add(session.id);

        if (automation.sessionFolderId && looksLikeProject(automation.cwd)) {
          saveSessionFolders(
            automation.cwd,
            placeSessionInFolder(
              loadSessionFolders(automation.cwd),
              session.id,
              { kind: "existing", folderId: automation.sessionFolderId },
            ),
          );
        }

        if (reveal) {
          setSearchViewOpen(false);
          setInboxViewOpen(false);
          setRecordsViewOpen(false);
          setAutomationsViewOpen(false);
          setWhiteboardViewOpen(false);
          setClickupViewOpen(false);
          setBrowserViewOpen(false);
          setSidebarTab("sessions", session.cwd);
        }

        await updateAutomationRun(run.id, "running", {
          sessionId: session.id,
        });
        // From here the settlement callback owns reservation cleanup, including
        // a rejected submission that never starts an agent turn.
        releaseAfterSettle = true;
        await submitWithSettlement({
          submit: (onSettled) =>
            submitSession(
              session.id,
              automationSubmissionPrompt(automation, prompt),
              [],
              { refreshTitle: eventRun, onSettled },
            ),
          rejectionMessage:
            "The selected agent session could not start this run.",
          onSettled: (outcome) => {
            const status =
              outcome.status === "completed"
                ? "succeeded"
                : outcome.status === "cancelled"
                  ? "cancelled"
                  : "failed";
            if (status !== "cancelled")
              recordAutomationNotification(automation, status, {
                sessionId: session.id,
                ...(outcome.error ? { error: outcome.error } : {}),
              });
            void updateAutomationRun(run.id, status, {
              sessionId: session.id,
              ...(outcome.error ? { error: outcome.error } : {}),
            })
              .catch(() => undefined)
              .finally(releaseReservation);
          },
        });
      } catch (reason: unknown) {
        recordAutomationNotification(automation, "failed", {
          error: reason instanceof Error ? reason.message : String(reason),
        });
        await updateAutomationRun(run.id, "failed", {
          error: reason instanceof Error ? reason.message : String(reason),
        }).catch(() => undefined);
        throw reason;
      } finally {
        if (!releaseAfterSettle) releaseReservation();
      }
    },
    [appendTab, focusOpenSession, submitSession],
  );

  const queueMonoSessionCompletion = useCallback(
    async (
      monoId: string,
      message: QueuedMessage,
      current: () => QueuedMessage | undefined = () => message,
    ) => {
      if (!isMonoSession(monoId) || removingSessionIds.current.has(monoId))
        return;
      if (
        !(await ensureOpenSession(monoId)) ||
        removingSessionIds.current.has(monoId)
      )
        return;
      setSessions((previous) => {
        const latest = current();
        return latest
          ? previous.map((session) =>
              session.id === monoId
                ? enqueueMonoSessionCompletion(session, latest)
                : session,
            )
          : previous;
      });
    },
    [ensureOpenSession],
  );
  const queueMonoSessionCompletionRef = useRef(queueMonoSessionCompletion);
  queueMonoSessionCompletionRef.current = queueMonoSessionCompletion;
  const monoCompletionBatches = useRef<MonoSessionCompletionBatches | null>(
    null,
  );
  if (!monoCompletionBatches.current) {
    monoCompletionBatches.current = new MonoSessionCompletionBatches(
      (monoId, message, current) =>
        queueMonoSessionCompletionRef.current(monoId, message, current),
    );
  }
  useEffect(() => {
    monoCompletionBatches.current!.closeInactive(({ monoId, turn }) => {
      const mono = sessionsRef.current.find((session) => session.id === monoId);
      return !!mono?.busy && turnGen.current.get(monoId) === turn;
    });
  }, [sessions]);

  const launchQuickSession = useCallback(
    (
      launch: QuickLaunch,
      deliveryId: string,
      placement?: AppSessionPlacement,
      onSettled?: (outcome: ControlOutcome) => void,
      openTab?: boolean,
    ) =>
      acceptQuickLaunch(
        launch,
        deliveryId,
        {
          configureRemoteControl: (session, enabled) => {
            initializeNewClaudeRemoteControlPreference(session, enabled);
            remoteControlInitialized.current.add(session.id);
            setRemoteControlDesired(loadRemoteControlSessions());
          },
          getSessions: () => sessionsRef.current,
          updateSessions: (update) => {
            sessionsRef.current = update(sessionsRef.current);
            // Compose with submission's queued transcript updates.
            setSessions(update);
          },
          appendTab,
          placeSession: (sessionId, target, cwd) => {
            const anchor = sessionsRef.current.find(
              (session) => session.id === target.besideSessionId,
            );
            const tab = tabsRef.current.find((entry) =>
              leafIds(entry.layout).includes(target.besideSessionId),
            );
            if (!anchor || !sameProjectPath(anchor.cwd, cwd) || !tab)
              throw new Error(
                "The target session must be open in this project",
              );
            const nextTabs = tabsRef.current.map((entry) =>
              entry.id === tab.id
                ? {
                    ...entry,
                    layout: splitPane(
                      entry.layout,
                      target.besideSessionId,
                      target.direction,
                      sessionId,
                    ),
                    focusedId: launch.reveal ? sessionId : entry.focusedId,
                    diffFocused: launch.reveal ? false : entry.diffFocused,
                  }
                : entry,
            );
            tabsRef.current = nextTabs;
            setTabs(nextTabs);
            return tab.id;
          },
          setProjectCwd,
          setRecents,
          revealTab: (id, cwd) => {
            setActiveTabId(id);
            setComposerFocused(false);
            setSearchViewOpen(false);
            setInboxViewOpen(false);
            setRecordsViewOpen(false);
            setAutomationsViewOpen(false);
            setWhiteboardViewOpen(false);
            setClickupViewOpen(false);
            setBrowserViewOpen(false);
            setSidebarTab("sessions", cwd);
          },
          submit: (id, text, attachments, options) =>
            onSettled
              ? submitWithSettlement({
                  submit: (settle) =>
                    submitSession(id, text, attachments, {
                      ...options,
                      appRequestId: deliveryId,
                      onSettled: settle,
                    }),
                  onSettled,
                  rejectionMessage: "The monitored session could not start.",
                })
              : submitSession(id, text, attachments, options),
          saveDraft: (id, prompt, attachments, requestId) =>
            flushSync(() => onSaveDraft(id, prompt, attachments, requestId)),
        },
        placement,
        openTab,
      ),
    [appendTab, submitSession, onSaveDraft],
  );
  useQuickComposerLaunches(launchQuickSession);
  // Fork (L-320): the floating Share bar's global shortcut.
  useShareBarShortcut();
  const launchQuickSessionRef = useRef(launchQuickSession);
  launchQuickSessionRef.current = launchQuickSession;
  const submitSessionRef = useRef(submitSession);
  submitSessionRef.current = submitSession;
  const saveDraftRef = useRef(onSaveDraft);
  saveDraftRef.current = onSaveDraft;
  const ensureOpenSessionRef = useRef(ensureOpenSession);
  ensureOpenSessionRef.current = ensureOpenSession;

  // Fork (L-440): Go on. One run per chat; the driver effect below sends the
  // next To do task after each turn ends.
  const [goOnRuns, setGoOnRuns] = useState<Record<string, GoOnRun>>({});
  const [goOnCaps, setGoOnCaps] = useState<Record<string, number>>({});
  const goOnRunsRef = useRef(goOnRuns);
  const goOnChecking = useRef(new Set<string>());
  const storeGoOnRun = useCallback((sessionId: string, run: GoOnRun): void => {
    const next = { ...goOnRunsRef.current };
    if (run.status === "idle") delete next[sessionId];
    else next[sessionId] = run;
    goOnRunsRef.current = next;
    setGoOnRuns(next);
  }, []);
  /** Ends a chat's run, writes the summary line from the tasks' statuses, and clears it. */
  const finishGoOn = useCallback(
    (sessionId: string, reason: GoOnEndReason): void => {
      const run = goOnRunsRef.current[sessionId];
      if (!run || run.status === "idle") return;
      const ended = endGoOn(run, reason);
      storeGoOnRun(sessionId, GO_ON_IDLE);
      void loadTasks()
        .then((tasks) => goOnSummary(ended, tasks))
        .catch(() => goOnSummary(ended, []))
        .then((line) => {
          if (!line) return;
          enqueueHarnessEvent(sessionId, { type: "status", text: line });
          flushHarnessEvents();
        });
    },
    [enqueueHarnessEvent, flushHarnessEvents, storeGoOnRun],
  );
  const finishGoOnRef = useRef(finishGoOn);
  finishGoOnRef.current = finishGoOn;
  const onGoOnToggle = useCallback(
    (sessionId: string, enabled: boolean): void => {
      if (!enabled) {
        finishGoOn(sessionId, "off");
        return;
      }
      const current = sessionsRef.current.find((session) => session.id === sessionId);
      if (!current || goOnRunsRef.current[sessionId]) return;
      storeGoOnRun(
        sessionId,
        startGoOn(goOnCaps[sessionId] ?? GO_ON_DEFAULT_CAP, !!current.busy),
      );
    },
    [finishGoOn, goOnCaps, storeGoOnRun],
  );
  const onGoOnCap = useCallback((sessionId: string, cap: number): void => {
    setGoOnCaps((caps) => ({ ...caps, [sessionId]: clampGoOnCap(cap) }));
  }, []);
  useEffect(() => {
    for (const [sessionId, run] of Object.entries(goOnRuns)) {
      if (run.status !== "running" || goOnChecking.current.has(sessionId)) continue;
      const session = sessions.find((entry) => entry.id === sessionId);
      if (!session || !tasksEnabledInThread(session.blocks)) {
        finishGoOnRef.current(sessionId, "off");
        continue;
      }
      goOnChecking.current.add(sessionId);
      void (async () => {
        try {
          const tasks = await loadTasks();
          const latest = sessionsRef.current.find((entry) => entry.id === sessionId);
          const live = goOnRunsRef.current[sessionId];
          if (!latest || !live || live.status !== "running") return;
          const step = goOnStep(
            live,
            {
              busy: latest.busy || !!latest.externalTurnId,
              queued: latest.queuedMessages?.length ?? 0,
              approvalPending: hasPendingApproval(latest.blocks),
              usageLimited: !!latest.usageLimit,
            },
            tasks,
            sessionId,
          );
          if (step.run.status === "finished") {
            goOnRunsRef.current = { ...goOnRunsRef.current, [sessionId]: step.run };
            finishGoOnRef.current(sessionId, step.run.reason);
            return;
          }
          if (step.run !== live && JSON.stringify(step.run) !== JSON.stringify(live)) {
            storeGoOnRun(sessionId, step.run);
          }
          if (!step.send || step.run.status !== "running") return;
          const paths: string[] = [];
          for (const asset of goOnImageAssets(step.send.body)) {
            try {
              paths.push(await invoke<string>("notes_image_path", { asset }));
            } catch {
              // An image that cannot be found is left out; the task text still goes.
            }
          }
          const attachments = paths.length ? await attachmentsFromPaths(paths) : [];
          const accepted = await submitSessionRef.current(
            sessionId,
            goOnMessage(step.send, step.run.cap),
            attachments,
          );
          if (!accepted) finishGoOnRef.current(sessionId, "error");
        } catch {
          finishGoOnRef.current(sessionId, "error");
        } finally {
          goOnChecking.current.delete(sessionId);
        }
      })();
    }
  }, [goOnRuns, sessions, storeGoOnRun]);

  const todoHostRef = useRef<SessionTodoHost>(null!);
  todoHostRef.current = {
    read: async (id) =>
      sessionsRef.current.find((session) => session.id === id) ??
      (await getSession(id)),
    save: async (session) => {
      const current = sessionsRef.current.find(
        (item) => item.id === session.id,
      );
      if (current && !editableSessionTodo(current))
        throw new Error("This session has already started");
      if (removingSessionIds.current.has(session.id))
        throw new Error("Session is being changed; try again");
      removingSessionIds.current.add(session.id);
      // Update an open draft immediately; unopened Todos stay off the tab strip.
      if (current)
        flushSync(() => {
          const next = sessionsRef.current.map((item) =>
            item.id === session.id ? session : item,
          );
          sessionsRef.current = next;
          setSessions(next);
        });
      try {
        const summary = await upsertSession(session);
        if (!summary) throw new Error("The Todo could not be saved");
        invalidateLoadedSession(session.id);
        void refreshHistory(sidebarCwdRef.current);
      } catch (error) {
        if (
          current &&
          sessionsRef.current.find((item) => item.id === session.id) === session
        ) {
          const next = sessionsRef.current.map((item) =>
            item.id === session.id ? current : item,
          );
          sessionsRef.current = next;
          setSessions(next);
        }
        throw error;
      } finally {
        removingSessionIds.current.delete(session.id);
      }
    },
    erase: async (session) => {
      const current = sessionsRef.current.find(
        (item) => item.id === session.id,
      );
      if (current && !editableSessionTodo(current))
        throw new Error("This session has already started");
      if (removingSessionIds.current.has(session.id))
        throw new Error("Session is being changed; try again");
      removingSessionIds.current.add(session.id);
      try {
        pendingPersist.current.delete(session.id);
        await discardDraftSessionRecord(session.id);
        // Retain any open pane as an empty composer; no active conversation is deleted.
        if (current)
          flushSync(() => {
            const next = sessionsRef.current.map((item) =>
              item.id === session.id
                ? { ...item, blocks: [], title: HARNESS_LABEL[item.harness] }
                : item,
            );
            sessionsRef.current = next;
            setSessions(next);
          });
        lastPersisted.current.delete(session.id);
        lastPersistedUserBlock.current.delete(session.id);
        invalidateLoadedSession(session.id);
        void refreshHistory(sidebarCwdRef.current);
      } finally {
        removingSessionIds.current.delete(session.id);
      }
    },
    open: async (id) => {
      const session = await ensureOpenSessionRef.current(id);
      if (
        session &&
        !tabsRef.current.some((tab) => leafIds(tab.layout).includes(id))
      )
        appendTab(newTab(id), session.cwd);
      return session;
    },
    submit: async (id, prompt, attachments, options) => {
      const accepted = await submitSessionRef.current(
        id,
        prompt,
        attachments,
        options,
      );
      // Publish accepted draft promotion before the next queued start checks it.
      flushSync(() => setSessions((current) => current));
      return accepted;
    },
  };
  const todoManagerRef = useRef<ReturnType<typeof sessionTodoManager> | null>(
    null,
  );
  if (!todoManagerRef.current)
    todoManagerRef.current = sessionTodoManager({
      read: (...args) => todoHostRef.current.read(...args),
      save: (...args) => todoHostRef.current.save(...args),
      erase: (...args) => todoHostRef.current.erase(...args),
      open: (...args) => todoHostRef.current.open(...args),
      submit: (...args) => todoHostRef.current.submit(...args),
    });
  const todoManager = todoManagerRef.current;
  useEffect(() => {
    const compose = (event: Event) => {
      const launch = parseQuickLaunch((event as CustomEvent).detail);
      if (launch) setTodoComposer({ id: crypto.randomUUID(), launch });
    };
    window.addEventListener(SESSION_MANAGER_COMPOSE_EVENT, compose);
    return () =>
      window.removeEventListener(SESSION_MANAGER_COMPOSE_EVENT, compose);
  }, []);
  const addSessionTodo = (cwd = projectCwd) =>
    setTodoComposer({
      id: crypto.randomUUID(),
      launch: {
        prompt: "",
        cwd,
        ...initialQuickChoice(),
        runtimeMode: "supervised",
        reveal: false,
      },
    });
  /** Task Manager "Work on…": the session composer, prefilled from the task. */
  const workOnTask = (task: Task) =>
    setTodoComposer({
      id: crypto.randomUUID(),
      task,
      launch: {
        prompt: taskWorkPrompt(task),
        cwd: task.projectCwd ?? projectCwd,
        ...initialQuickChoice(),
        runtimeMode: "supervised",
        reveal: false,
      },
    });
  const editSessionTodo = async (id: string) => {
    const {
      id: _id,
      title: _title,
      revision,
      ...launch
    } = await todoManager.read(id);
    setTodoComposer({ id, launch, editing: true, revision });
  };

  // Stable for the memoized panes; always calls the latest editSessionTodo.
  const editSessionTodoRef = useRef(editSessionTodo);
  editSessionTodoRef.current = editSessionTodo;
  const onEditOpenDraft = useCallback((sessionId: string) => {
    void editSessionTodoRef
      .current(sessionId)
      .catch((error: unknown) =>
        console.warn("Could not open the draft for editing:", error),
      );
  }, []);
  useMobileWorkspace({
    sessions,
    defaultRuntimeMode: sessionDefaults?.runtimeMode,
    command: async (method, params, commandId) => {
      const text = typeof params.text === "string" ? params.text.trim() : "";
      if (
        (method === "session.start" || method === "conversation.send") &&
        ((!text && !hasMobileAttachments(params.attachments)) || text.length > 100_000)
      )
        throw new Error("Enter a message under 100,000 characters");
      if (method === "session.start") {
        const id = String(params.sessionId ?? "");
        if (!id) throw new Error("Missing mobile session ID");
        // Fork (Hari, L-469): a chat with no project gets its own hidden
        // folder, made when it first runs, as the sidebar's New chat does.
        const chat = params.projectId === MOBILE_CHATS_PROJECT_ID;
        const paths = [...loadRecents().map((project) => project.path), ...loadPinnedProjects(), ...listMonos().flatMap((mono) => mono.projects)];
        const cwd = chat
          ? await scratchChatPath(id)
          : paths.find((path) => mobileProjectId(path) === params.projectId);
        if (!cwd) throw new Error("Project is no longer available");
        const existing = sessionsRef.current.find(current => current.id === id) ?? await getSession(id);
        if (existing?.blocks.some(block => block.appRequestId === commandId)) return { sessionId: id };
        // Staged before the session exists, so a bad file leaves nothing behind.
        const attachments = await mobileAttachments(params.attachments);
        const session = existing ?? (chat
          ? { ...applyMobileChoice(mobileNewSession("~", sessionDefaults?.runtimeMode), params), cwd }
          : {
              ...applyMobileChoice(mobileNewSession(cwd, sessionDefaults?.runtimeMode), params),
              ...(await mobileWorkspaceChoice(cwd, params)),
            });
        // A placeholder title, so the first send seeds and generates one as the composer does.
        session.id = id;
        if (!existing) session.title = HARNESS_LABEL[session.harness];
        if (!sessionsRef.current.some(current => current.id === id))
          updateSessionState(sessionsRef, setSessions, (current) => [...current, session]);
        if (!submitSessionRef.current(session.id, text, attachments, { appRequestId: commandId }))
          throw new Error("Desktop could not start this session");
        await upsertSession(sessionsRef.current.find((current) => current.id === session.id) ?? session);
        return { sessionId: session.id };
      }
      const conversationId = String(params.conversationId ?? "");
      const mono = conversationId.startsWith("mono:") ? findMono(conversationId.slice(5)) : undefined;
      if (conversationId.startsWith("mono:") && !mono) throw new Error("Mono is no longer available");
      if (method === "session.rename") {
        // As the sidebar's rename, which also renames a session that isn't open.
        const title = typeof params.title === "string" ? params.title.trim() : "";
        if (!title || title.length > 200) throw new Error("Enter a title under 200 characters");
        if (mono) throw new Error("A Mono's conversation can't be renamed");
        await onRenameHistorySession(conversationId, title);
        return { sessionId: conversationId };
      }
      if (method === "session.delete" || method === "session.archive") {
        // As the CLI's delete and archive: no desktop dialogs, and the worktree stays.
        const mode = method === "session.archive" ? "archive" : "delete";
        const verb = mode === "archive" ? "archived" : "deleted";
        const target = mono ? undefined : await ensureOpenSessionRef.current(conversationId);
        if (!target || target.orchestrationLeadId || isMonoSession(target.id) || isHabitRun(target.id))
          throw new Error(`This session can't be ${verb} from the phone`);
        if (!(await onRemoveHistorySession(target.id, mode, true, "cli")))
          throw new Error(`Session could not be ${verb}; another session operation is in progress`);
        return { sessionId: target.id };
      }
      const monoSession = mono ? await ensureMonoSession(mono.id, {
        home: homeDir,
        load: ensureOpenSessionRef.current,
        create: (path) => newDefaultSession(path),
        add: (created) => updateSessionState(sessionsRef, setSessions, (current) => [...current, created]),
      }) : undefined;
      const sessionId = monoSession?.id ?? conversationId;
      const session = monoSession ?? await ensureOpenSessionRef.current(sessionId);
      if (!session) throw new Error("Session is no longer available");
      // Fork (L-494): a scheduled prompt doesn't steer or queue behind a turn
      // that is running when its time comes; it fails with the reason instead.
      if (params.whenIdle === true && sessionsRef.current.find((current) => current.id === session.id)?.busy)
        throw new Error("The session was busy at the set time");
      if (method === "session.resumeUsage" || method === "session.resumeUsageAtReset") {
        await recoverMobileUsage({
          session: sessionsRef.current.find((current) => current.id === session.id),
          token: params.token,
          automatic: method === "session.resumeUsageAtReset",
          enabled: params.enabled,
          pending: mobileUsagePending.current,
          resume: mobileUsageActions.current!.resume,
          setAutomatic: mobileUsageActions.current!.automatic,
        });
        return { sessionId: session.id };
      }
      // Fork (Hari, L-304): "Claude is busy on your computer" on the phone:
      // the native terminal's last lines, Esc / Enter, and Return to chat.
      if (method === "session.terminal") {
        return { sessionId: session.id, terminal: interactiveTerminalSnapshot(session.id) };
      }
      if (method === "session.terminalKey") {
        const key = String(params.key ?? "");
        if (key !== "escape" && key !== "enter") throw new Error("Unknown key");
        await pressInteractiveTerminalKey(session.id, key);
        return { sessionId: session.id };
      }
      if (method === "session.terminalReturn") {
        await returnInteractiveClaudeToChat(session.id);
        return { sessionId: session.id };
      }
      if (method === "session.stopBackground") {
        // Fork (Hari, L-490): the × on the phone's background row ends the
        // process here; the phone asks Claude when it can't be matched.
        const task = String(params.task ?? "");
        if (!task) throw new Error("Missing background task");
        return { sessionId: session.id, stopped: await stopInteractiveBackgroundTask(session.id, task) };
      }
      if (method === "session.cancel") {
        await onStop(session.id);
        return { sessionId: session.id };
      }
      if (method === "session.approve") {
        // Fork (Hari, L-239): Approve or Deny on the phone's Live Update, as the
        // approval toast's buttons; only a request still waiting.
        const live = sessionsRef.current.find((current) => current.id === session.id);
        const { requestId, decision } = checkMobileApproval(live, params);
        mobileApprove.current!(session.id, requestId, decision);
        return { sessionId: session.id };
      }
      if (
        method === "session.queueDelete" ||
        method === "session.queueEdit" ||
        method === "session.queueSteer" ||
        method === "session.queueResume"
      ) {
        // As the queue strip's buttons on the desktop composer (L-238).
        const live = sessionsRef.current.find((current) => current.id === session.id);
        const action = ({
          "session.queueDelete": "delete",
          "session.queueEdit": "edit",
          "session.queueSteer": "steer",
          "session.queueResume": "resume",
        } as const)[method];
        const text = checkMobileQueueAction(live, action, params, !!mono);
        const messageId = String(params.messageId ?? "");
        const actions = mobileQueueActions.current!;
        if (action === "delete") actions.remove(session.id, messageId);
        else if (action === "edit") actions.edit(session.id, messageId, text!);
        else if (action === "steer") actions.steer(session.id, messageId);
        else actions.resume(session.id);
        return { sessionId: session.id };
      }
      if (method === "session.configure") {
        // The phone's model sheet, through the same paths as the composer's
        // pickers, so a provider switch hands off on the next send as here.
        const choice = mobileChoice(params);
        if (choice.harness && choice.model && (choice.harness !== session.harness || choice.model !== session.model))
          onModelChange(session.id, choice.harness, choice.model);
        if (choice.modelSettings) {
          const resolved = resolveModel(choice.harness ?? session.harness, choice.model ?? session.model);
          onModelSettingsChange(session.id, mergeModelSettings(resolved, choice.modelSettings));
        }
        if (choice.runtimeMode) onRuntimeModeChange(session.id, choice.runtimeMode);
        return { sessionId: session.id };
      }
      if (method === "session.answerQuestion" || method === "session.keepQuestionOpen") {
        // As the composer's question card; only the question still waiting,
        // read as it is now since opening the session may have taken a while.
        const live = sessionsRef.current.find((current) => current.id === session.id);
        if (!live || live.worktreeRemoved) throw new Error("Session is no longer available");
        const question = live.pendingQuestion;
        if (!question || question.requestId !== params.requestId)
          throw new Error("This question was already answered");
        if (method === "session.keepQuestionOpen") {
          onQuestionInteraction(live.id, question.requestId);
          return { sessionId: live.id };
        }
        // A remote session answers through its open tab; without one it would be dropped.
        if (remoteProjectFor(live.cwd) && !remoteSessionActions(live.id))
          throw new Error("Open this session on the desktop to answer it");
        const reply = mobileQuestionReply(params.reply, question);
        // Fork (Hari, L-278): a typed answer from the phone's notification.
        const typed =
          typeof params.reply === "object" &&
          params.reply !== null &&
          Reflect.get(params.reply, "kind") === "text";
        if (!reply && typed && question.questions.length !== 1)
          throw new Error("Open the chat to answer these questions");
        if (!reply && typed) throw new Error("This question needs one of its choices: open the chat to answer it");
        if (!reply) throw new Error("Choose an answer or skip the question");
        onQuestionReply(live.id, question.requestId, reply);
        return { sessionId: live.id };
      }
      if (method !== "conversation.send") throw new Error("Unsupported mobile command");
      if (session.blocks.some((block) => block.appRequestId === commandId))
        return { sessionId: session.id };
      if (session.queuedMessages?.some((message) => message.id === commandId))
        return { sessionId: session.id, ...(mono ? {} : { queued: commandId }) };
      const attachments = await mobileAttachments(params.attachments);
      // Mid-turn it steers or queues, as a message typed in the composer would.
      if (!submitSessionRef.current(session.id, text, attachments, { appRequestId: commandId, followsUp: true }))
        throw new Error("Desktop could not accept the message. Wait for the current turn to finish and try again.");
      const accepted = sessionsRef.current.find(current => current.id === session.id) ?? session;
      await upsertSession(accepted);
      // Queued: the phone shows it in its queue strip, not as a sent bubble (L-238).
      const queued = !mono && accepted.queuedMessages?.some((message) => message.id === commandId);
      return { sessionId: session.id, ...(queued ? { queued: commandId } : {}) };
    },
  });

  // Fork (L-274): Aside's "Ask Aside" panel runs its chats as sessions in the CLI project.
  useAsideLink({
    sessions,
    harnesses: ASIDE_HARNESSES.map((entry) => entry.harness).filter(isHarnessAvailable),
    start: async (choice) => {
      const cwd = await invoke<string>("aside_link_project");
      // Pinned on first use only, so unpinning it later sticks.
      const pinned = loadPinnedProjects();
      if (!loadRecents().some((project) => sameProjectPath(project.path, cwd)) && !pinned.some((path) => sameProjectPath(path, cwd)))
        savePinnedProjects([...pinned, cwd]);
      setRecents(rememberProject(cwd));
      const model = resolveModel(choice.harness, choice.model);
      const session: Session = {
        ...mobileNewSession(cwd, sessionDefaults?.runtimeMode),
        id: choice.sessionId,
        harness: model.harness,
        model: model.id,
        modelSettings: mergeModelSettings(model, choice.modelSettings),
        // The Aside model names the account when the user has several (L-283).
        providerAccountId: mobileAccountChoice(
          model.harness,
          cwd,
          choice.providerAccountId ? { providerAccountId: choice.providerAccountId } : {},
        ),
      };
      // A placeholder title, so the first send seeds and generates one as the composer does.
      session.title = HARNESS_LABEL[session.harness];
      updateSessionState(sessionsRef, setSessions, (current) => [...current, session]);
      const files = choice.files.length ? await mobileAttachments(choice.files) : [];
      if (!(await submitSessionRef.current(session.id, choice.text, files, { appRequestId: choice.requestId })))
        throw new Error("MonoCode could not start this chat");
      await upsertSession(sessionsRef.current.find((current) => current.id === session.id) ?? session);
    },
    send: async (sessionId, text, requestId, files) => {
      const session = await ensureOpenSessionRef.current(sessionId);
      if (!session || session.worktreeRemoved) throw new Error("Session is no longer available");
      const staged = files.length ? await mobileAttachments(files) : [];
      if (!(await submitSessionRef.current(session.id, text, staged, { appRequestId: requestId, followsUp: true })))
        throw new Error("Session could not take the message");
      await upsertSession(sessionsRef.current.find((current) => current.id === session.id) ?? session);
    },
    stop: (sessionId) => void onStop(sessionId),
  });

  const appReceipts = useRef(
    new Map<string, { signature: string; promise: Promise<unknown> }>(),
  );

  const ensureAutomationRecovery = useCallback(() => {
    if (!automationRecoveryRef.current) {
      const recovery = (async () => {
        const pending = await recoverAutomationRuns(
          automationRecoveryCutoffRef.current,
        );
        for (const item of pending) {
          await launchAutomation(
            item.automation,
            item.run,
            false,
            item.run.prompt ?? item.automation.prompt,
          ).catch(() => undefined);
        }
      })();
      automationRecoveryRef.current = recovery.catch((error: unknown) => {
        automationRecoveryRef.current = null;
        throw error;
      });
    }
    return automationRecoveryRef.current;
  }, [launchAutomation]);

  useEffect(() => {
    let disposed = false;
    let evaluating = false;
    const evaluate = async () => {
      if (disposed || evaluating) return;
      evaluating = true;
      try {
        await ensureAutomationRecovery();
        const due = await claimDueAutomations();
        for (const item of due) {
          if (disposed) break;
          void launchAutomation(item.automation, item.run).catch(
            () => undefined,
          );
        }
      } catch {
        // Scheduling retries on the next tick; individual claimed runs record
        // launch failures in launchAutomation.
      } finally {
        evaluating = false;
      }
    };
    void evaluate();
    const timer = window.setInterval(() => void evaluate(), 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void evaluate();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ensureAutomationRecovery, launchAutomation]);

  const onInboxAppeared = useCallback(
    (items: Parameters<typeof claimInboxAutomationRuns>[0]) => {
      void ensureAutomationRecovery()
        .then(() => claimInboxAutomationRuns(items))
        .then((due) => {
          for (const item of due) {
            void launchAutomation(
              item.automation,
              item.run,
              false,
              item.prompt,
              item.linkedWorkItem,
            ).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    },
    [ensureAutomationRecovery, launchAutomation],
  );

  const onUpdatePlan = useCallback(
    (sessionId: string, blockId: string, text: string) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (remoteProjectFor(session.cwd)) return session;
          if (session.id !== sessionId || session.busy) return session;
          return {
            ...session,
            blocks: session.blocks.map((block) => {
              if (
                block.id !== blockId ||
                block.role !== "plan" ||
                block.plan?.status === "streaming" ||
                block.plan?.status === "building" ||
                block.plan?.status === "built"
              ) {
                return block;
              }
              const originalText = block.plan?.originalText ?? block.text;
              return {
                ...block,
                text,
                plan: {
                  ...(block.plan ?? { status: "ready" as const }),
                  status: "ready" as const,
                  originalText,
                  edited: text !== originalText,
                },
              };
            }),
          };
        }),
      );
    },
    [],
  );

  const onBuildPlan = useCallback(
    (sessionId: string, blockId: string, target?: PlanBuildTarget) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (session && remoteProjectFor(session.cwd)) {
        buildRemotePlan(sessionId, blockId, target);
        return;
      }
      const block = session?.blocks.find((entry) => entry.id === blockId);
      if (
        !session ||
        session.busy ||
        block?.role !== "plan" ||
        !!block.orchestration ||
        !block.text.trim() ||
        block.plan?.status === "streaming" ||
        block.plan?.status === "building" ||
        block.plan?.status === "built"
      ) {
        return;
      }
      if (target && session.modelSettings) {
        saveLastModelSettings(session.modelSettings, "fill");
      }
      onSubmit(sessionId, "Build approved plan", [], {
        intent: "build",
        planBlockId: blockId,
        buildTarget: target,
      });
    },
    [onSubmit],
  );

  useEffect(() => {
    const timers: number[] = [];
    const scheduled = new Set<string>();
    for (const session of sessions) {
      const queued = session.queuedMessages ?? [];
      if (queued.length === 0) continue;

      if (!session.busy && session.queueStatus === "resuming") {
        setSessions((prev) =>
          prev.map((entry) =>
            entry.id === session.id
              ? { ...entry, queueStatus: "active" }
              : entry,
          ),
        );
        continue;
      }
      if (
        !(
          canDispatchQueuedHead(session) ||
          (monoForSession(session.id) &&
            canSteerQueuedHead(session) &&
            canSteerSession(session) &&
            !consumeOperatorCommand(queued[0].text).matched)
        ) ||
        queueDispatchingRef.current.has(session.id)
      ) {
        continue;
      }

      const next = queued[0];
      if (!next) continue;
      queueDispatchingRef.current.add(session.id);
      scheduled.add(session.id);
      timers.push(
        window.setTimeout(async () => {
          scheduled.delete(session.id);
          const latest = sessionsRef.current.find(
            (entry) => entry.id === session.id,
          );
          const head = latest?.queuedMessages?.[0];
          if (
            !latest ||
            !head ||
            head.id !== next.id ||
            !(
              canDispatchQueuedHead(latest) ||
              (monoForSession(latest.id) &&
                canSteerQueuedHead(latest) &&
                canSteerSession(latest) &&
                !consumeOperatorCommand(head.text).matched)
            )
          ) {
            queueDispatchingRef.current.delete(session.id);
            return;
          }
          const steering = latest.busy;
          if (steering)
            setSessions((prev) =>
              prev.map((entry) =>
                entry.id === session.id
                  ? { ...entry, sendingQueuedMessageId: head.id }
                  : entry,
              ),
            );
          try {
            const accepted = await submitSession(
              session.id,
              head.text,
              head.attachments,
              {
                queuedMessageId: head.id,
                followUpBehavior: steering ? "steer" : undefined,
                noteCard: head.noteCard,
                handoffCard: head.handoffCard,
                intent: head.intent,
                ...(head.monoSessionCompletion
                  ? {
                      monoSessionCompletion: head.monoSessionCompletion,
                      appRequestId: head.id,
                    }
                  : // Fork (L-495): an Aside turn keeps its ID, so its reply finds it.
                    head.id.startsWith("aside:")
                    ? { appRequestId: head.id, followsUp: true }
                    : {}),
              },
            );
            // A preflight rejection must not repeatedly retry or hide the message.
            if (!accepted && monoForSession(session.id)) {
              const current = sessionsRef.current.find(
                (entry) => entry.id === session.id,
              );
              if (
                current &&
                (steering
                  ? canSteerQueuedHead(current)
                  : canDispatchQueuedHead(current)) &&
                current.queuedMessages?.[0] === head
              ) {
                setSessions((prev) =>
                  prev.map((entry) =>
                    entry.id === session.id
                      ? {
                          ...entry,
                          queueStatus: "paused",
                          queuedMessages: entry.queuedMessages?.map(
                            (message) =>
                              message.id === head.id
                                ? {
                                    ...message,
                                    error:
                                      "Delivery is unavailable. Retry when the agent is ready.",
                                  }
                                : message,
                          ),
                        }
                      : entry,
                  ),
                );
              }
            }
            if (accepted || steering)
              setQueueDispatchVersion((value) => value + 1);
          } catch (error) {
            setSessions((prev) =>
              prev.map((entry) =>
                entry.id === session.id
                  ? {
                      ...entry,
                      queueStatus: "paused",
                      queuedMessages: entry.queuedMessages?.map((message) =>
                        message.id === head.id
                          ? {
                              ...message,
                              error:
                                error instanceof Error
                                  ? error.message
                                  : String(error),
                            }
                          : message,
                      ),
                    }
                  : entry,
              ),
            );
          } finally {
            queueDispatchingRef.current.delete(session.id);
            if (steering)
              setSessions((prev) =>
                prev.map((entry) =>
                  entry.id === session.id
                    ? { ...entry, sendingQueuedMessageId: undefined }
                    : entry,
                ),
              );
          }
        }, 0),
      );
    }
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
      for (const id of scheduled) queueDispatchingRef.current.delete(id);
    };
  }, [submitSession, sessions, queueDispatchVersion]);

  const onDeleteQueuedMessage = useCallback(
    (sessionId: string, messageId: string) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (session.id !== sessionId) return session;
          if (session.queueStatus === "steering") return session;
          return dequeueQueuedMessage(session, messageId);
        }),
      );
    },
    [],
  );

  const onQueuedMessageEditingChange = useCallback(
    (sessionId: string, messageId?: string) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (session.id !== sessionId) return session;
          if (session.queueStatus === "steering") return session;
          return { ...session, editingQueuedMessageId: messageId };
        }),
      );
    },
    [],
  );

  const onEditQueuedMessage = useCallback(
    (
      sessionId: string,
      messageId: string,
      text: string,
      // Absent from the phone, which edits text only (L-540).
      attachments?: Attachment[],
    ) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (session.id !== sessionId) return session;
          if (session.queueStatus === "steering") return session;
          return {
            ...session,
            queuedMessages: session.queuedMessages?.map((message) =>
              message.id === messageId
                ? {
                    ...message,
                    text,
                    ...(attachments ? { attachments } : {}),
                    error: undefined,
                  }
                : message,
            ),
            editingQueuedMessageId: undefined,
          };
        }),
      );
    },
    [],
  );

  // Interactive Claude: the chat can wait on a turn Claude did not get from
  // the app after Claude has left it (terminal closed, turn ended unseen).
  // Steer and Resume end that turn here, as its finished event would (L-186).
  const clearStaleExternalTurn = useCallback(
    (sessionId: string): Session | undefined => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (
        !session ||
        !hasStaleExternalTurn(session, interactiveClaudeExternalTurn(sessionId))
      )
        return session;
      const nextSessions = sessionsRef.current.map((entry) =>
        entry.id === sessionId ? finishExternalTurn(entry) : entry,
      );
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      return nextSessions.find((entry) => entry.id === sessionId);
    },
    [],
  );

  // Resume while Claude is really still on its own turn: say why nothing
  // sends yet (L-186).
  const noteQueueWaitsOnClaude = useCallback(
    (session: Session) => {
      if (!isInteractiveClaudeWorkingElsewhere(session)) return;
      enqueueHarnessEvent(session.id, {
        type: "status",
        text: "Claude is still working on a turn it started itself. The queue sends when it finishes, or use Steer to stop it and send now.",
      });
      flushHarnessEvents();
    },
    [enqueueHarnessEvent, flushHarnessEvents],
  );

  const onSteerQueuedMessage = useCallback(
    (sessionId: string, messageId: string) => {
      const session = clearStaleExternalTurn(sessionId);
      const message = session
        ? queuedMessageForSubmit(session, messageId, "steer")
        : undefined;
      if (!session || !message) return;
      if (session.queueStatus === "steering") return;
      // Interactive Claude showing a permission or question dialog: stopping
      // would drop the answer it waits for, so the message keeps waiting (L-193).
      if (isInteractiveClaudeSession(session) && session.busy && sessionNeedsInput(session)) {
        enqueueHarnessEvent(sessionId, {
          type: "status",
          text: "Claude is waiting for your answer. Answer it first; the message stays queued.",
        });
        flushHarnessEvents();
        return;
      }
      // Providers without native steer (Antigravity, Grok, Cline, Pi, omp,
      // fx) cannot take a whisper mid-turn. Plan mode also needs a distinct
      // next turn. In both cases, cancellation must settle before auto-flush.
      // Interactive Claude working on a turn the app did not send counts as
      // busy here: Steer stops that turn too, then sends (L-186).
      if (
        (session.busy || isInteractiveClaudeWorkingElsewhere(session)) &&
        (!canSteerSession(session) || message.intent === "plan")
      ) {
        const gen = (turnGen.current.get(sessionId) ?? 0) + 1;
        turnGen.current.set(sessionId, gen);
        flushHarnessEvents();
        const cancelling = sessionsRef.current.map((entry) =>
          entry.id === sessionId
            ? beginQueuedSteerCancellation(entry, message.id)
            : entry,
        );
        sessionsRef.current = cancelling;
        setSessions(cancelling);
        enqueueHarnessEvent(sessionId, {
          type: "status",
          text: `Stopping this turn to steer — "${message.text.trim().slice(0, 80) || "queued follow-up"}" will send next.`,
        });
        flushHarnessEvents();
        void (async () => {
          const succeeded = await settleQueuedSteerCancellations(
            sessionChildHarnesses(session).map((id) =>
              cancelHarnessTurn(id, sessionId),
            ),
          );
          if (turnGen.current.get(sessionId) !== gen) return;
          // Stop ends Claude's own turn too; clear it here in case its
          // finished event never reaches the chat (L-186).
          const finished = sessionsRef.current.map((entry) =>
            entry.id === sessionId
              ? finishQueuedSteerCancellation(
                  succeeded ? finishExternalTurn(entry) : entry,
                  succeeded,
                )
              : entry,
          );
          sessionsRef.current = finished;
          syncDockBadge(finished);
          setSessions(finished);
          if (!succeeded) {
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message:
                "Could not stop the active turn before steering. The queue remains held.",
            });
            flushHarnessEvents();
          }
          notifyReviewChanged(sessionId);
          nudgeWorkspace(sessionWorkCwd(session));
          notifyGitChanged();
          nudgeWatchedFiles();
          window.setTimeout(() => nudgeWatchedFiles(), 150);
        })();
        return;
      }
      onSubmit(sessionId, message.text, message.attachments, {
        followUpBehavior: "steer",
        queuedMessageId: message.id,
        noteCard: message.noteCard,
        handoffCard: message.handoffCard,
        intent: message.intent,
      });
    },
    [onSubmit, enqueueHarnessEvent, flushHarnessEvents, clearStaleExternalTurn],
  );

  useEffect(() => {
    sendQueuedNowRef.current = onSteerQueuedMessage;
  }, [onSteerQueuedMessage]);

  const onResumeQueue = useCallback(
    (sessionId: string) => {
      const session = clearStaleExternalTurn(sessionId);
      if (
        !session ||
        (session.busy &&
          (!monoForSession(sessionId) || session.queueStatus === "held")) ||
        (session.queueStatus !== "paused" && session.queueStatus !== "held") ||
        !session.queuedMessages?.length
      ) {
        return;
      }
      // A held queue (failed turn) just releases the hold: the auto-flush
      // effect dispatches the head as the next turn. A paused queue (user
      // stopped mid-turn) resumes the interrupted turn first.
      if (session.queueStatus === "held") {
        const nextSessions = sessionsRef.current.map((entry) =>
          entry.id === sessionId ? releaseHeldQueue(entry) : entry,
        );
        sessionsRef.current = nextSessions;
        setSessions(nextSessions);
        noteQueueWaitsOnClaude(session);
        return;
      }
      // Claude is really still on its own turn: a Continue now would only
      // queue behind it, so the queue just waits for that turn (L-186).
      if (isInteractiveClaudeWorkingElsewhere(session)) {
        const nextSessions = sessionsRef.current.map((entry) =>
          entry.id === sessionId
            ? {
                ...entry,
                queueStatus: "active" as const,
                queueHoldReason: undefined,
              }
            : entry,
        );
        sessionsRef.current = nextSessions;
        setSessions(nextSessions);
        noteQueueWaitsOnClaude(session);
        return;
      }
      if (monoForSession(sessionId)) {
        setSessions((prev) =>
          prev.map((entry) =>
            entry.id === sessionId
              ? entry.usageLimit
                ? resumeMonoUsageLimit(entry)
                : {
                    ...entry,
                    queueStatus: "active",
                    queuedMessages: entry.queuedMessages?.map((message) => ({
                      ...message,
                      error: undefined,
                    })),
                  }
              : entry,
          ),
        );
        return;
      }
      const nextSessions = sessionsRef.current.map((entry) =>
        entry.id === sessionId
          ? {
              ...entry,
              queueStatus: "resuming" as const,
              queueHoldReason: undefined,
            }
          : entry,
      );
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      onSubmit(sessionId, CONTINUE_PROMPT, [], {
        followUpBehavior: "steer",
      });
    },
    [onSubmit, clearStaleExternalTurn, noteQueueWaitsOnClaude],
  );

  const onUsageLimitDismiss = useCallback((sessionId: string) => {
    const nextSessions = sessionsRef.current.map((session) =>
      session.id === sessionId ? dismissUsageLimitNotice(session) : session,
    );
    sessionsRef.current = nextSessions;
    setSessions(nextSessions);
  }, []);

  const onUsageLimitResumeAtReset = useCallback(
    (sessionId: string, enabled: boolean) => {
      updateSessionState(sessionsRef, setSessions, (prev) =>
        prev.map((session) =>
          session.id === sessionId && session.usageLimit
            ? {
                ...session,
                usageLimit: { ...session.usageLimit, resumeAtReset: enabled },
              }
            : session,
        ),
      );
    },
    [],
  );

  const onUsageLimitResume = useCallback(
    async (sessionId: string): Promise<boolean> => {
      const session = clearStaleExternalTurn(sessionId);
      if (!session?.usageLimit || session.busy) return false;
      if (isMonoSession(sessionId)) {
        updateSessionState(sessionsRef, setSessions, (prev) =>
          prev.map((entry) => entry.id === sessionId ? resumeMonoUsageLimit(entry) : entry),
        );
        return true;
      }
      const limit = session.usageLimit;
      if (session.queuedMessages?.length) {
        const nextSessions = sessionsRef.current.map((entry) =>
          entry.id === sessionId ? prepareUsageLimitContinue(entry) : entry,
        );
        sessionsRef.current = nextSessions;
        setSessions(nextSessions);
      } else {
        onUsageLimitDismiss(sessionId);
      }
      if (onSubmit(sessionId, CONTINUE_PROMPT)) return true;
      // Upstream (phone Continue): a refused continuation keeps a manual
      // retry notice instead of clearing the limit.
      updateSessionState(sessionsRef, setSessions, (prev) => prev.map((entry) =>
        entry.id === sessionId && !entry.busy && !entry.usageLimit
          ? { ...entry, usageLimit: { ...limit, resumeAtReset: false } } : entry));
      return false;
    },
    [onSubmit, onUsageLimitDismiss, clearStaleExternalTurn],
  );

  mobileUsageActions.current = { resume: onUsageLimitResume, automatic: onUsageLimitResumeAtReset };
  mobileQueueActions.current = {
    remove: onDeleteQueuedMessage,
    edit: onEditQueuedMessage,
    steer: onSteerQueuedMessage,
    resume: onResumeQueue,
  };

  const usageLimitSwitching = useRef(new Set<string>());
  const onUsageLimitAccountChange = useCallback(
    async (sessionId: string, accountId: string) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (
        !session?.usageLimit ||
        session.busy ||
        !supportsProviderAccounts(session.harness) ||
        !providerAccountExists(session.harness, accountId) ||
        sameProviderAccountId(session.providerAccountId, accountId) ||
        usageLimitSwitching.current.has(sessionId)
      )
        return;
      if (session.harness === "claude" && !isMonoSession(sessionId)) {
        await continueOnAccountWithNotice(sessionId, accountId);
        return;
      }
      const blocked = continueBlockedReason(session, false);
      if (blocked) { await message(blocked, {title: "Continue on another account", kind: "warning"}); return; }
      const label = providerAccountLabel(session.harness, accountId);
      if (!(await ask(continueCostNote(label), {title: `Continue on ${label}?`, kind: "warning", okLabel: "Continue", cancelLabel: "Cancel"}))) return;
      const mono = isMonoSession(sessionId);
      let carryError = "This provider conversation cannot be copied to the selected account.";
      // Copy the native transcript so the other account resumes the very same
      // provider session. Mono Codex threads live in a private store instead.
      let carried = false;
      if (
        session.providerSessionId &&
        (session.harness === "claude" ||
          (session.harness === "codex" && !mono))
      ) {
        usageLimitSwitching.current.add(sessionId);
        try {
          await transferHarnessSessionAccount({
            harness: session.harness,
            threadId: sessionId,
            providerSessionId: session.providerSessionId,
            cwd: sessionWorkCwd(session),
            fromAccountId: session.providerAccountId,
            toAccountId: accountId,
            blocks: session.blocks,
          });
          carried = true;
        } catch (error) {
          carryError = error instanceof Error ? error.message : String(error);
        } finally {
          usageLimitSwitching.current.delete(sessionId);
        }
        const latest = sessionsRef.current.find(
          (entry) => entry.id === sessionId,
        );
        // The user moved on while the transcript was copied.
        if (
          !latest?.usageLimit ||
          latest.busy ||
          latest.providerSessionId !== session.providerSessionId ||
          !sameProviderAccountId(
            latest.providerAccountId,
            session.providerAccountId,
          )
        )
          return;
      }
      if (!carried && !(await ask(`${carryError}\n\nContinue with a handoff summary instead? This starts a new native conversation and does not preserve the full history or prompt cache.`, {title: "History could not be copied", kind: "warning", okLabel: "Use handoff summary", cancelLabel: "Keep current account"}))) return;
      if (mono) {
        updateSessionState(sessionsRef, setSessions, (sessions) =>
          sessions.map((entry) =>
            entry.id === sessionId
              ? switchMonoUsageLimitAccount(entry, accountId, carried)
              : entry,
          ),
        );
        return;
      }
      updateSessionState(sessionsRef, setSessions, (sessions) =>
        sessions.map((entry) =>
          entry.id === sessionId
            ? withUsageLimitAccount(entry, accountId, carried)
            : entry,
        ),
      );
      onUsageLimitResume(sessionId);
    },
    [continueOnAccountWithNotice, onUsageLimitResume],
  );
  usageLimitAccountChangeRef.current = onUsageLimitAccountChange;

  /**
   * Fork (L-210): a Mono keeps one long conversation, so picking another account
   * moves it there instead of opening a new chat. Claude carries its native
   * transcript; otherwise the Mono continues from a handoff summary, after asking.
   */
  const onMonoAccountChange = useCallback(
    async (sessionId: string, accountId: string) => {
      const session = sessionsRef.current.find((entry) => entry.id === sessionId);
      if (
        !session ||
        session.busy ||
        !supportsProviderAccounts(session.harness) ||
        !providerAccountExists(session.harness, accountId) ||
        usageLimitSwitching.current.has(sessionId)
      )
        return;
      if (session.usageLimit) {
        await onUsageLimitAccountChange(sessionId, accountId);
        return;
      }
      const currentId =
        session.providerAccountId ??
        selectedProviderAccountId(session.harness, session.cwd);
      if (currentId === accountId) return;
      if (!session.providerSessionId) {
        updateSessionState(sessionsRef, setSessions, (sessions) =>
          sessions.map((entry) =>
            entry.id === sessionId ? { ...entry, providerAccountId: accountId } : entry,
          ),
        );
        return;
      }
      const blocked = continueBlockedReason(session, hasInteractiveClaude(sessionId));
      if (blocked) {
        await message(blocked, { title: "Switch account", kind: "warning" });
        return;
      }
      const label = providerAccountLabel(session.harness, accountId);
      let carried = false;
      let carryError = `${HARNESS_TITLE[session.harness]} cannot copy this conversation to ${label}.`;
      if (session.harness === "claude") {
        usageLimitSwitching.current.add(sessionId);
        try {
          await transferHarnessSessionAccount({
            harness: session.harness,
            threadId: sessionId,
            providerSessionId: session.providerSessionId,
            cwd: sessionWorkCwd(session),
            fromAccountId: session.providerAccountId,
            toAccountId: accountId,
            blocks: session.blocks,
          });
          carried = true;
        } catch (error) {
          carryError = error instanceof Error ? error.message : String(error);
        } finally {
          usageLimitSwitching.current.delete(sessionId);
        }
      }
      if (
        !carried &&
        !(await ask(
          `${carryError}

Continue on ${label} with a handoff summary? Its soul and memory stay; the provider conversation starts fresh.`,
          { title: `Switch to ${label}?`, kind: "warning", okLabel: "Use handoff summary", cancelLabel: "Keep current account" },
        ))
      )
        return;
      const latest = sessionsRef.current.find((entry) => entry.id === sessionId);
      // The Mono moved on while the transcript was copied.
      if (
        !latest ||
        latest.busy ||
        latest.providerSessionId !== session.providerSessionId ||
        !sameProviderAccountId(latest.providerAccountId, session.providerAccountId)
      )
        return;
      updateSessionState(sessionsRef, setSessions, (sessions) =>
        sessions.map((entry) =>
          entry.id === sessionId ? withUsageLimitAccount(entry, accountId, carried) : entry,
        ),
      );
    },
    [onUsageLimitAccountChange],
  );

  const [usageLimitTick, setUsageLimitTick] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const timers: number[] = [];
    const scheduled = new Set<string>();
    let nextCheck = Number.POSITIVE_INFINITY;
    for (const session of sessions) {
      const limit = session.usageLimit;
      if (!limit?.resumeAtReset || limit.resetsAt == null) continue;
      if (!usageLimitResumeDue(session, now)) {
        nextCheck = Math.min(
          nextCheck,
          limit.resetsAt + USAGE_LIMIT_RESUME_GRACE_MS - now,
        );
        continue;
      }
      if (usageResumingRef.current.has(session.id)) continue;
      usageResumingRef.current.add(session.id);
      scheduled.add(session.id);
      timers.push(
        window.setTimeout(() => {
          usageResumingRef.current.delete(session.id);
          const latest = sessionsRef.current.find(
            (entry) => entry.id === session.id,
          );
          if (latest && usageLimitResumeDue(latest, Date.now())) {
            onUsageLimitResume(session.id);
          }
        }, 0),
      );
    }
    if (Number.isFinite(nextCheck)) {
      // Re-check every minute at most: timers drift while the machine sleeps.
      timers.push(
        window.setTimeout(
          () => setUsageLimitTick((tick) => tick + 1),
          Math.max(1_000, Math.min(nextCheck, 60_000)),
        ),
      );
    }
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
      for (const id of scheduled) usageResumingRef.current.delete(id);
    };
  }, [onUsageLimitResume, sessions, usageLimitTick]);

  // The stream does not always say when the limit resets; ask the provider.
  useEffect(() => {
    for (const session of sessions) {
      const limit = session.usageLimit;
      if (!limit || limit.resetsAt != null) continue;
      if (usageResetLookups.current.has(limit)) continue;
      const fetchLimits =
        session.harness === "claude"
          ? fetchClaudeRateLimits
          : session.harness === "codex"
            ? fetchCodexRateLimits
            : undefined;
      if (!fetchLimits) continue;
      usageResetLookups.current.add(limit);
      void fetchLimits(session.providerAccountId).then((limits) => {
        const resetsAt = exhaustedWindowResetAt(limits);
        if (resetsAt == null) return;
        setSessions((prev) =>
          prev.map((entry) =>
            entry.id === session.id && entry.usageLimit === limit
              ? { ...entry, usageLimit: { ...limit, resetsAt } }
              : entry,
          ),
        );
      });
    }
  }, [sessions]);

  const openSessionBeside = useCallback(
    (
      sourceId: string,
      session: Session,
      cwd: string,
      focusComposer = false,
    ) => {
      const nextSessions = [...sessionsRef.current, session];
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);

      // Fork (L-164): Focus hides the tabs, so a sidechat, handoff or second
      // opinion opened from a Focus pane joins the Focus grid instead.
      if (focusModeRef.current) {
        placeInFocus(session.id);
        if (!focusComposer) setComposerFocused(false);
        return;
      }

      const tab = tabsRef.current.find((entry) =>
        leafIds(entry.layout).includes(sourceId),
      );
      if (tab) {
        const nextTabs = tabsRef.current.map((entry) =>
          entry.id === tab.id
            ? {
                ...entry,
                layout: splitPane(entry.layout, sourceId, "right", session.id),
                focusedId: session.id,
                diffFocused: false,
              }
            : entry,
        );
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
        if (tab.id !== activeTabIdRef.current) setActiveTabId(tab.id);
      } else {
        const nextTab = newTab(session.id);
        appendTab(nextTab, cwd);
        setActiveTabId(nextTab.id);
      }

      setProjectTerminalFocused(false);
      setComposerFocused(focusComposer);
    },
    [appendTab, placeInFocus],
  );

  const onSecondOpinion = useCallback(
    (sourceId: string, target: ModelTarget, turn: Block[]) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sourceId,
      );
      if (!source || source.worktreeRemoved) return;
      const { harness, model, modelSettings } = target;
      const cwd = sessionWorkCwd(source);
      const from = harnessForTurn(source.blocks, turn, source.harness);
      const request = buildSecondOpinionRequest({
        from,
        to: harness,
        turn,
        cwd,
      });
      const session = {
        ...newSession(harness, source.cwd, model, source.runtimeMode),
        worktreeCwd: source.worktreeCwd,
        branch: source.branch,
        modelSettings: mergeModelSettings(
          resolveModel(harness, model),
          modelSettings,
        ),
        title: secondOpinionSessionTitle(source.title),
      };
      saveSessionLink(session.id, {
        parentId: sourceId,
        relation: "secondOpinion",
      });
      openSessionBeside(sourceId, session, source.cwd);
      onSubmit(session.id, request.prompt, [], request.options);
    },
    [onSubmit, openSessionBeside],
  );
  const updateBtwThread = useCallback(
    (
      sessionId: string,
      userBlockId: string,
      threadId: string,
      update: (thread: BtwThread | undefined) => BtwThread | undefined,
    ): Session | undefined => {
      const previous = sessionsRef.current;
      let updatedSession: Session | undefined;
      const next = previous.map((session) => {
        if (session.id !== sessionId) return session;
        const blockIndex = session.blocks.findIndex(
          (block) => block.id === userBlockId && block.role === "user",
        );
        if (blockIndex < 0) return session;
        const block = session.blocks[blockIndex];
        const current = block.btwThreads?.find(
          (thread) => thread.id === threadId,
        );
        const nextThread = update(current);
        if (!nextThread) return session;
        const nextBlock = current
          ? replaceBtwThread(block, nextThread)
          : {
              ...block,
              btwThreads: [...(block.btwThreads ?? []), nextThread],
            };
        const blocks = session.blocks.slice();
        blocks[blockIndex] = nextBlock;
        updatedSession = { ...session, blocks };
        return updatedSession;
      });
      if (!updatedSession) return undefined;
      sessionsRef.current = next;
      setSessions(next);
      persistSession(updatedSession);
      return updatedSession;
    },
    [persistSession],
  );

  const removeBtwThread = useCallback(
    (
      sessionId: string,
      userBlockId: string,
      threadId: string,
    ): Session | undefined => {
      const previous = sessionsRef.current;
      let updatedSession: Session | undefined;
      const next = previous.map((session) => {
        if (session.id !== sessionId) return session;
        const blockIndex = session.blocks.findIndex(
          (block) => block.id === userBlockId && block.role === "user",
        );
        if (blockIndex < 0) return session;
        const block = session.blocks[blockIndex];
        const threads = block.btwThreads ?? [];
        if (!threads.some((thread) => thread.id === threadId)) return session;
        const nextThreads = threads.filter((thread) => thread.id !== threadId);
        const nextBlock = {
          ...block,
          btwThreads: nextThreads.length > 0 ? nextThreads : undefined,
        };
        const blocks = session.blocks.slice();
        blocks[blockIndex] = nextBlock;
        updatedSession = { ...session, blocks };
        return updatedSession;
      });
      if (!updatedSession) return undefined;
      sessionsRef.current = next;
      setSessions(next);
      persistSession(updatedSession);
      return updatedSession;
    },
    [persistSession],
  );

  const runBtwRequest = useCallback(
    (input: {
      sessionId: string;
      userBlockId: string;
      source: Session;
      thread: BtwThread;
      harness: HarnessId;
    }) => {
      const harness = input.harness;
      if (!supportsBtwHarness(harness)) return;
      const cwd = sessionWorkCwd(input.source);
      const model = nativeModelId(
        input.thread.model ?? input.source.model,
      ).trim();
      if (!cwd || cwd === "~") {
        updateBtwThread(
          input.sessionId,
          input.userBlockId,
          input.thread.id,
          (thread) =>
            thread
              ? {
                  ...thread,
                  status: "error",
                  updatedAt: Date.now(),
                  error:
                    "A project working directory is required for this question.",
                }
              : undefined,
        );
        return;
      }
      if (!model && harness === "codex") {
        updateBtwThread(
          input.sessionId,
          input.userBlockId,
          input.thread.id,
          (thread) =>
            thread
              ? {
                  ...thread,
                  status: "error",
                  updatedAt: Date.now(),
                  error: "The selected Codex model is unavailable.",
                }
              : undefined,
        );
        return;
      }

      let prompt: string;
      try {
        prompt = buildBtwPrompt({
          blocks: input.source.blocks,
          thread: input.thread,
          cwd,
        });
      } catch (error) {
        updateBtwThread(
          input.sessionId,
          input.userBlockId,
          input.thread.id,
          (thread) =>
            thread
              ? {
                  ...thread,
                  status: "error",
                  updatedAt: Date.now(),
                  error:
                    error instanceof Error
                      ? error.message
                      : "The completed turn is no longer available.",
                }
              : undefined,
        );
        return;
      }

      const key = `${input.sessionId}:${input.thread.id}`;
      btwRequestsRef.current.get(key)?.controller.abort();
      const controller = new AbortController();
      btwRequestsRef.current.set(key, {
        sessionId: input.sessionId,
        controller,
      });

      const userMessageId =
        input.thread.messages[input.thread.messages.length - 1]?.id ??
        input.thread.id;
      const responseModel = model || input.source.model;

      void runHarnessTextPrompt({
        harness,
        cwd,
        providerAccountId: input.source.providerAccountId,
        model: model || undefined,
        modelSettings: input.thread.modelSettings ?? input.source.modelSettings,
        ephemeral: false,
        codexStore: isMonoSession(input.source.id) ? "mono" : undefined,
        threadId: input.thread.providerThreadId,
        onThreadId: (providerThreadId) => {
          if (controller.signal.aborted) return;
          updateBtwThread(
            input.sessionId,
            input.userBlockId,
            input.thread.id,
            (thread) =>
              thread && thread.providerThreadId !== providerThreadId
                ? {
                    ...thread,
                    providerThreadId,
                    updatedAt: Date.now(),
                  }
                : thread,
          );
        },
        onEvent: (event) => {
          if (controller.signal.aborted) return;
          updateBtwThread(
            input.sessionId,
            input.userBlockId,
            input.thread.id,
            (thread) =>
              thread?.status === "running"
                ? {
                    ...thread,
                    updatedAt: Date.now(),
                    pendingBlocks: applyBtwHarnessEvent(
                      thread.pendingBlocks ?? [],
                      event,
                      harness,
                      responseModel,
                      userMessageId,
                    ),
                  }
                : undefined,
          );
        },
        intent: "plan",
        prompt,
        signal: controller.signal,
      })
        .then((output) => {
          if (controller.signal.aborted) return;
          const text = output.trim();
          if (!text) {
            throw new Error(
              `${HARNESS_TITLE[harness]} returned an empty side answer.`,
            );
          }
          updateBtwThread(
            input.sessionId,
            input.userBlockId,
            input.thread.id,
            (thread) => {
              if (!thread) return undefined;
              const pendingBlocks = thread.pendingBlocks ?? [];
              const blocks =
                pendingBlocks.length > 0
                  ? sealBtwResponseBlocks(
                      pendingBlocks,
                      harness,
                      responseModel,
                      userMessageId,
                    )
                  : undefined;
              return {
                ...thread,
                status: "ready",
                updatedAt: Date.now(),
                pendingBlocks: undefined,
                messages: [
                  ...thread.messages,
                  {
                    id: crypto.randomUUID(),
                    role: "assistant",
                    text,
                    createdAt: Date.now(),
                    ...(blocks?.length ? { blocks } : {}),
                  },
                ],
                error: undefined,
              };
            },
          );
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const message =
            error instanceof Error
              ? error.message
              : `${HARNESS_TITLE[harness]} could not answer this side question.`;
          updateBtwThread(
            input.sessionId,
            input.userBlockId,
            input.thread.id,
            (thread) =>
              thread
                ? {
                    ...thread,
                    status: "error",
                    updatedAt: Date.now(),
                    pendingBlocks: undefined,
                    error: message,
                  }
                : undefined,
          );
        })
        .finally(() => {
          if (btwRequestsRef.current.get(key)?.controller === controller) {
            btwRequestsRef.current.delete(key);
          }
        });
    },
    [updateBtwThread],
  );

  const onBtwSubmit = useCallback(
    (
      sessionId: string,
      turn: Block[],
      threadId: string,
      messageId: string,
      text: string,
      model?: string,
      modelSettings?: Record<string, string>,
    ) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const sourceUserId = turn.find((block) => block.role === "user")?.id;
      const sourceEndBlockId = turn[turn.length - 1]?.id;
      const turnHarness = source
        ? harnessForTurn(source.blocks, turn, source.harness)
        : undefined;
      const turnModel = turn.find((block) => block.role === "user")?.turnModel
        ?.id;
      const sourceBlockEarly = source?.blocks.find(
        (block) => block.id === sourceUserId && block.role === "user",
      );
      const existingEarly = sourceBlockEarly?.btwThreads?.find(
        (thread) => thread.id === threadId,
      );
      const requestHarness = source
        ? supportsBtwHarness(turnHarness)
          ? turnHarness
          : (existingEarly?.harness ??
            btwTurnHarness(source.blocks, turn, source.harness))
        : undefined;
      if (
        !source ||
        !supportsBtwHarness(requestHarness) ||
        source.worktreeRemoved ||
        !sourceUserId ||
        !sourceEndBlockId
      ) {
        return false;
      }
      const sourceBlock = sourceBlockEarly;
      if (!sourceBlock) return false;
      const existing = existingEarly;
      const selectedModel =
        model?.trim() ||
        existing?.model ||
        turnModel ||
        nativeModelId(source.model).trim();
      const selectedModelSettings =
        modelSettings ??
        existing?.modelSettings ??
        preferredModelSettings(
          resolveModel(requestHarness!, selectedModel || source.model),
          source.modelSettings,
        );
      if (existing?.status === "running") return false;
      if (existing && existing.sourceEndBlockId !== sourceEndBlockId) {
        return false;
      }
      const now = Date.now();
      const thread: BtwThread = existing
        ? {
            ...existing,
            harness: existing.harness ?? turnHarness,
            model: selectedModel || undefined,
            modelSettings: selectedModelSettings,
            status: "running",
            updatedAt: now,
            error: undefined,
            pendingBlocks: [],
            messages: [
              ...existing.messages,
              { id: messageId, role: "user", text, createdAt: now },
            ],
          }
        : {
            id: threadId,
            sourceEndBlockId,
            createdAt: now,
            updatedAt: now,
            status: "running",
            pendingBlocks: [],
            harness: requestHarness,
            ...(selectedModel ? { model: selectedModel } : {}),
            modelSettings: selectedModelSettings,
            messages: [{ id: messageId, role: "user", text, createdAt: now }],
          };
      const updated = updateBtwThread(
        sessionId,
        sourceUserId,
        threadId,
        () => thread,
      );
      if (!updated) return false;
      runBtwRequest({
        sessionId,
        userBlockId: sourceUserId,
        source,
        thread,
        harness: thread.harness ?? requestHarness!,
      });
      return true;
    },
    [runBtwRequest, updateBtwThread],
  );

  const onBtwModelChange = useCallback(
    (
      sessionId: string,
      turn: Block[],
      threadId: string,
      model: string,
      modelSettings: Record<string, string>,
    ) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const sourceUserId = turn.find((block) => block.role === "user")?.id;
      const turnHarness = source
        ? harnessForTurn(source.blocks, turn, source.harness)
        : undefined;
      const nextModel = model.trim();
      const sourceBlock = source?.blocks.find(
        (block) => block.id === sourceUserId && block.role === "user",
      );
      const threadHarness = source
        ? (sourceBlock?.btwThreads?.find((thread) => thread.id === threadId)
            ?.harness ??
          btwTurnHarness(source.blocks, turn, source.harness) ??
          turnHarness)
        : undefined;
      if (
        !source ||
        !supportsBtwHarness(threadHarness) ||
        source.worktreeRemoved ||
        !sourceUserId ||
        !nextModel
      ) {
        return;
      }
      updateBtwThread(sessionId, sourceUserId, threadId, (thread) =>
        thread
          ? {
              ...thread,
              model: nextModel,
              modelSettings,
              updatedAt: Date.now(),
            }
          : undefined,
      );
    },
    [updateBtwThread],
  );

  const onBtwDelete = useCallback(
    (sessionId: string, turn: Block[], threadId: string) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const sourceUserId = turn.find((block) => block.role === "user")?.id;
      const turnHarness = source
        ? harnessForTurn(source.blocks, turn, source.harness)
        : undefined;
      const sourceBlock = source?.blocks.find(
        (block) => block.id === sourceUserId && block.role === "user",
      );
      const threadHarness = source
        ? (sourceBlock?.btwThreads?.find((thread) => thread.id === threadId)
            ?.harness ??
          btwTurnHarness(source.blocks, turn, source.harness) ??
          turnHarness)
        : undefined;
      if (
        !source ||
        !supportsBtwHarness(threadHarness) ||
        source.worktreeRemoved ||
        !sourceUserId
      ) {
        return;
      }
      const requestKey = `${sessionId}:${threadId}`;
      btwRequestsRef.current.get(requestKey)?.controller.abort();
      btwRequestsRef.current.delete(requestKey);
      removeBtwThread(sessionId, sourceUserId, threadId);
    },
    [removeBtwThread],
  );

  // Stopping keeps whatever the side answer had streamed, like stopping a
  // main turn, and leaves the thread ready for the next question.
  const onBtwStop = useCallback(
    (sessionId: string, turn: Block[], threadId: string) => {
      const sourceUserId = turn.find((block) => block.role === "user")?.id;
      if (!sourceUserId) return;
      const key = `${sessionId}:${threadId}`;
      btwRequestsRef.current.get(key)?.controller.abort();
      btwRequestsRef.current.delete(key);
      updateBtwThread(sessionId, sourceUserId, threadId, (thread) => {
        if (!thread || thread.status !== "running") return thread;
        const harness = thread.harness;
        const userMessageId =
          thread.messages[thread.messages.length - 1]?.id ?? thread.id;
        const pending = thread.pendingBlocks ?? [];
        const blocks =
          pending.length > 0 && harness
            ? sealBtwResponseBlocks(
                pending,
                harness,
                thread.model ?? "",
                userMessageId,
              )
            : [];
        const text = blocks
          .filter((block) => block.role === "assistant")
          .map((block) => block.text)
          .join("\n\n")
          .trim();
        const now = Date.now();
        return {
          ...thread,
          status: "ready",
          updatedAt: now,
          pendingBlocks: undefined,
          error: undefined,
          messages: blocks.length
            ? [
                ...thread.messages,
                {
                  id: crypto.randomUUID(),
                  role: "assistant",
                  text,
                  createdAt: now,
                  blocks,
                },
              ]
            : thread.messages,
        };
      });
    },
    [updateBtwThread],
  );

  const onBtwRetry = useCallback(
    (sessionId: string, turn: Block[], threadId: string) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const sourceUserId = turn.find((block) => block.role === "user")?.id;
      const turnHarness = source
        ? harnessForTurn(source.blocks, turn, source.harness)
        : undefined;
      const sourceBlock = source?.blocks.find(
        (block) => block.id === sourceUserId && block.role === "user",
      );
      const existing = sourceBlock?.btwThreads?.find(
        (thread) => thread.id === threadId,
      );
      const threadHarness = source
        ? (existing?.harness ??
          btwTurnHarness(source.blocks, turn, source.harness) ??
          turnHarness)
        : undefined;
      if (
        !source ||
        !supportsBtwHarness(threadHarness) ||
        source.worktreeRemoved ||
        !sourceUserId
      ) {
        return;
      }
      if (!sourceBlock || !existing || existing.status !== "error") return;
      const thread: BtwThread = {
        ...existing,
        status: "running",
        updatedAt: Date.now(),
        error: undefined,
        pendingBlocks: [],
      };
      const updated = updateBtwThread(
        sessionId,
        sourceUserId,
        threadId,
        () => thread,
      );
      if (!updated) return;
      runBtwRequest({
        sessionId,
        userBlockId: sourceUserId,
        source: updated,
        thread,
        harness: thread.harness ?? threadHarness!,
      });
    },
    [runBtwRequest, updateBtwThread],
  );

  const onHandoff = useCallback(
    (sourceId: string, target: ModelTarget, turn: Block[]) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sourceId,
      );
      if (!source || source.worktreeRemoved) return;
      const { harness, model, modelSettings } = target;
      const cwd = sessionWorkCwd(source);
      const from = harnessForTurn(source.blocks, turn, source.harness);
      const sliced = sessionThroughTurn(source, turn);
      const userRequest = turnUserRequest(turn);
      const files = turnEditedFiles(sliced.blocks, cwd);
      const display = sessionDisplayTitle(source.title, source.harness);
      const session = {
        ...newSession(harness, source.cwd, model, source.runtimeMode),
        worktreeCwd: source.worktreeCwd,
        branch: source.branch,
        modelSettings: mergeModelSettings(
          resolveModel(harness, model),
          modelSettings,
        ),
        title: formatSessionTitle(
          harness,
          display === "New session" ? HANDOFF_TITLE : display,
        ),
        handoffCard: buildHandoffComposerCard({
          from,
          to: harness,
          brief: buildDeterministicHandoff(sliced),
          userRequest,
          files,
        }),
      };
      openSessionBeside(sourceId, session, source.cwd, true);
    },
    [openSessionBeside],
  );

  const autoContinueKey = sessions
    .filter(
      (session) => canAutoContinue(session) && isLiveHarness(session.harness),
    )
    .map((session) => session.id)
    .join("\n");

  useEffect(() => {
    if (!autoContinueKey) return;
    const ids = autoContinueKey.split("\n");
    // Delay past React StrictMode's dev remount so Continue is not claimed
    // against a discarded tree (sessionStorage also survives Vite reloads).
    const timer = window.setTimeout(() => {
      for (const id of ids) {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (
          !session ||
          !canAutoContinue(session) ||
          !isLiveHarness(session.harness)
        ) {
          continue;
        }
        onSubmit(id, CONTINUE_PROMPT);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoContinueKey, onSubmit]);

  const onCompactContext = useCallback(
    (sessionId: string) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (current && remoteProjectFor(current.cwd))
        return remoteSessionActions(sessionId)?.compact() ?? false;
      if (!current || current.busy || current.worktreeRemoved) return false;
      if (!canCompactHarnessContext(current.harness)) {
        const unsupported = sessionsRef.current.map((session) =>
          session.id === sessionId
            ? applyHarnessEvent(session, {
                type: "status",
                text: `${HARNESS_TITLE[current.harness]} does not support manual context compaction.`,
              })
            : session,
        );
        sessionsRef.current = unsupported;
        syncDockBadge(unsupported);
        setSessions(unsupported);
        return true;
      }

      const gen = (turnGen.current.get(sessionId) ?? 0) + 1;
      turnGen.current.set(sessionId, gen);
      const started = sessionsRef.current.map((session) =>
        session.id === sessionId
          ? applyHarnessEvent(
              { ...session, busy: true },
              { type: "status", text: "Compacting context…" },
            )
          : session,
      );
      sessionsRef.current = started;
      syncDockBadge(started);
      setSessions(started);

      void (async () => {
        try {
          await compactHarnessContext(
            await prepareNativeInput(current.harness, {
              harness: current.harness,
              sessionId,
              cwd: sessionWorkCwd(current),
              model: current.model,
              modelSettings: current.modelSettings,
              providerAccountId: supportsProviderAccounts(current.harness)
                ? (current.providerAccountId ??
                  selectedProviderAccountId(current.harness, current.cwd))
                : undefined,
              runtimeMode: current.runtimeMode,
              ephemeral: current.ephemeral === true,
              codexStore: isMonoSession(sessionId) ? "mono" : undefined,
              controlsAgents:
                isMonoSession(sessionId) ||
                operatorEnabledInThread(current.blocks) ||
                orchestrator.run(sessionId)?.status === "active",
              leadsAgents: orchestrator.run(sessionId)?.status === "active",
              onEvent: (event) => {
                if (
                  event.type === "remoteControl.changed" ||
                  event.type.startsWith("externalTurn.")
                ) {
                  routeRemoteControlEvent(sessionId, event);
                  return;
                }
                // Fork (L-489): which tasks run in the background belongs to the chat,
                // not to one turn. A newer (even failed) send must not drop it.
                if (outlivesTurn(event)) {
                  enqueueHarnessEvent(sessionId, event);
                  return;
                }
                if (turnGen.current.get(sessionId) !== gen) return;
                enqueueHarnessEvent(sessionId, event);
              },
            }),
          );
          if (turnGen.current.get(sessionId) !== gen) return;
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: "Compacted context",
          });
          // Fork (L-437): the summary may drop the task-list instructions.
          forgetTasksContext(sessionId);
          forgetVisualContext(sessionId);
        } catch (error: unknown) {
          if (turnGen.current.get(sessionId) !== gen) return;
          enqueueHarnessEvent(sessionId, {
            type: "session.error",
            message:
              error instanceof Error
                ? error.message
                : `${current.harness} could not compact this context`,
          });
        } finally {
          if (turnGen.current.get(sessionId) !== gen) return;
          flushHarnessEvents();
          const finished = sessionsRef.current.map((session) =>
            session.id === sessionId ? { ...session, busy: false } : session,
          );
          sessionsRef.current = finished;
          syncDockBadge(finished);
          setSessions(finished);
        }
      })();
      return true;
    },
    [enqueueHarnessEvent, flushHarnessEvents, routeRemoteControlEvent],
  );

  const onStop = useCallback(
    (sessionId: string, managed = false) => {
      if (!managed) finishGoOnRef.current(sessionId, "stopped");
      const remote = sessionsRef.current.find((s) => s.id === sessionId);
      if (remote && remote.queueStatus !== "steering") {
        boardStopRequests.current.set(sessionId, boardRunId(remote));
        void recordBoardOutcome(remote, "stopped", "Stopped by you").catch(
          () => {},
        );
      }
      if (remote && remoteProjectFor(remote.cwd)) {
        remoteSessionActions(sessionId)?.stop();
        return;
      }
      if (!managed) {
        const stopping = orchestrator.stopForSession(sessionId);
        if (stopping) {
          void stopping.catch(console.error);
          return stopping;
        }
      }
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (session?.queueStatus === "steering") return;
      turnGen.current.set(sessionId, (turnGen.current.get(sessionId) ?? 0) + 1);
      flushHarnessEvents();
      const cancelling = Promise.all(
        (session ? sessionChildHarnesses(session) : []).map(async (id) => {
          try {
            await cancelHarnessTurn(id, sessionId);
          } finally {
            await stopHarnessSession(id, sessionId);
          }
        }),
      );
      const checkpointFinished = session
        ? finishSessionTurn(sessionId, sessionWorkCwd(session), {
            after: cancelling.catch(() => undefined),
          })
        : Promise.resolve();
      void cancelling.catch(console.error);
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s;
          const stopped = stopStreaming(s);
          const completed = isPreparingHandoff(stopped)
            ? completeHandoff(stopped, buildDeterministicHandoff(stopped))
            : stopped;
          const ready = { ...completed, worktreePreparing: undefined };
          return ready.queuedMessages?.length
            ? { ...ready, queueStatus: "paused" }
            : ready;
        }),
      );
      if (session) {
        notifyReviewChanged(sessionId);
        nudgeWorkspace(sessionWorkCwd(session));
        notifyGitChanged();
        nudgeWatchedFiles();
        window.setTimeout(() => nudgeWatchedFiles(), 150);
      } else {
        notifyReviewChanged(sessionId);
      }
      return Promise.all([cancelling, checkpointFinished]);
    },
    [flushHarnessEvents],
  );

  const onReviewFix = useCallback(
    (sessionId: string, issue: ReviewIssue) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      const report = session?.blocks
        .map((block) => block.review)
        .find((candidate) =>
          candidate?.issues.some((item) => item.id === issue.id),
        );
      if (!session || !report) return;
      onSubmit(sessionId, formatReviewFixMessage(report, issue), []);
    },
    [onSubmit],
  );

  const onPullReview = useCallback(
    (item: InboxItem, report: CodeReviewReport) => {
      const cwd = item.projectPath || projectCwd;
      const session = {
        ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
        title: `#${item.number} ${item.title} — CodeRabbit review`,
        blocks: [
          {
            id: crypto.randomUUID(),
            role: "user" as const,
            text: `Pull the CodeRabbit review for ${report.repo}#${report.prNumber}.`,
          },
          {
            id: crypto.randomUUID(),
            role: "assistant" as const,
            text: formatCodeReviewReport(report),
            review: report,
          },
        ],
      };
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setSidebarTab("sessions");
      setSessions((prev) => [...prev, session]);
      const tab = newTab(session.id);
      appendTab(tab, cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
    },
    [appendTab, projectCwd, sessionDefaults?.runtimeMode],
  );

  /**
   * Copy visible history now; provider-owned forks start only on first send.
   */
  const onBranch = useCallback(
    (sessionId: string, turn: Block[]) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (!session) return;
      const newSessionId = crypto.randomUUID();
      const plan = planBranch({ source: session, turn, newSessionId });
      if (!plan) return;
      const forked = {
        ...newSession(
          session.harness,
          session.cwd,
          session.model,
          session.runtimeMode,
          session.modelSettings,
        ),
        id: newSessionId,
        title: `${session.title} (branch)`,
        blocks: plan.blocks,
        ...(plan.kind === "native"
          ? {
              providerAccountId: session.providerAccountId,
              worktreeCwd: session.worktreeCwd,
              branch: session.branch,
            }
          : { composerSeed: plan.bundleText }),
      };
      saveSessionLink(forked.id, { parentId: session.id, relation: "fork" });
      setSessions((prev) => [...prev, forked]);
      const tab = newTab(forked.id);
      appendTab(tab, session.cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
    },
    [appendTab],
  );

  /** A separate saved Chat beside the source, with source context attached per send. */
  const onSidechat = useCallback(
    (sourceId: string, turn: Block[]) => {
      const source = sessionsRef.current.find((s) => s.id === sourceId);
      const lastId = turn.length > 0 ? turn[turn.length - 1]?.id : undefined;
      if (!source || !lastId) return;
      const cwd = source.cwd;
      const session = createSidechatSession(source);
      openSessionBeside(sourceId, session, cwd, true);
    },
    [openSessionBeside],
  );

  /** Updates a Continue card only while it is still the one this job prepares. */
  const settleContinueCard = useCallback(
    (sessionId: string, jobId: string, card: string, note: string) => {
      continueJobs.current.get(jobId)?.settle(card);
      setSessions((prev) =>
        prev.map((session) => {
          const current = session.handoffCard;
          if (session.id !== sessionId || current?.jobId !== jobId) return session;
          return {
            ...session,
            handoffCard: {
              ...current,
              brief: card,
              status: "ready" as const,
              note,
              tokens: estimateTokens(card),
              jobId: undefined,
            },
          };
        }),
      );
    },
    [],
  );

  /** Continue mode (L-189): a new chat beside, with a context card sent with the first message. */
  const onContinue = useCallback(
    (sourceId: string, choice: ContinueChoice, turn: Block[]) => {
      const source = sessionsRef.current.find((session) => session.id === sourceId);
      if (!source || source.worktreeRemoved) return;
      const { harness, model } = choice.target;
      // Operator works in Interactive Claude too (L-467), so the choice stands (L-543).
      const settings = mergeModelSettings(
        resolveModel(harness, model),
        choice.target.modelSettings,
      );
      // The chosen account, if it still exists (L-193); otherwise the default.
      const accountId =
        choice.accountId &&
        supportsProviderAccounts(harness) &&
        providerAccountExists(harness, choice.accountId)
          ? choice.accountId
          : undefined;
      const display = sessionDisplayTitle(source.title, source.harness);
      const title = display === "New session" ? HANDOFF_TITLE : display;

      // Same provider and account: a native fork keeps the full history, so no
      // card is needed. Another account has its own history store. A chat
      // whose provider history was deleted (L-484) can only carry a card.
      if (
        !turnLostHistory(turn) &&
        harness === source.harness &&
        (accountId === undefined ||
          sameProviderAccountId(accountId, source.providerAccountId))
      ) {
        const newSessionId = crypto.randomUUID();
        const plan = planBranch({ source, turn, newSessionId });
        if (plan?.kind === "native") {
          const forked = {
            ...newSession(harness, source.cwd, model, source.runtimeMode, settings),
            id: newSessionId,
            title: formatSessionTitle(harness, title),
            blocks: plan.blocks,
            providerAccountId: source.providerAccountId,
            worktreeCwd: source.worktreeCwd,
            branch: source.branch,
          };
          saveSessionLink(forked.id, { parentId: source.id, relation: "fork" });
          openSessionBeside(sourceId, forked, source.cwd, true);
          return;
        }
      }

      const cwd = sessionWorkCwd(source);
      const from = harnessForTurn(source.blocks, turn, source.harness);
      const sliced = sessionThroughTurn(source, turn);
      const quick = buildQuickCard(continueFacts(sliced.blocks, cwd));
      const preparing = choice.preset !== "quick";
      const jobId = crypto.randomUUID();
      const session = {
        ...newSession(harness, source.cwd, model, source.runtimeMode),
        ...(accountId ? { providerAccountId: accountId } : {}),
        worktreeCwd: source.worktreeCwd,
        branch: source.branch,
        modelSettings: settings,
        title: formatSessionTitle(harness, title),
        handoffCard: {
          ...buildHandoffComposerCard({
            from,
            to: harness,
            brief: quick,
            userRequest: turnUserRequest(turn),
            files: turnEditedFiles(sliced.blocks, cwd),
          }),
          brief: quick,
          kind: "continue" as const,
          ...(preparing
            ? { status: "preparing" as const, jobId }
            : { status: "ready" as const, note: "Quick card", tokens: estimateTokens(quick) }),
        },
      };
      if (preparing) {
        let settle: (card: string) => void = () => undefined;
        const promise = new Promise<string>((resolve) => {
          let done = false;
          settle = (card) => {
            if (done) return;
            done = true;
            resolve(card);
          };
        });
        continueJobs.current.set(jobId, { promise, settle });
        void prepareContinueCard({
          blocks: sliced.blocks,
          cwd,
          choice,
          sourceHarness: from,
        }).then((result) => settleContinueCard(session.id, jobId, result.card, result.note));
      }
      openSessionBeside(sourceId, session, source.cwd, true);
    },
    [openSessionBeside, settleContinueCard],
  );

  const onUseQuickCard = useCallback(
    (sessionId: string) => {
      const card = sessionsRef.current.find((session) => session.id === sessionId)?.handoffCard;
      if (card?.kind !== "continue" || card.status !== "preparing" || !card.jobId) return;
      settleContinueCard(sessionId, card.jobId, card.brief, "Quick card");
    },
    [settleContinueCard],
  );

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      const focusedBusySessionId = () => {
        const agentId = monoViewIdRef.current;
        if (agentId) {
          return sessionsRef.current.find((session) => session.id === agentId)
            ?.busy
            ? agentId
            : undefined;
        }
        return focusedBusyAgentSessionId(
          activeTabIdRef.current,
          tabsRef.current,
          sessionsRef.current,
          projectTerminalFocusedRef.current,
        );
      };
      const target = event.target instanceof Element ? event.target : null;
      const inTerminal = Boolean(target?.closest(".monocode-terminal"));
      const activeTabId = activeTabIdRef.current;
      const sessionId = focusedBusySessionId();
      if (
        !sessionId ||
        !shouldStopFocusedTurnOnEscape(event, {
          inTerminal,
          focusedSessionBusy: true,
        })
      ) {
        return;
      }

      // Other surfaces (drag/reorder included) can claim Escape later in the
      // same keydown dispatch. Defer the destructive stop until every handler
      // has had a chance to preventDefault, then verify focus did not move.
      deferUnhandledEscape(event, () => {
        const stillFocusedSessionId = focusedBusySessionId();
        if (
          activeTabIdRef.current !== activeTabId ||
          stillFocusedSessionId !== sessionId
        ) {
          return;
        }
        onStop(sessionId);
      });
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onStop]);

  const onApproval = useCallback(
    (
      sessionId: string,
      requestId: number,
      decision: ApprovalDecision,
      scope?: ApprovalScope,
    ) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (!session || session.worktreeRemoved) return;
      // An approval a habit's hidden run asked for, put to the user in the
      // Mono's chat: answer the run, and settle the question in the chat.
      if (isMonoSession(sessionId)) {
        const asked = session.blocks.find(
          (block) => block.monoHabit && block.approval?.requestId === requestId,
        );
        if (asked) {
          const relay = takeRelayedApproval(sessionId, requestId);
          const run = relay
            ? sessionsRef.current.find((s) => s.id === relay.runId)
            : undefined;
          if (relay && run)
            respondHarnessApproval(
              run.harness,
              run.id,
              relay.requestId,
              decision,
              scope,
            );
          decideMonoBlockRef.current(
            sessionId,
            asked.id,
            relay && run
              ? decision === "deny"
                ? "deny"
                : "allow"
              : "cancelled",
          );
          return;
        }
      }
      if (remoteProjectFor(session.cwd)) {
        remoteSessionActions(sessionId)?.approve(requestId, decision);
        return;
      }
      respondHarnessApproval(
        session.harness,
        sessionId,
        requestId,
        decision,
        scope,
      );
    },
    [],
  );
  mobileApprove.current = onApproval;

  const onQuestionReply = useCallback(
    (sessionId: string, requestId: number, reply: UserQuestionReply) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (!session || session.worktreeRemoved) return;
      if (remoteProjectFor(session.cwd)) {
        remoteSessionActions(sessionId)?.answer(requestId, reply);
        return;
      }
      respondHarnessQuestion(session.harness, sessionId, requestId, reply);
    },
    [],
  );

  const onFormReply = useCallback(
    (sessionId: string, requestId: number, reply: McpFormReply) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (!session || session.worktreeRemoved) return;
      respondHarnessForm(session.harness, sessionId, requestId, reply);
    },
    [],
  );

  const onQuestionInteraction = useCallback(
    (sessionId: string, requestId: number) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (session && remoteProjectFor(session.cwd)) return;
      if (session && !session.worktreeRemoved)
        keepHarnessQuestionOpen(session.harness, sessionId, requestId);
    },
    [],
  );

  const onOpenApprovalSession = useCallback(
    (sessionId: string, intent?: { altKey?: boolean }) => {
      const parentId =
        sessionsRef.current.find((session) => session.id === sessionId)
          ?.orchestrationLeadId ?? orchestrator.forSession(sessionId)?.leadId;
      if (parentId && parentId !== sessionId) {
        setInspectedWorkerId(sessionId);
        if (!focusOpenSession(parentId))
          void onSelectHistorySession(parentId, intent);
      } else if (!focusOpenSession(sessionId)) {
        void onSelectHistorySession(sessionId, intent);
      }
    },
    [focusOpenSession, onSelectHistorySession],
  );

  // The title-bar notification panel (L-91) asks to open a chat by id.
  useEffect(() => {
    const onOpen = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const sessionId: unknown = event.detail;
      if (typeof sessionId === "string" && sessionId)
        onOpenApprovalSession(sessionId);
    };
    window.addEventListener(OPEN_NOTIFICATION_SESSION_EVENT, onOpen);
    return () =>
      window.removeEventListener(OPEN_NOTIFICATION_SESSION_EVENT, onOpen);
  }, [onOpenApprovalSession]);

  useEffect(() => {
    setSessions((prev) => attachOrchestrationWorkers(prev, orchestrationRuns));
  }, [orchestrationRuns]);

  useEffect(() => {
    const next = consolidateOrchestrationTabs(
      tabs,
      activeTabId,
      orchestrationRuns,
    );
    if (next.tabs !== tabs) setTabs(next.tabs);
    if (next.activeTabId !== activeTabId) setActiveTabId(next.activeTabId);
  }, [tabs, activeTabId, orchestrationRuns]);

  useLayoutEffect(() => {
    orchestrator.bind({
      session: (id) => sessionsRef.current.find((session) => session.id === id),
      sessions: () => sessionsRef.current,
      choices: () =>
        HARNESSES.filter(isHarnessAvailable).map((harness) => ({
          harness,
          models: modelsFor(harness).map(({ id, name }) => ({ id, name })),
        })),
      createWorker: async (run, task) => {
        const projectCwd = orchestrationProjectCwd(run);
        const leadCheckoutCwd = orchestrationCheckoutCwd(run);
        const lead = sessionsRef.current.find(
          (session) => session.id === run.leadId,
        );
        if (!lead) throw new Error("Lead session is unavailable");
        const workspace =
          task.workspacePolicy === "shared"
            ? workspaceIdentity(projectCwd, leadCheckoutCwd)
            : task.workspace
              ? await listWorktrees(leadCheckoutCwd).then((listed) => {
                  const tree = listed.worktrees.find(
                    (entry) =>
                      pathKey(entry.path) ===
                      pathKey(task.workspace!.checkoutCwd),
                  );
                  if (!tree)
                    throw new Error(
                      "This worker's retained worktree is missing. Its saved changes cannot be retried automatically.",
                    );
                  return workspaceIdentity(
                    projectCwd,
                    tree.path,
                    tree.branch ?? task.workspace!.branch,
                  );
                })
              : await createOrchestrationWorktree(
                  leadCheckoutCwd,
                  orchestrationWorktreeBranchName(task.id),
                ).then((tree) =>
                  workspaceIdentity(
                    projectCwd,
                    tree.path,
                    tree.branch ?? undefined,
                  ),
                );
        const checkoutCwd = workspace.checkoutCwd;
        const scratchDir = await invoke<string>("control_attach_worker", {
          leadId: run.leadId,
          sessionId: task.sessionId,
        });
        const existing = sessionsRef.current.find(
          (session) => session.id === task.sessionId,
        );
        if (existing) {
          if (
            existing.harness !== task.harness ||
            existing.model !== task.model ||
            !sameProjectPath(existing.cwd, projectCwd) ||
            (!existing.worktreeRemoved &&
              !sameProjectPath(sessionWorkCwd(existing), checkoutCwd))
          )
            throw new Error(
              "This worker's configuration changed. Restore its approved harness, model and project before retrying.",
            );
          // The lead's runtime mode governs its agents, including across a
          // change mid-run: auto stays auto, supervised asks the lead.
          const synced = {
            ...existing,
            cwd: projectCwd,
            worktreeCwd: sameProjectPath(projectCwd, checkoutCwd)
              ? undefined
              : checkoutCwd,
            branch: workspace.branch,
            worktreeRemoved: false,
            runtimeMode: lead.runtimeMode,
            orchestrationLeadId: run.leadId,
          };
          await upsertSession(synced);
          const next = sessionsRef.current.map((session) =>
            session.id === synced.id ? synced : session,
          );
          sessionsRef.current = next;
          setSessions(next);
          return { scratchDir, workspace };
        }
        const restored = await getSession(task.sessionId);
        if (
          restored &&
          (restored.harness !== task.harness || restored.model !== task.model)
        )
          throw new Error(
            "The saved worker no longer matches its approved model. Create a new assignment.",
          );
        const fresh = {
          ...newSession(task.harness, projectCwd, task.model, lead.runtimeMode),
          ...(sameProjectPath(projectCwd, checkoutCwd)
            ? {}
            : { worktreeCwd: checkoutCwd, branch: workspace.branch }),
          ...(task.modelSettings
            ? {
                modelSettings: mergeModelSettings(
                  resolveModel(task.harness, task.model),
                  task.modelSettings,
                ),
              }
            : {}),
        };
        const base = restored
          ? {
              ...restored,
              busy: false,
              cwd: projectCwd,
              worktreeCwd: sameProjectPath(projectCwd, checkoutCwd)
                ? undefined
                : checkoutCwd,
              branch: sameProjectPath(projectCwd, checkoutCwd)
                ? undefined
                : workspace.branch,
              worktreeRemoved: false,
              runtimeMode: lead.runtimeMode,
            }
          : {
              ...fresh,
              id: task.sessionId,
              title: task.title,
            };
        const worker = { ...base, orchestrationLeadId: run.leadId };
        if (worker.providerSessionId)
          bindHarnessSession(
            worker.harness,
            worker.id,
            worker.providerSessionId,
            sessionWorkCwd(worker),
            worker.providerAccountId,
            worker.blocks,
          );
        await upsertSession(worker);
        const next = [...sessionsRef.current, worker];
        sessionsRef.current = next;
        setSessions(next);
        // Workers belong to the lead's agent panel; no workspace tab is created.
        return { scratchDir, workspace };
      },
      integrateWorker: async (run, task) => {
        const fromCwd = task.workspace?.checkoutCwd;
        if (!fromCwd)
          throw new Error("This worker's isolated checkout is unavailable");
        const session = sessionsRef.current.find(
          (entry) => entry.id === task.sessionId,
        );
        if (session)
          await Promise.all(
            sessionChildHarnesses(session).map((harness) =>
              stopHarnessSession(harness, task.sessionId),
            ),
          );
        await invoke("harness_kill", { sessionId: task.sessionId });
        await invoke("control_turn_finished", { sessionId: task.sessionId });
        await flushSessionCheckpoint(task.sessionId);
        const listed = await listWorktrees(orchestrationCheckoutCwd(run));
        const workerTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, fromCwd),
        );
        const leadTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, orchestrationCheckoutCwd(run)),
        );
        if (!workerTree || !leadTree)
          throw new Error(
            "The worker or lead checkout is no longer registered. The worker worktree was kept.",
          );
        if (workerTree.head !== leadTree.head)
          throw new Error(
            "The worker or lead branch moved while this task was running. The worker worktree was kept for manual review.",
          );
        return applySessionCheckpoint(
          task.sessionId,
          fromCwd,
          orchestrationCheckoutCwd(run),
        );
      },
      cleanupWorker: async (run, task, onlyIfUnchanged) => {
        const workspace = task.workspace;
        if (!workspace || workspace.kind !== "worktree") return true;
        const path = workspace.checkoutCwd;
        await flushSessionCheckpoint(task.sessionId);
        const listed = await listWorktrees(orchestrationCheckoutCwd(run));
        const exists = listed.worktrees.some(
          (tree) => pathKey(tree.path) === pathKey(path),
        );
        if (!exists && onlyIfUnchanged) return false;
        const workerTree = listed.worktrees.find(
          (tree) => pathKey(tree.path) === pathKey(path),
        );
        const leadTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, orchestrationCheckoutCwd(run)),
        );
        if (
          exists &&
          (!workerTree || !leadTree || workerTree.head !== leadTree.head)
        ) {
          if (onlyIfUnchanged) return false;
          throw new Error(
            "The worker or lead branch moved before cleanup. The worker worktree was kept for manual review.",
          );
        }
        if (onlyIfUnchanged) {
          const safe = await sessionCheckpointCleanupSafe(task.sessionId, path);
          if (!safe) return false;
        } else if (exists) {
          // Re-verify immediately before destructive cleanup. The operation is
          // idempotent, so this also finishes a partially applied integration.
          await applySessionCheckpoint(
            task.sessionId,
            path,
            orchestrationCheckoutCwd(run),
          );
        }

        if (exists) {
          onStop(task.sessionId, true);
          const session = sessionsRef.current.find(
            (entry) => entry.id === task.sessionId,
          );
          if (session) {
            await Promise.all(
              sessionChildHarnesses(session).map((harness) =>
                stopHarnessSession(harness, task.sessionId),
              ),
            );
          }
          await invoke("harness_kill", { sessionId: task.sessionId });
          await invoke("control_turn_finished", {
            sessionId: task.sessionId,
          });
          await flushSessionWrites();
          checkOpenWorktreeFiles(path);
          const removed = await removeOrchestrationWorktree(
            orchestrationCheckoutCwd(run),
            path,
          );
          const affected = new Set([task.sessionId, ...removed.sessionIds]);
          sessionsRef.current = sessionsRef.current.map((session) =>
            affected.has(session.id)
              ? detachSessionWorktree(session, removed.projectCwd, path)
              : session,
          );
          setSessions(sessionsRef.current);
          const detachSummary = (entry: SessionSummary) =>
            affected.has(entry.id)
              ? detachSessionWorktree(entry, removed.projectCwd, path)
              : entry;
          setHistory((current) => current.map(detachSummary));
          setStoredLinkedSessions((current) => current.map(detachSummary));
          if (session)
            await Promise.allSettled(
              sessionChildHarnesses(session).map((harness) =>
                forgetHarnessSession(harness, task.sessionId),
              ),
            );
        } else {
          const detached = sessionsRef.current.find(
            (entry) => entry.id === task.sessionId,
          );
          if (detached && !detached.worktreeRemoved) {
            const next = detachSessionWorktree(
              detached,
              orchestrationProjectCwd(run),
              path,
            );
            sessionsRef.current = sessionsRef.current.map((entry) =>
              entry.id === task.sessionId ? next : entry,
            );
            setSessions(sessionsRef.current);
            if (shouldPersistSession(next)) await upsertSession(next);
          }
        }
        if (workspace.branch)
          await removeOrchestrationBranch(
            orchestrationCheckoutCwd(run),
            workspace.branch,
          );
        await forgetSessionCheckpoint(task.sessionId);
        notifyReviewChanged(task.sessionId);
        return true;
      },
      submit: (id, text, done) => {
        void submitWithSettlement({
          submit: (onSettled) => {
            let acceptance: SubmissionAcceptance = false;
            // Commit an immediate turn before another scheduler update. A
            // deferred submission flushes its own turn after synchronization.
            flushSync(() => {
              acceptance = submitSession(id, text, [], {
                managed: true,
                onSettled,
              });
            });
            return acceptance;
          },
          onSettled: done,
          rejectionMessage:
            "The selected agent session could not accept this turn.",
        }).catch(console.error);
      },
      steer: async (id, text) => {
        flushHarnessEvents();
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (!session) throw new Error("This agent is no longer available");
        if (!session.busy)
          throw new Error(
            "This agent is not running a turn; send it a fresh one with message.",
          );
        if (
          !isLiveHarness(session.harness) ||
          !canSteerSession(session)
        )
          throw new Error(
            `${session.harness} cannot take guidance mid-turn. Wait for the turn to finish, then use message.`,
          );
        // Record it on the worker before dispatch, so its own transcript shows
        // why it changed course even if the harness call then fails.
        const next = sessionsRef.current.map((entry) =>
          entry.id === id ? appendSteerUser(entry, text) : entry,
        );
        sessionsRef.current = next;
        setSessions(next);
        await steerHarnessTurn({
          harness: session.harness,
          sessionId: id,
          cwd: sessionWorkCwd(session),
          model: session.model,
          modelSettings: session.modelSettings,
          text,
        });
      },
      respondApproval: (id, requestId, decision) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (session)
          respondHarnessApproval(session.harness, id, requestId, decision);
      },
      answerQuestion: (id, requestId, reply) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (session)
          respondHarnessQuestion(session.harness, id, requestId, reply);
      },
      stop: async (id) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        onStop(id, true);
        try {
          if (session)
            await Promise.all(
              sessionChildHarnesses(session).map((harness) =>
                stopHarnessSession(harness, id),
              ),
            );
        } finally {
          // Also reap processes left behind by a renderer reload, before the
          // corresponding session has been restored in this window.
          await invoke("harness_kill", { sessionId: id });
          await invoke("control_turn_finished", { sessionId: id });
        }
      },
    });
  }, [checkOpenWorktreeFiles, submitSession, onStop, flushHarnessEvents]);

  useEffect(() => {
    orchestrator.sync();
  }, [sessions]);

  const stopSessionRef = useRef(onStop);
  stopSessionRef.current = onStop;
  const removeSessionRef = useRef(onRemoveHistorySession);
  removeSessionRef.current = onRemoveHistorySession;

  useEffect(() => {
    const listening = listen<{
      id: string;
      namespace: string;
      sessionId: string;
      requestId: string;
      action: string;
      input: Record<string, unknown>;
    }>("monocode-control-request", ({ payload }) => {
      const handle = async () => {
        if (payload.namespace === "control") {
          return orchestrator.handle(
            payload.sessionId,
            payload.requestId,
            payload.action,
            payload.input,
          );
        }
        if (payload.namespace !== "app")
          throw new Error("Unknown CLI namespace");
        const source = sessionsRef.current.find(
          (session) => session.id === payload.sessionId,
        );
        if (
          !source ||
          (!isMonoSession(source.id) &&
            !operatorEnabledInThread(source.blocks) &&
            !tasksEnabledInThread(source.blocks)) ||
          operatorRevocations.current.has(source.id) ||
          source.inboxAsk ||
          source.orchestrationLeadId ||
          orchestrator.run(source.id)
        )
          throw new Error("This session cannot use the MonoCode app CLI");
        const key = `${source.id}:${payload.requestId}`;
        const signature = JSON.stringify([payload.action, payload.input]);
        const previous = appReceipts.current.get(key);
        if (previous) {
          if (previous.signature !== signature)
            throw new Error("Request ID was already used with different input");
          return previous.promise;
        }
        const sourceMono =
          monoForSession(source.id) ?? findMono(habitRunMono(source.id) ?? "");
        const canAccessProject = (cwd: string) =>
          canAccessAgentAppProject(source, cwd, sourceMono?.projects);
        const sourceTurn = turnGen.current.get(source.id) ?? 0;
        const sourceTurns = isMonoSession(source.id)
          ? groupMonoTurns(source.blocks)
          : [];
        const sourceTurnId = sourceTurns[sourceTurns.length - 1]?.[0]?.id;
        const rememberSession = (entry: MonoSpawnedSession) => {
          // A habit run is thrown away when it ends; its launches go on the
          // report it posts to the Mono's chat instead.
          if (isHabitRun(source.id)) {
            noteHabitRunLaunch(source.id, entry);
            return;
          }
          if (!sourceTurnId) return;
          const next = sessionsRef.current.map((session) =>
            session.id === source.id
              ? recordMonoSpawnedSession(session, sourceTurnId, entry)
              : session,
          );
          if (
            next.every(
              (session, index) => session === sessionsRef.current[index],
            )
          )
            return;
          sessionsRef.current = next;
          setSessions(next);
        };
        const monitorCompletion = (
          monoId: string,
          sessionId: string,
          requestId: string,
          project: string,
          prompt: string,
        ) => {
          const settle = monoCompletionBatches.current!.watch(
            { monoId, turn: sourceTurn },
            requestId,
            sessionId,
            { awaitAcceptance: true },
          );
          return Object.assign(
            (outcome: ControlOutcome) =>
              settle(
                monoSessionCompletionResult({
                  requestId,
                  sessionId,
                  project,
                  prompt,
                  outcome,
                  session: sessionsRef.current.find(
                    (session) => session.id === sessionId,
                  ),
                }),
              ),
            { accept: settle.accept, discard: settle.discard },
          );
        };
        const dismissCompletion = (sessionId: string) => {
          if (!isMonoSession(source.id)) return;
          monoCompletionBatches.current!.dismissSession(source.id, sessionId);
          flushSync(() =>
            setSessions((previous) =>
              previous.map((session) =>
                session.id === source.id
                  ? dismissQueuedMonoSessionCompletion(session, sessionId)
                  : session,
              ),
            ),
          );
        };
        const promise = handleAgentApp(
          source,
          payload.requestId,
          payload.action,
          payload.input,
          {
            start: async (launch, id, placement, notifyMonoId) => {
              const rememberLaunch = () => {
                const created =
                  sessionsRef.current.find((session) => session.id === id) ??
                  existing;
                const task = withoutSharedNotes(launch.prompt);
                rememberSession({
                  sessionId: id,
                  cwd: created?.cwd ?? launch.cwd,
                  title: created?.title ?? task.trim().slice(0, 300),
                  harness: created?.harness ?? launch.harness,
                  model:
                    created?.model ??
                    resolveModel(launch.harness, launch.model).id,
                  ...(launch.sharedNotes ? { notes: launch.sharedNotes } : {}),
                });
              };
              const open = sessionsRef.current.find(
                (session) => session.id === id,
              );
              const stored = open ? null : await getSession(id);
              const existing = open ?? stored;
              const previous = existing?.blocks.find(
                (block) => block.appRequestId === id,
              );
              if (previous) {
                if (
                  previous.text !== launch.prompt ||
                  (!launch.draft && !!previous.draft)
                )
                  throw new Error(
                    "Request ID was already used for another session launch",
                  );
                rememberLaunch();
                return;
              }
              if (
                existing?.blocks.some(
                  (block) => block.role === "user" && !block.draft,
                )
              ) {
                rememberLaunch();
                return;
              }
              if (existing && sessionDraftBlock(existing))
                throw new Error("Session ID already has a different draft");
              const onSettled = notifyMonoId
                ? monitorCompletion(
                    notifyMonoId,
                    id,
                    id,
                    launch.cwd,
                    withoutSharedNotes(launch.prompt),
                  )
                : undefined;
              try {
                // Started sessions wait in the sidebar, under the session
                // that started them, until the user opens one. Only an
                // explicit split, or a reveal from a regular session, puts
                // one in the workspace.
                await launchQuickSessionRef.current(
                  launch,
                  id,
                  placement,
                  onSettled,
                  !!placement || (!isMonoSession(source.id) && launch.reveal),
                );
                rememberLaunch();
                onSettled?.accept();
              } catch (error) {
                onSettled?.discard();
                throw error;
              }
            },
            isActivityAsk: (id) => isActivityAskSession(id),
            isTasksOnly: (id) => {
              const chat = sessionsRef.current.find((session) => session.id === id);
              return (
                !!chat &&
                !isMonoSession(id) &&
                !operatorEnabledInThread(chat.blocks) &&
                tasksEnabledInThread(chat.blocks)
              );
            },
            taskWritten: (chat, task) => {
              // Reply link: the user turn this write belongs to (no schema change).
              const turnId = latestUserTurnId(
                sessionsRef.current.find((session) => session.id === chat.id)
                  ?.blocks ?? chat.blocks,
              );
              if (!turnId) return;
              void updateSessionPanel(chat.id, (data) =>
                linkTaskTurn(data, task.id, turnId),
              ).catch(() => undefined);
            },
            activity: {
              tzOffsetMin: () => tzOffsetMinutes(),
              read: async (request) => {
                const range = request.range;
                const wantsAw =
                  request.include.has("apps") ||
                  request.include.has("sites") ||
                  request.include.has("meetings");
                const [log, aw, phone] = await Promise.all([
                  loadActivityLog(range),
                  wantsAw
                    ? loadActivityWatch(range).catch(() => null)
                    : Promise.resolve(null),
                  request.include.has("phone")
                    ? loadPhoneSummary(range).catch(() => null)
                    : Promise.resolve(null),
                ]);
                return buildActivityReadResult(log, aw, phone, request);
              },
            },
            whiteboard: {
              draw: (input) => {
                openWhiteboardRef.current();
                return requestWhiteboardDraw(input);
              },
              read: readWhiteboard,
            },
            whiteboardSheetOf: (id) => whiteboardChatSheet(id),
            resources: resourcesToolHost,
            clickup: {
              linkedProject: () => loadClickupConfig().projectPath,
              run: (action, input) =>
                runClickupAction(action, input, {
                  lists: loadClickupConfig().lists,
                  store: clickupStore,
                  api: clickupApi,
                }),
            },
            sessions: async (cwd): Promise<AppSessionListing[]> => {
              const stored = await listSessionsByProject(cwd);
              const byId = new Map<string, AppSessionListing>();
              for (const session of stored) {
                if (session.orchestrationLeadId) continue;
                byId.set(session.id, {
                  id: session.id,
                  title: session.title,
                  harness: session.harness,
                  model: session.model,
                  busy: false,
                  hasDraft: !!session.draft,
                  archived: !!session.archived,
                });
              }
              for (const session of sessionsRef.current) {
                if (
                  session.orchestrationLeadId ||
                  isHabitRun(session.id) ||
                  !sameProjectPath(session.cwd, cwd)
                )
                  continue;
                byId.set(session.id, {
                  id: session.id,
                  title: session.title,
                  harness: session.harness,
                  model: session.model,
                  busy: !!session.busy,
                  hasDraft: !!sessionDraftBlock(session),
                  archived: byId.get(session.id)?.archived ?? false,
                });
              }
              return [...byId.values()];
            },
            session: async (id) => {
              const target =
                sessionsRef.current.find((session) => session.id === id) ??
                (await getSession(id));
              return target &&
                !target.orchestrationLeadId &&
                canAccessProject(target.cwd)
                ? target
                : null;
            },
            readConversation: async (target, options) =>
              isMonoSession(target.id)
                ? readMonoConversation(target, options)
                : sessionConversationPage(target, options),
            send: async (id, prompt, requestId, notifyMonoId) => {
              const target = await ensureOpenSessionRef.current(id);
              if (
                !target ||
                target.orchestrationLeadId ||
                !canAccessProject(target.cwd) ||
                orchestrator.run(id)
              )
                throw new Error("Session is unavailable in this project");
              const rememberFollowUp = () => {
                const current =
                  sessionsRef.current.find((session) => session.id === id) ??
                  target;
                rememberSession({
                  sessionId: id,
                  cwd: current.cwd,
                  title: current.title,
                  harness: current.harness,
                  model: current.model,
                });
              };
              const previous = target.blocks.find(
                (block) => block.appRequestId === requestId,
              );
              if (previous) {
                if (previous.text !== prompt)
                  throw new Error(
                    "Request ID was already used with another prompt",
                  );
                if (previous.draft)
                  throw new Error("Request ID belongs to an unsent draft");
                rememberFollowUp();
                return { alreadySubmitted: true };
              }
              if (target.busy)
                throw new Error("Session is busy; try again when it finishes");
              if (sessionDraftBlock(target))
                throw new Error(
                  "Session already has a draft; send or remove it first",
                );
              const onSettled = notifyMonoId
                ? monitorCompletion(
                    notifyMonoId,
                    id,
                    requestId,
                    target.cwd,
                    prompt,
                  )
                : undefined;
              const accepted = onSettled
                ? await submitWithSettlement({
                    submit: (onSettled) =>
                      submitSessionRef.current(id, prompt, [], {
                        appRequestId: requestId,
                        onSettled,
                      }),
                    onSettled,
                    rejectionMessage:
                      "The monitored follow-up could not start.",
                  })
                : await submitSessionRef.current(id, prompt, [], {
                    appRequestId: requestId,
                  });
              if (!accepted) {
                onSettled?.discard();
                throw new Error("Session could not accept the follow-up");
              }
              rememberFollowUp();
              onSettled?.accept();
              return { alreadySubmitted: false };
            },
            draft: async (id, prompt, requestId) => {
              const target = await ensureOpenSessionRef.current(id);
              if (
                !target ||
                target.orchestrationLeadId ||
                !canAccessProject(target.cwd) ||
                orchestrator.run(id)
              )
                throw new Error("Session is unavailable in this project");
              const previous = target.blocks.find(
                (block) => block.appRequestId === requestId,
              );
              if (previous) {
                if (previous.text !== prompt)
                  throw new Error(
                    "Request ID was already used with another prompt",
                  );
                return { alreadySaved: true, draft: !!previous.draft };
              }
              if (target.busy)
                throw new Error("Session is busy; try again when it finishes");
              if (sessionDraftBlock(target))
                throw new Error(
                  "Session already has a draft; send or remove it first",
                );
              const saved = flushSync(() =>
                saveDraftRef.current(id, prompt, [], requestId),
              );
              if (!saved) throw new Error("Session could not accept a draft");
              return { alreadySaved: false, draft: true };
            },
            stop: async (id) => {
              if (
                removingSessionIds.current.has(id) ||
                switchingWorktrees.current.has(id)
              )
                throw new Error(
                  "Session is being removed or changing worktrees",
                );
              const target = sessionsRef.current.find(
                (session) => session.id === id,
              );
              if (!target) {
                dismissCompletion(id);
                return;
              }
              if (
                target.orchestrationLeadId ||
                !canAccessProject(target.cwd) ||
                isMonoSession(id) ||
                isHabitRun(id)
              )
                throw new Error("Session is unavailable in this project");
              await flushSync(() => stopSessionRef.current(id));
              flushHarnessEvents();
              dismissCompletion(id);
            },
            remove: async (id, mode) => {
              const target = await ensureOpenSessionRef.current(id);
              if (
                !target ||
                target.orchestrationLeadId ||
                !canAccessProject(target.cwd) ||
                isMonoSession(id) ||
                isHabitRun(id)
              )
                throw new Error("Session is unavailable in this project");
              const removed = await removeSessionRef.current(
                id,
                mode,
                true,
                "cli",
              );
              if (!removed)
                throw new Error(
                  `Session could not be ${mode === "archive" ? "archived" : "deleted"}; another session operation is in progress`,
                );
              dismissCompletion(id);
            },
            worktrees: (cwd) => listWorktrees(cwd),
            createWorktree: (cwd, branch, base, existing) =>
              createWorktree(cwd, branch, base, existing),
            sessionManager: todoManagerRef.current!,
            tasks: loadTasks,
            task: getTask,
            saveTask: upsertTask,
            updateTask,
            deleteTask,
            notes: () => invoke("notes_list"),
            note: (id) => invoke("notes_get", { id }),
            saveNote: async (note) => {
              const saved = await upsertNote(note);
              window.dispatchEvent(new Event(NOTES_CHANGED_EVENT));
              return saved;
            },
            artifacts: () => invoke("artifacts_list"),
            artifact: getArtifact,
            saveArtifact,
            postArtifact: async (sessionId, card) => {
              const latest = sessionsRef.current.find(
                (session) => session.id === sessionId,
              );
              const anchor =
                sourceTurnId ??
                latest?.blocks
                  .slice()
                  .reverse()
                  .find((block) => block.role === "user")?.id;
              if (
                !latest ||
                !anchor ||
                !latest.blocks.some((block) => block.id === anchor)
              )
                throw new Error(
                  "The artifact's conversation turn is no longer available",
                );
              const updated = recordArtifactCard(latest, anchor, card);
              sessionsRef.current = sessionsRef.current.map((session) =>
                session.id === sessionId ? updated : session,
              );
              setSessions(sessionsRef.current);
              if (!isHabitRun(sessionId)) await upsertSession(updated);
            },
            isMono: (id) => isMonoSession(id),
            isHabitRun: (id) => isHabitRun(id),
            monoOf: (id) => {
              const mono =
                monoForSession(id) ?? findMono(habitRunMono(id) ?? "");
              return (
                mono && {
                  id: mono.id,
                  projects: mono.projects,
                  showStartedSessionsInSidebar:
                    mono.showStartedSessionsInSidebar,
                  ...(mono.useSidebarFolders
                    ? {
                        folder: {
                          name: monoLook(mono).name,
                          color: mono.color,
                        },
                      }
                    : {}),
                }
              );
            },
            habits: { load: loadHabits, update: updateHabits },
            agentFiles: (monoId) => loadMonoFiles(monoId),
            readAgentFile: (monoId, path) => readAgentFile(monoId, path),
            writeAgentFile: (monoId, path, text, hash) =>
              writeAgentFile(monoId, path, text, hash),
          },
        );
        appReceipts.current.set(key, { signature, promise });
        void promise.catch(() => {
          if (appReceipts.current.get(key)?.promise === promise)
            appReceipts.current.delete(key);
        });
        if (appReceipts.current.size > 256) {
          const first = appReceipts.current.keys().next().value;
          if (first) appReceipts.current.delete(first);
        }
        return promise;
      };
      void handle()
        .then(
          (result) =>
            invoke("control_reply", {
              id: payload.id,
              response: { ok: true, result },
            }),
          (error: unknown) =>
            invoke("control_reply", {
              id: payload.id,
              response: {
                ok: false,
                error: error instanceof Error ? error.message : String(error),
              },
            }),
        )
        .catch(console.error);
    });
    return () => {
      void listening.then((unlisten) => unlisten());
    };
  }, []);

  const confirmingOrchestration = useRef(new Set<string>());
  const queueWorkerPanes = useCallback(
    (workers: OrchestrationWorkerDetail[]) => {
      // Finished workers are not open; load stored transcripts before the
      // tabs appear so the pane does not flash the empty state.
      void prepareOrchestrationWorkerDetails(workers, {
        openLead: async (leadId) => {
          if (!focusOpenSession(leadId)) await onSelectHistorySession(leadId);
        },
        openWorker: ensureOpenSession,
        hasSession: (id) =>
          sessionsRef.current.some((session) => session.id === id),
      })
        .then((request) => {
          if (request?.workers.length) setWorkerDetailRequest(request);
        })
        .catch(console.error);
    },
    [ensureOpenSession, focusOpenSession, onSelectHistorySession],
  );
  const onOpenWorkerDetails = useCallback(
    (worker: OrchestrationWorkerDetail) => {
      setInspectedWorkerId(worker.sessionId);
      queueWorkerPanes([worker]);
    },
    [queueWorkerPanes],
  );
  useEffect(() => {
    if (!workerDetailRequest) return;
    const { leadId, workers } = workerDetailRequest;
    const tab = tabs.find((entry) => leafIds(entry.layout).includes(leadId));
    if (!tab) {
      // Still opening: this runs again on the commit that lands the lead. If
      // the lead never arrived at all, drop the request rather than let it
      // fire against some later tab change.
      if (!sessionsRef.current.some((entry) => entry.id === leadId)) {
        setWorkerDetailRequest(null);
      }
      return;
    }
    setWorkerDetailRequest(null);
    // Every agent of a run shares one pane, the way files do: `openEditorTab`
    // focuses an open tab, adds to the pane already beside the lead, or splits
    // one off when there is none.
    const cwd =
      sessionsRef.current.find((entry) => entry.id === leadId)?.cwd ??
      projectCwdRef.current;
    const files = workers.map((worker) =>
      newAgentTab(worker.title, cwd, {
        sessionId: worker.sessionId,
        leadId,
        harness: worker.harness,
      }),
    );
    setTabs((prev) =>
      prev.map((entry) => {
        if (entry.id !== tab.id) return entry;
        const opened = files.reduce(
          (next, file) => openEditorTab(next, file),
          entry,
        );
        // Leave the first worker focused so View agents lands on the start
        // of the run rather than the last tab added.
        return files[0] ? openEditorTab(opened, files[0]) : opened;
      }),
    );
    setActiveTabId(tab.id);
    setComposerFocused(false);
  }, [tabs, workerDetailRequest]);
  const orchestrationWorkers = useMemo(
    () => ({
      selectedId: inspectedWorkerId,
      inspect: setInspectedWorkerId,
      openDetails: onOpenWorkerDetails,
    }),
    [inspectedWorkerId, onOpenWorkerDetails],
  );
  const updateOrchestrationCard = useCallback(
    (leadId: string, blockId: string, proposal: OrchestrationProposal) => {
      const next = sessionsRef.current.map((session) =>
        session.id === leadId
          ? withOrchestrationProposal(session, blockId, proposal)
          : session,
      );
      sessionsRef.current = next;
      setSessions(next);
      return next.find((session) => session.id === leadId);
    },
    [],
  );
  const orchestrationActions = useMemo(
    () => ({
      open: onOpenApprovalSession,
      openAgents: queueWorkerPanes,
      update: (
        leadId: string,
        blockId: string,
        edited: OrchestrationProposal,
      ) => {
        const session = sessionsRef.current.find(
          (entry) => entry.id === leadId,
        );
        const proposal = session?.blocks.find(
          (block) => block.id === blockId,
        )?.orchestration;
        if (
          !session ||
          session.busy ||
          proposal?.status !== "ready" ||
          confirmingOrchestration.current.has(leadId)
        )
          return;
        // Keep the discovered catalog authoritative while allowing task and parallelism edits.
        const settings = validateOrchestrationSettings({
          ...proposal.settings,
          maxWorkers: edited.settings.maxWorkers,
        });
        updateOrchestrationCard(leadId, blockId, {
          ...proposal,
          settings,
          tasks: edited.tasks,
        });
      },
      confirm: async (leadId: string, blockId: string) => {
        if (confirmingOrchestration.current.has(leadId)) return;
        confirmingOrchestration.current.add(leadId);
        let proposal: OrchestrationProposal | undefined;
        try {
          await orchestrator.hydrate(leadId);
          const session = sessionsRef.current.find(
            (entry) => entry.id === leadId,
          );
          proposal = session?.blocks.find(
            (block) => block.id === blockId,
          )?.orchestration;
          if (!session || session.busy || proposal?.status !== "ready")
            throw new Error(
              "Wait for the proposal to finish before confirming.",
            );
          if (
            session.harness !== proposal.author.harness ||
            session.model !== proposal.author.model
          )
            throw new Error(
              "The lead model has changed. Switch back to the model shown on this card, or generate a new proposal.",
            );
          const starting = updateOrchestrationCard(leadId, blockId, {
            ...proposal,
            status: "starting",
          })!;
          // Save the edited card before anything can execute.
          await upsertSession(starting);
          await orchestrator.startApproved(leadId, blockId, proposal);
          updateOrchestrationCard(leadId, blockId, {
            ...proposal,
            status: "approved",
          });
        } catch (error) {
          if (proposal)
            updateOrchestrationCard(leadId, blockId, {
              ...proposal,
              status: "ready",
            });
          throw error;
        } finally {
          confirmingOrchestration.current.delete(leadId);
        }
      },
      retry: (leadId: string, blockId: string) => {
        const session = sessionsRef.current.find(
          (entry) => entry.id === leadId,
        );
        const proposal = session?.blocks.find(
          (block) => block.id === blockId,
        )?.orchestration;
        if (!session || session.busy || !proposal) return;
        onSubmit(leadId, proposal.request, [], {
          intent: "orchestrate",
          orchestrationRetry: proposal,
        });
      },
    }),
    [
      onOpenApprovalSession,
      queueWorkerPanes,
      onSubmit,
      updateOrchestrationCard,
    ],
  );

  const onSelectLiveAgent = useCallback(
    (sessionId: string, intent?: { altKey?: boolean }) => {
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      onOpenApprovalSession(sessionId, intent);
    },
    [onOpenApprovalSession],
  );

  const orderedTitleTabs: TitleTab[] = orderByIds(
    [
      ...deckProjectTabs.map((tab) =>
        toTitleTab(tab, sessions, dirtyFiles, unseenFinishedIds),
      ),
      ...(insetLayout
        ? openAppViews
            .filter(
              (view) =>
                (view !== "notes" || notesEnabled) &&
                (view !== "activity" || trackerEnabled) &&
                (view !== "learn" || learnEnabled),
            )
            .map((view): TitleTab => ({
              id: appViewTabId(view),
              appView: view,
              project: "",
              title: APP_VIEW_LABELS[view],
              more: [],
              sessionCount: 0,
              harnesses: [],
              busyHarnesses: [],
              files: [],
            }))
        : []),
      ...shownMonoTabs.flatMap((monoId): TitleTab[] => {
        const mono = findMono(monoId);
        // Like the sidebar's Monos, a Mono's tab shows in the projects it
        // works on; it keeps its place for when the project comes back.
        if (!mono || !monoWorksOn(mono, sidebarCwd)) return [];
        const look = monoLook(mono);
        const session = mono.sessionId
          ? sessions.find((entry) => entry.id === mono.sessionId)
          : undefined;
        return [
          {
            id: monoTabId(monoId),
            mono: {
              mascot: look.mascot,
              color: look.color,
              status: session ? monoState(session).status : "idle",
            },
            project: "",
            title: look.name,
            more: [],
            sessionCount: 0,
            harnesses: [],
            busyHarnesses: [],
            files: [],
          },
        ];
      }),
    ],
    insetLayout ? titleTabOrder : [],
  );
  // Like a browser, a Mono or app tab can be the only tab. The project's lone
  // blank session tab stays underneath, out of the strip, until closing the
  // last of them shows it again.
  const shownViewTabId = settingsOpen
    ? undefined
    : monoCovers
      ? monoViewTabId
      : activeAppView
        ? appViewTabId(activeAppView)
        : undefined;
  const placeholderTab =
    insetLayout &&
    shownViewTabId &&
    orderedTitleTabs.some((tab) => tab.id === shownViewTabId) &&
    deckProjectTabs.length === 1 &&
    isBlankWorkspaceTab(deckProjectTabs[0], sessions)
      ? deckProjectTabs[0].id
      : undefined;
  const nextTitleTabs = placeholderTab
    ? orderedTitleTabs.filter((tab) => tab.id !== placeholderTab)
    : orderedTitleTabs;
  tabProjectsRef.current = new Map(
    nextTitleTabs.map((tab) => [tab.id, tab.project]),
  );
  const titleTabsRef = useRef(nextTitleTabs);
  if (!titleTabsEqual(titleTabsRef.current, nextTitleTabs)) {
    titleTabsRef.current = nextTitleTabs;
  }
  const titleTabs = titleTabsRef.current;

  // `history` now spans every visited project; consumers that expect the
  // current project only get this slice.
  const projectHistory = useMemo(
    () => history.filter((entry) => sameProjectPath(entry.cwd, sidebarCwd)),
    [history, sidebarCwd],
  );

  const sidebarHistoryRows = useMemo(
    () =>
      historyWithLiveSessions(
        history,
        // A habit's hidden run is never one of the project's chats.
        promptableSessions,
        sidebarCwd,
        {
          ...(projectBranches?.current
            ? { branch: projectBranches.current }
            : {}),
          ...(sidebarCwd && sidebarCwd !== "~"
            ? { repo: projectName(sidebarCwd) }
            : {}),
        },
        orchestrationRuns,
      ),
    [
      history,
      projectBranches,
      promptableSessions,
      sidebarCwd,
      orchestrationRuns,
    ],
  );
  const sidebarHistory = useStableValue(
    sidebarHistoryRows,
    sameSessionSummaries,
  );
  const {
    unseen: inboxUnseen,
    linkedSessionUpdateIds,
    linkedSessionUpdates,
  } = useInboxActivity(recents, sidebarCwd, sidebarHistory, {
    onAppeared: onInboxAppeared,
    scopeProject: appViewScope,
  });
  linkedSessionUpdatesRef.current = linkedSessionUpdates;
  const inboxRelatedSessions = useMemo(() => {
    const byId = new Map<string, SessionSummary>();
    for (const session of storedLinkedSessions) byId.set(session.id, session);
    for (const session of history) {
      if (session.linkedWorkItem) byId.set(session.id, session);
    }
    for (const session of sessions) {
      if (session.inboxAsk || !session.linkedWorkItem) continue;
      const current = byId.get(session.id);
      const summary = summaryFromSession(session);
      byId.set(
        session.id,
        current
          ? {
              ...current,
              harness: summary.harness,
              model: summary.model,
              runtimeMode: summary.runtimeMode,
              title: summary.title,
              cwd: summary.cwd,
              linkedWorkItem: summary.linkedWorkItem,
            }
          : summary,
      );
    }
    return [...byId.values()].sort(
      (a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id),
    );
  }, [history, sessions, storedLinkedSessions]);
  const repairSessions = useMemo(
    () => ciRepairSessions(history, sessions),
    [history, sessions],
  );
  const openProjectSessionRows = useMemo(
    () =>
      sessions
        .filter(
          (session) =>
            !session.inboxAsk &&
            !session.ephemeral &&
            !session.sidechat &&
            !session.orchestrationLeadId &&
            sameProjectPath(session.cwd, sidebarCwd),
        )
        .map((session) =>
          summaryFromSession(session, {
            ...(projectBranches?.current
              ? { branch: projectBranches.current }
              : {}),
            ...(sidebarCwd && sidebarCwd !== "~"
              ? { repo: projectName(sidebarCwd) }
              : {}),
          }),
        ),
    [projectBranches, sessions, sidebarCwd],
  );

  const onModeChange = useCallback((next: AppMode) => {
    setMode(next);
    saveAppMode(next);
  }, []);

  const chatSessions = useMemo(
    () =>
      scratchChatSummaries(
        scratchHistory,
        sessions,
        new Set([...askRegistry.ids, ...whiteboardChatIds(whiteboardChats)]),
      ),
    [askRegistry, scratchHistory, sessions, whiteboardChats],
  );

  /** Merge live values over saved Chats rows without duplicating entries. */
  const sidechatSessions = useMemo(() => {
    let rows = sidechatHistory;
    for (const session of sessions) {
      if (!session.sidechat || session.ephemeral) continue;
      const live = summaryFromSession(session);
      const stored = rows.find((row) => row.id === session.id);
      rows = mergeHistorySummary(rows, {
        ...stored,
        ...live,
        createdAt: stored?.createdAt ?? live.createdAt,
        updatedAt: stored?.updatedAt ?? live.updatedAt,
      });
    }
    return rows.filter((row) => !row.archived);
  }, [sessions, sidechatHistory]);

  /** The Ask chats for the Activity thread picker, newest first. */
  const askThreadRows = useMemo(() => {
    const rows = new Map<string, { id: string; title: string; updatedAt: number }>();
    for (const entry of scratchHistory)
      if (askRegistry.ids.includes(entry.id))
        rows.set(entry.id, {
          id: entry.id,
          title: entry.title,
          updatedAt: entry.updatedAt,
        });
    for (const live of sessions)
      if (askRegistry.ids.includes(live.id) && !rows.has(live.id))
        rows.set(live.id, {
          id: live.id,
          title: live.title,
          updatedAt: Date.now(),
        });
    return [...rows.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [askRegistry, scratchHistory, sessions]);

  const onNewChat = useCallback(async () => {
    if (creatingChat) return;
    setCreatingChat(true);
    setChatError(null);
    try {
      const draft = newDefaultSession("~", sessionDefaults?.runtimeMode);
      // Fork (L-469): the folder is made on the first run, not here, so a
      // chat closed before its first message leaves no folder behind.
      const cwd = await scratchChatPath(draft.id);
      const session = { ...draft, cwd };
      setSessions((prev) => [...prev, session]);
      const tab = newTab(session.id);
      appendTab(tab, cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : String(error));
    } finally {
      setCreatingChat(false);
    }
  }, [appendTab, creatingChat, sessionDefaults?.runtimeMode]);

  const openProjectSessions = useStableValue(
    openProjectSessionRows,
    sameSessionSummaries,
  );

  const onToggleSessionSidebar = useCallback(() => {
    // Fork (L-152): Focus in the new layout always uses the hover sidebar,
    // so the toggle leaves the saved pinned/hover choice alone there.
    if (insetLayoutRef.current && focusModeRef.current) return;
    setSessionSidebarOpen((open) => {
      const next = !open;
      saveSessionSidebarOpen(next);
      return next;
    });
  }, []);

  // The inset layout has no project rail, so its sidebar takes the primary
  // toggle.
  const onToggleSidebar = useCallback(() => {
    if (insetLayout) {
      onToggleSessionSidebar();
      return;
    }
    setProjectRailOpen((open) => {
      const next = !open;
      saveProjectRailOpen(next);
      return next;
    });
  }, [insetLayout, onToggleSessionSidebar]);

  // The inset layout's sidebar already answers the primary toggle, so the
  // session sidebar's shortcut takes the right panel instead.
  const rightPanelToggleRef = useRef<(() => void) | null>(null);
  const onToggleSessionSidebarShortcut = useCallback(() => {
    if (insetLayout) {
      rightPanelToggleRef.current?.();
      return;
    }
    onToggleSessionSidebar();
  }, [insetLayout, onToggleSessionSidebar]);

  const onToggleProjectRail = useCallback(() => {
    setProjectRailOpen((open) => {
      const next = !open;
      saveProjectRailOpen(next);
      return next;
    });
  }, []);

  const onGoToFile = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setRecordsViewOpen(false);
    setAutomationsViewOpen(false);
    setWhiteboardViewOpen(false);
    setClickupViewOpen(false);
    setBrowserViewOpen(false);
    setFilePickerInitialQuery("");
    setFilePickerResetToken((token) => token + 1);
    setFilePickerOpen(true);
  }, []);
  const onOpenCommandPalette = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setRecordsViewOpen(false);
    setAutomationsViewOpen(false);
    setWhiteboardViewOpen(false);
    setClickupViewOpen(false);
    setBrowserViewOpen(false);
    setFilePickerInitialQuery(">");
    setFilePickerResetToken((token) => token + 1);
    setFilePickerOpen(true);
  }, []);
  const onReload = useCallback(() => {
    void (async () => {
      if (!(await confirmReload(dirtyFilesRef.current.size > 0))) return;
      window.location.reload();
    })();
  }, []);

  const onFindInProject = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setRecordsViewOpen(false);
    setAutomationsViewOpen(false);
    setWhiteboardViewOpen(false);
    setClickupViewOpen(false);
    setBrowserViewOpen(false);
    setSidebarTab("files");
    setFilesSearchOpen(true);
    setSearchFocusToken((token) => token + 1);
  }, []);

  const onOpenSearch = useCallback(() => {
    workspaceNavigation.cancel();
    startTransition(() => {
      // With the Mono closed in the same commit, no frame shows the
      // workspace tab between the two views.
      closeMonoView();
      rememberAppView("search");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setSearchViewOpen(true);
      setSearchViewFocusToken((token) => token + 1);
    });
  }, []);

  const onLeaveSearch = useCallback(() => {
    setSearchViewOpen(false);
  }, []);

  const onOpenInbox = useCallback(() => {
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("inbox");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setInboxViewOpen(true);
    });
  }, []);

  // Fork (L-380): the item a sidebar Inbox row asks the full Inbox to open on.
  const [inboxTarget, setInboxTarget] = useState<LinkedWorkItem | null>(null);
  // Fork (L-380): an Inbox tab row opens its details in the side panel next
  // to the chat in view, like a session's linked item. With no chat tab open
  // there is nothing to sit beside, so the full Inbox opens on the item.
  const inboxPaneSessionId = activeTab
    ? (activeTabSessionIds.find((id) => id === activeTab.focusedId) ??
      activeTabSessionIds[0])
    : undefined;
  const onOpenInboxPaneItem = useCallback(
    (item: LinkedWorkItem) => {
      const sessionId = inboxPaneSessionId;
      if (!sessionId) {
        setInboxTarget(item);
        onOpenInbox();
        return;
      }
      linkedWorkItemPanelRequest.current += 1;
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setInboxViewOpen(false);
      const cwd =
        sessionsRef.current.find((session) => session.id === sessionId)?.cwd ??
        sidebarCwd;
      setLinkedWorkItemPanels((current) => {
        const next = new Map(current);
        next.delete(sessionId);
        next.set(sessionId, { item, sessionId, cwd });
        return next;
      });
    },
    [inboxPaneSessionId, onOpenInbox, sidebarCwd],
  );

  const onOpenLinkedWorkItem = useCallback(
    (item: LinkedWorkItem, sessionId: string) => {
      const request = linkedWorkItemPanelRequest.current + 1;
      linkedWorkItemPanelRequest.current = request;
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setInboxViewOpen(false);
      const cwd =
        sessionsRef.current.find((session) => session.id === sessionId)?.cwd ??
        history.find((session) => session.id === sessionId)?.cwd ??
        sidebarCwd;
      void onSelectHistorySession(sessionId).then(() => {
        if (linkedWorkItemPanelRequest.current !== request) return;
        if (!sessionsRef.current.some((session) => session.id === sessionId)) {
          return;
        }
        setLinkedWorkItemPanels((current) => {
          const next = new Map(current);
          // Reinsert the panel so it wins if this workspace tab contains
          // multiple sessions with remembered panels.
          next.delete(sessionId);
          next.set(sessionId, { item, sessionId, cwd });
          return next;
        });
      });
    },
    [history, onSelectHistorySession, sidebarCwd],
  );

  const onLeaveInbox = useCallback(() => {
    setInboxTarget(null);
    setInboxViewOpen(false);
  }, []);

  const onOpenInboxSession = useCallback(
    (sessionId: string) => {
      setInboxViewOpen(false);
      const cwd =
        sessionsRef.current.find((session) => session.id === sessionId)?.cwd ??
        history.find((session) => session.id === sessionId)?.cwd;
      setSidebarTab("sessions", cwd);
      void onSelectHistorySession(sessionId);
    },
    [history, onSelectHistorySession],
  );

  const onRepairChecks = useCallback(
    async (item: InboxItem, request: CiRepairRequest, sessionId?: string) => {
      const cwd = item.projectPath;
      if (!cwd) throw new Error("Choose a local project for this PR first.");
      let session = sessionId ? await ensureOpenSession(sessionId) : undefined;
      if (
        sessionId &&
        (!session ||
          session.inboxAsk ||
          session.orchestrationLeadId ||
          !sameProjectPath(session.cwd, cwd))
      ) {
        throw new Error("Choose a chat from this project.");
      }
      if (
        session &&
        (session.busy || session.pendingSwitch || isPreparingHandoff(session))
      ) {
        throw new Error(
          "This chat is busy. Choose another chat or start a new one.",
        );
      }
      if (!session) {
        session = {
          ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
          title: `Fix CI #${item.number}: ${item.title}`,
          linkedWorkItem: linkedWorkItemFromInboxItem(item) ?? undefined,
        };
        const next = [...sessionsRef.current, session];
        sessionsRef.current = next;
        setSessions(next);
      }
      const repairSessionId = session.id;
      trackCiRepair(cwd, request, repairSessionId, (settle) =>
        onSubmit(repairSessionId, request.text, [], {
          ciRepair: request,
          noteCard: undefined,
          handoffCard: undefined,
          onSettled: (outcome) => settle(outcome.status),
        }),
      );
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setSearchViewOpen(false);
      setSidebarTab("sessions", cwd);
      await onSelectHistorySession(session.id);
    },
    [
      ensureOpenSession,
      onSubmit,
      onSelectHistorySession,
      sessionDefaults?.runtimeMode,
    ],
  );

  const onOpenNotes = useCallback(() => {
    workspaceNavigation.cancel();
    if (!loadNotesEnabled()) return;
    startTransition(() => {
      closeMonoView();
      rememberAppView("notes");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setRecordKind("notes");
      setRecordsViewOpen(true);
    });
  }, []);

  const onOpenTasks = useCallback(() => {
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("tasks");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setRecordKind("tasks");
      setRecordsViewOpen(true);
    });
  }, []);

  const onOpenKanban = useCallback(() => {
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("kanban");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setRecordKind("kanban");
      setRecordsViewOpen(true);
    });
  }, []);

  const onOpenActivity = useCallback(() => {
    workspaceNavigation.cancel();
    if (!loadTrackerEnabled()) return;
    startTransition(() => {
      closeMonoView();
      rememberAppView("activity");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setRecordKind("activity");
      setRecordsViewOpen(true);
    });
  }, []);

  // Fork (L-529): the Resources tab, a records view like Activity.
  const onOpenResources = useCallback(() => {
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("resources");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setRecordKind("resources");
      setRecordsViewOpen(true);
    });
  }, []);

  // Fork (L-565): Learn, a records view like Resources; off until enabled in Settings.
  const onOpenLearn = useCallback(() => {
    if (!loadLearnEnabled()) return;
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("learn");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setRecordKind("learn");
      setRecordsViewOpen(true);
    });
  }, []);

  const onLeaveNotes = useCallback(() => {
    setRecordsViewOpen(false);
  }, []);

  /** Activity log row → its chat. Leaves Activity so the chat is in view. */
  const onOpenActivitySession = useCallback(
    (sessionId: string) => {
      setRecordsViewOpen(false);
      void onSelectHistorySession(sessionId);
    },
    [onSelectHistorySession],
  );

  const onOpenAutomations = useCallback(() => {
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("automations");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setAutomationsViewOpen(true);
    });
  }, []);

  const onLeaveAutomations = useCallback(() => {
    setAutomationsViewOpen(false);
  }, []);

  const onOpenWhiteboard = useCallback(() => {
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("whiteboard");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setBrowserViewOpen(false);
      setWhiteboardViewOpen(true);
    });
  }, []);
  openWhiteboardRef.current = onOpenWhiteboard;

  const onLeaveWhiteboard = useCallback(() => {
    setWhiteboardViewOpen(false);
  }, []);

  // Fork (L-381): ClickUp tasks for the project it is linked to.
  const onOpenClickup = useCallback(() => {
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("clickup");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setBrowserViewOpen(false);
      setClickupViewOpen(true);
    });
  }, []);

  const onLeaveClickup = useCallback(() => {
    setClickupViewOpen(false);
  }, []);

  const clickupMonos = useMemo(
    () =>
      listMonos().map((mono) => ({
        id: mono.id,
        name: monoLook(mono).name,
        sessionId: mono.sessionId,
        projects: mono.projects,
      })),
    // The roster is read through its snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [monosSnap],
  );
  // New session: an unsent draft of the task in the linked project, shown right away.
  const onClickupStartSession = useCallback(
    (text: string, projectPath: string, filePaths: readonly string[]) => {
      const choice = defaultSessionChoice(projectPath);
      void (async () => {
        const attachments = await attachmentsFromPaths([...filePaths]);
        await launchQuickSession(
          {
            prompt: text,
            draft: true,
            reveal: true,
            cwd: projectPath,
            harness: choice.harness,
            model: choice.model,
            attachments,
          },
          crypto.randomUUID(),
          undefined,
          undefined,
          true,
        );
      })().catch((error: unknown) => console.warn("ClickUp: could not start a session", error));
    },
    [launchQuickSession],
  );
  // Give to a Mono: an unsent draft in that Mono's conversation, then open it.
  const onClickupGiveToMono = useCallback(
    (monoId: string, text: string, filePaths: readonly string[]) => {
      const mono = findMono(monoId);
      if (!mono?.sessionId) return;
      const sessionId = mono.sessionId;
      void (async () => {
        const attachments = await attachmentsFromPaths([...filePaths]);
        const target = await ensureOpenSessionRef.current(sessionId);
        if (!target || target.busy || sessionDraftBlock(target)) {
          console.warn("ClickUp: that Mono is busy or already has a draft");
        } else {
          flushSync(() =>
            saveDraftRef.current(sessionId, text, attachments, crypto.randomUUID()),
          );
        }
        void onOpenMono(monoId);
      })().catch((error: unknown) => console.warn("ClickUp: could not give the task to a Mono", error));
    },
    [onOpenMono],
  );

  // Fork (L-389): continue a ClickUp task in an existing chat. Opens the chat
  // and sends the task; a chat that is replying queues it for its next turn.
  const onClickupContinueSession = useCallback(
    (sessionId: string, text: string, filePaths: readonly string[]) => {
      void (async () => {
        const attachments = await attachmentsFromPaths([...filePaths]);
        await onSelectHistorySession(sessionId);
        const sent = onSubmit(sessionId, text, attachments, { followUpBehavior: "queue" });
        if (!sent) console.warn("ClickUp: that chat could not take the task right now");
      })().catch((error: unknown) => console.warn("ClickUp: could not continue in that chat", error));
    },
    [onSelectHistorySession, onSubmit],
  );
  const clickupSessionStatus = useCallback(
    (sessionId: string): "working" | undefined =>
      sessions.find((session) => session.id === sessionId)?.busy ? "working" : undefined,
    [sessions],
  );

  // Fork (L-287, L-290): Share with the paired phone, a panel on the right.
  // The title-bar phone button toggles it; a clicked arrival toast opens it.
  const onOpenShare = useCallback(() => toggleSharePanel(), []);
  // Fork (L-432): in Zen, Share is the Phone tab. Whatever opens the panel
  // (shortcut, arrival toast, phone banner) picks that tab instead, and the
  // docked panel doesn't carry over into Zen.
  useEffect(() => {
    if (!zenMode) return;
    setSharePanelOpen(false);
    return subscribeSharePanel(() => {
      if (!readSharePanelOpen()) return;
      setSharePanelOpen(false);
      setZenTool("phone");
    });
  }, [zenMode]);
  usePhoneNotificationBanners();
  useEffect(() => {
    const opens = listen(SHARE_OPEN_EVENT, (event) => {
      if (!document.hasFocus()) return;
      // Fork (L-384): a clicked phone banner opens Notifications at its notice.
      const target = parseShareOpenTarget(event.payload);
      if (target) setShareView("notifications", target.key);
      setSharePanelOpen(true);
    });
    return () => {
      void opens.then((unlisten) => unlisten());
    };
  }, [onOpenShare]);

  // Fork (L-203): the Browser tab, opened bare or with a page to load.
  const onOpenBrowser = useCallback((url?: string) => {
    if (url) requestPage(url);
    // Fork (L-207, L-227): a link opened while a chat is showing opens the
    // side panel beside it; the full Browser view is for when another view
    // covers the chats (or the Browser tab is opened bare).
    if (url && !anyAppViewOpenRef.current) {
      setBrowserPanelOpen(true);
      return;
    }
    workspaceNavigation.cancel();
    startTransition(() => {
      closeMonoView();
      rememberAppView("browser");
      setFilePickerOpen(false);
      setSettingsOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(true);
    });
  }, []);

  const onLeaveBrowser = useCallback(() => {
    setBrowserViewOpen(false);
  }, []);

  // Fork (L-207): from the full Browser view, the toggle moves the pages
  // into the side panel beside the chat.
  const onToggleBrowserPanel = useCallback(() => {
    if (browserViewOpenRef.current) {
      setBrowserViewOpen(false);
      setBrowserPanelOpen(true);
      return;
    }
    toggleBrowserPanel();
  }, []);

  useEffect(() => subscribeOpenInBrowser((url) => onOpenBrowser(url)), [onOpenBrowser]);
  // Fork (L-224): Show on the "Opened in a background tab" notice.
  useEffect(() => subscribeShowBrowser(() => onOpenBrowser()), [onOpenBrowser]);

  const onOpenAutomationSession = useCallback(
    async (sessionId: string) => {
      const session = await ensureOpenSession(sessionId);
      if (!session)
        throw new Error("This conversation is no longer available.");
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setSettingsOpen(false);
      setFilePickerOpen(false);
      setSidebarTab("sessions", session.cwd);
      setProjectCwd(session.cwd);
      setRecents(rememberProject(session.cwd));
      await onSelectHistorySession(sessionId);
    },
    [ensureOpenSession, onSelectHistorySession],
  );

  const openSettings = useCallback(
    (section?: SettingsSectionId, anchor?: SettingsAnchor) => {
      workspaceNavigation.cancel();
      if (!settingsOpenRef.current) {
        settingsReturnViewRef.current = {
          search: searchViewOpenRef.current,
          inbox: inboxViewOpenRef.current,
          notes: recordsViewOpenRef.current,
          recordKind: recordKindRef.current,
          automations: automationsViewOpenRef.current,
          whiteboard: whiteboardViewOpenRef.current,
          share: shareViewOpenRef.current,
          browser: browserViewOpenRef.current,
        };
      }
      startTransition(() => {
        setFilePickerOpen(false);
        setSearchViewOpen(false);
        setInboxViewOpen(false);
        setRecordsViewOpen(false);
        setAutomationsViewOpen(false);
        setWhiteboardViewOpen(false);
        setClickupViewOpen(false);
        setBrowserViewOpen(false);
        if (section) {
          setSettingsSection(section);
          saveSettingsSection(section);
        }
        setSettingsAnchor(anchor ?? null);
        setNotificationProjectPath(null);
        setSettingsOpen(true);
      });
    },
    [],
  );

  const onOpenSettings = useCallback(() => openSettings(), [openSettings]);
  // Fork (L-264): Settings draws in the workspace, which Zen covers, so the
  // window grows back first. While Zen is still entering or leaving, the click
  // does nothing, like the Zen toggle.
  const onZenOpenSettings = useCallback(async () => {
    if (zenBusy.current || !zenModeRef.current) return;
    await leaveZen(true);
    openSettings();
  }, [leaveZen, openSettings]);
  useEffect(() => {
    const openProviders = () => openSettings("providers");
    window.addEventListener(OPEN_PROVIDER_SETTINGS_EVENT, openProviders);
    return () =>
      window.removeEventListener(OPEN_PROVIDER_SETTINGS_EVENT, openProviders);
  }, [openSettings]);
  // The one provider task allowed at launch; see providerCheck.ts.
  useStartupProviderCheck();
  useEffect(() => {
    const openConnections = () => openSettings("connections");
    window.addEventListener(OPEN_CONNECTIONS_EVENT, openConnections);
    return () =>
      window.removeEventListener(OPEN_CONNECTIONS_EVENT, openConnections);
  }, [openSettings]);
  // Fork (L-578): a feature's own bar leads to the shared connection.
  useEffect(() => {
    const openCloud = () => openSettings("connections", "online-sync");
    window.addEventListener(OPEN_CLOUD_SYNC_EVENT, openCloud);
    return () => window.removeEventListener(OPEN_CLOUD_SYNC_EVENT, openCloud);
  }, [openSettings]);
  const [remoteProjectDialogOpen, setRemoteProjectDialogOpen] = useState(false);
  useEffect(() => {
    const open = () => setRemoteProjectDialogOpen(true);
    window.addEventListener(OPEN_REMOTE_PROJECT_EVENT, open);
    return () => window.removeEventListener(OPEN_REMOTE_PROJECT_EVENT, open);
  }, []);

  useEffect(() => {
    const onOpenMcp = () => openSettings("mcp");
    window.addEventListener("monocode:open-mcp-settings", onOpenMcp);
    return () =>
      window.removeEventListener("monocode:open-mcp-settings", onOpenMcp);
  }, [openSettings]);

  const onOpenNotificationSettings = useCallback(
    (path?: string) => {
      openSettings("inbox", "project-notifications");
      setNotificationProjectPath(path ?? null);
      setNotificationSettingsRequest((request) => request + 1);
    },
    [openSettings],
  );
  // Fork (L-148): the inset sidebar peeks out over Focus mode, but its pages
  // draw in the workspace Focus hides, so opening one leaves Focus first.
  const sidebarPages = useMemo(() => {
    const leavingFocus =
      <Args extends unknown[]>(open: (...args: Args) => void) =>
      (...args: Args) => {
        if (focusModeRef.current) onToggleFocusMode();
        open(...args);
      };
    return {
      search: leavingFocus(onOpenSearch),
      inbox: leavingFocus(onOpenInbox),
      notes: leavingFocus(onOpenNotes),
      tasks: leavingFocus(onOpenTasks),
      kanban: leavingFocus(onOpenKanban),
      activity: leavingFocus(onOpenActivity),
      resources: leavingFocus(onOpenResources),
      learn: leavingFocus(onOpenLearn),
      automations: leavingFocus(onOpenAutomations),
      whiteboard: leavingFocus(onOpenWhiteboard),
      clickup: leavingFocus(onOpenClickup),
      share: leavingFocus(onOpenShare),
      browser: leavingFocus(() => onOpenBrowser()),
      settings: leavingFocus(onOpenSettings),
      notificationSettings: leavingFocus(onOpenNotificationSettings),
    };
  }, [
    onToggleFocusMode,
    onOpenSearch,
    onOpenInbox,
    onOpenNotes,
    onOpenTasks,
    onOpenKanban,
    onOpenActivity,
    onOpenResources,
    onOpenLearn,
    onOpenAutomations,
    onOpenWhiteboard,
    onOpenShare,
    onOpenBrowser,
    onOpenSettings,
    onOpenNotificationSettings,
  ]);
  // Fork (L-530, L-531): the clipboard shortcut and Resources git sync run
  // while this window is open; "Show" on a saved toast opens the tab.
  useResourcesBackground(zenWindowLabel() === "main");
  useEffect(() => {
    const onOpen = (): void => sidebarPages.resources();
    window.addEventListener(OPEN_RESOURCES_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_RESOURCES_EVENT, onOpen);
  }, [sidebarPages]);


  const onOpenInboxIntegrations = useCallback(
    (source: ConnectableInboxSource) => openSettings("inbox", source),
    [openSettings],
  );

  const onCloseSettings = useCallback(() => {
    const returnView = settingsReturnViewRef.current;
    setSearchViewOpen(returnView.search);
    setInboxViewOpen(returnView.inbox);
    setRecordKind(returnView.recordKind);
    setRecordsViewOpen(
      returnView.notes &&
        (returnView.recordKind !== "notes" || loadNotesEnabled()) &&
        (returnView.recordKind !== "activity" || loadTrackerEnabled()) &&
        (returnView.recordKind !== "learn" || loadLearnEnabled()),
    );
    setAutomationsViewOpen(returnView.automations);
    setWhiteboardViewOpen(returnView.whiteboard);
    setBrowserViewOpen(returnView.browser);
    setSettingsOpen(false);
  }, []);

  // Fork (L-141): Focus mode hides the workspace that Settings draws in, so
  // the header's Focus button closes Settings first.
  const onFocusFromSettings = useCallback(() => {
    onCloseSettings();
    onToggleFocusMode();
  }, [onCloseSettings, onToggleFocusMode]);

  const onSelectSettingsSection = useCallback((section: SettingsSectionId) => {
    setSettingsSection(section);
    saveSettingsSection(section);
  }, []);

  const onOpenArchivedSession = useCallback(
    (sessionId: string) => {
      setSettingsOpen(false);
      void onSelectHistorySession(sessionId);
    },
    [onSelectHistorySession],
  );

  const onRailBack = useCallback(() => {
    if (settingsOpen) {
      onCloseSettings();
      return;
    }
    if (searchViewOpen) {
      setSearchViewOpen(false);
      return;
    }
    if (inboxViewOpen) {
      setInboxViewOpen(false);
      return;
    }
    if (recordsViewOpen) {
      setRecordsViewOpen(false);
      return;
    }
    if (automationsViewOpen) {
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      return;
    }
    if (whiteboardViewOpen) {
      setWhiteboardViewOpen(false);
      return;
    }
    if (clickupViewOpen) {
      setClickupViewOpen(false);
      return;
    }
    if (shareViewOpen) {
      return;
    }
    if (browserViewOpen) {
      setBrowserViewOpen(false);
      return;
    }
    if (monoViewIdRef.current) {
      closeMonoView();
      setComposerFocused(true);
      return;
    }
    onVisitBack();
  }, [
    onCloseSettings,
    onVisitBack,
    closeMonoView,
    searchViewOpen,
    settingsOpen,
    inboxViewOpen,
    recordsViewOpen,
    automationsViewOpen,
    whiteboardViewOpen,
    clickupViewOpen,
    shareViewOpen,
    browserViewOpen,
  ]);

  const onRailForward = useCallback(() => {
    setSearchViewOpen(false);
    setSettingsOpen(false);
    setInboxViewOpen(false);
    setRecordsViewOpen(false);
    setAutomationsViewOpen(false);
    setWhiteboardViewOpen(false);
    setClickupViewOpen(false);
    setBrowserViewOpen(false);
    onVisitForward();
  }, [onVisitForward]);

  // Fork (L-380): a stored Inbox tab falls back to Sessions when its switch is off or the layout is inset.
  const sidebarInboxTab = useSidebarInboxTab();
  useEffect(() => {
    if (sidebarTab === "inbox" && (!sidebarInboxTab || insetLayout)) setSidebarTab("sessions");
  }, [sidebarTab, sidebarInboxTab, insetLayout, setSidebarTab]);

  useEffect(() => {
    if (!dockVisible) setProjectTerminalFocused(false);
  }, [dockVisible]);

  const openFilePaths = useMemo(() => {
    const paths: string[] = [];
    const seen = new Set<string>();
    for (const tab of tabs) {
      for (const pane of tab.editorPanes) {
        for (const file of pane.files) {
          if (!isFilesystemTab(file) || seen.has(file.path)) continue;
          seen.add(file.path);
          paths.push(file.path);
        }
      }
    }
    return paths;
  }, [tabs]);

  useEffect(() => {
    void invoke("set_traffic_lights_visible", { visible: true }).catch(
      () => {},
    );
  }, []);

  const onSessionNavigationOrder = useCallback((ids: readonly string[]) => {
    sessionNavigationIdsRef.current = ids;
  }, []);

  const onNavigateSessionList = useCallback(
    (delta: number, inCurrentTab = false) => {
      const activeWorkspace = tabsRef.current.find(
        (entry) => entry.id === activeTabIdRef.current,
      );
      if (!activeWorkspace || activeWorkspace.diffFocused) return;
      const current = sessionsRef.current.find(
        (session) => session.id === activeWorkspace.focusedId,
      );
      if (!current) return;
      const remoteProject = isRemoteProjectPath(current.cwd);
      const navigationId = remoteProject
        ? remoteSessionFor(current.id)
        : current.id;
      if (!navigationId) return;

      const next = adjacentItemId(
        sessionNavigationIdsRef.current,
        navigationId,
        delta,
      );
      if (!next || next === navigationId) return;
      if (remoteProject) {
        if (inCurrentTab) {
          rememberRemoteSession(current.id, next);
          setComposerFocused(true);
        } else {
          onSelectRemoteSession(current.cwd, next);
        }
        return;
      }
      // Stepping gives no hover to warm the transcript, so load the one a
      // further step away once this switch has its own session.
      const prefetchAhead = () => {
        const ahead = adjacentItemId(
          sessionNavigationIdsRef.current,
          next,
          delta,
        );
        if (ahead && ahead !== current.id) onPrefetchHistorySession(ahead);
      };
      if (!inCurrentTab) {
        void onSelectHistorySession(next).then(prefetchAhead);
        return;
      }
      const activeTabId = activeWorkspace.id;
      const focusedId = current.id;
      void ensureOpenSession(next).then((session) => {
        prefetchAhead();
        if (!session || session.inboxAsk) return;
        if (activeTabIdRef.current !== activeTabId) return;
        const currentTab = tabsRef.current.find(
          (tab) => tab.id === activeTabId,
        );
        if (currentTab?.focusedId !== focusedId) return;
        setTabs(
          (prev) =>
            switchSessionInTab(prev, activeTabId, focusedId, next) ?? prev,
        );
        setComposerFocused(true);
        const linkedUpdate = linkedSessionUpdatesRef.current.get(next);
        if (linkedUpdate) revealLinkedSessionUpdate(next, linkedUpdate);
      });
    },
    [
      ensureOpenSession,
      onPrefetchHistorySession,
      onSelectHistorySession,
      onSelectRemoteSession,
      revealLinkedSessionUpdate,
    ],
  );

  const onNavigateProjectList = useCallback(
    (delta: number) => {
      const current = normalizeProjectPath(projectCwdRef.current);
      const ids = projectRailItems(loadRecents(), current).map(
        (project) => project.path,
      );
      const next = adjacentItemId(ids, current, delta);
      if (!next || sameProjectPath(next, current)) return;
      noteProjectStep(next, delta);
      onSelectProject(next);
    },
    [onSelectProject],
  );

  const onSelectTitleTab = useCallback(
    (id: string) => {
      const monoId = monoForTab(id);
      if (monoId) {
        void onOpenMono(monoId);
        return;
      }
      const view = appViewForTab(id);
      if (view) {
        const open = {
          search: onOpenSearch,
          inbox: onOpenInbox,
          notes: onOpenNotes,
          tasks: onOpenTasks,
          kanban: onOpenKanban,
          activity: onOpenActivity,
          resources: onOpenResources,
          learn: onOpenLearn,
          automations: onOpenAutomations,
          whiteboard: onOpenWhiteboard,
          clickup: onOpenClickup,
          share: onOpenShare,
          browser: () => onOpenBrowser(),
        };
        open[view]();
        return;
      }
      setSearchViewOpen(false);
      setSettingsOpen(false);
      setInboxViewOpen(false);
      setRecordsViewOpen(false);
      setAutomationsViewOpen(false);
      setWhiteboardViewOpen(false);
      setClickupViewOpen(false);
      setBrowserViewOpen(false);
      activateTab(id);
    },
    [
      activateTab,
      onOpenMono,
      onOpenSearch,
      onOpenInbox,
      onOpenNotes,
      onOpenTasks,
      onOpenKanban,
      onOpenActivity,
      onOpenAutomations,
      onOpenWhiteboard,
      onOpenShare,
      onOpenBrowser,
    ],
  );

  displayedTabNavigation.current = {
    tabs: insetLayout ? titleTabs : [],
    activeId: settingsOpen
      ? ""
      : monoCovers
        ? (monoViewTabId ?? "")
        : activeAppView
          ? appViewTabId(activeAppView)
          : activeTabId,
    select: onSelectTitleTab,
  };

  const onCloseAppView = useCallback((view: AppView, selectNeighbor = true) => {
    const navigation = displayedTabNavigation.current;
    const nextId = selectNeighbor
      ? nextDisplayedTabAfterClose(
          navigation.tabs,
          navigation.activeId,
          appViewTabId(view),
        )
      : undefined;
    startTransition(() => {
      setOpenAppViews((current) => current.filter((entry) => entry !== view));
      setTitleTabOrder((current) =>
        current.filter((id) => id !== appViewTabId(view)),
      );
      if (view === "search") setSearchViewOpen(false);
      if (view === "inbox") setInboxViewOpen(false);
      if (
        view === "notes" ||
        view === "tasks" ||
        view === "kanban" ||
        view === "activity" ||
        view === "resources" ||
        view === "learn"
      ) {
        setRecordsViewOpen((open) => recordKindRef.current === view ? false : open);
      }
      if (view === "automations") setAutomationsViewOpen(false);
      if (view === "whiteboard") setWhiteboardViewOpen(false);
      if (view === "browser") setBrowserViewOpen(false);
      if (nextId) navigation.select?.(nextId);
    });
  }, []);
  /** Closing a Mono's tab puts its view away when it is the one shown. */
  const onCloseMonoTab = useCallback(
    (monoId: string, selectNeighbor = true) => {
      const navigation = displayedTabNavigation.current;
      const id = monoTabId(monoId);
      const showing = navigation.activeId === id;
      const nextId =
        selectNeighbor && showing
          ? nextDisplayedTabAfterClose(navigation.tabs, navigation.activeId, id)
          : undefined;
      startTransition(() => {
        setOpenMonoTabs((current) =>
          current.filter((entry) => entry !== monoId),
        );
        setTitleTabOrder((current) => current.filter((entry) => entry !== id));
        if (nextId) navigation.select?.(nextId);
        else if (showing) closeMonoView();
      });
    },
    [closeMonoView],
  );
  const closeViewTab = useCallback(
    (id: string, selectNeighbor?: boolean) => {
      const view = appViewForTab(id);
      if (view) onCloseAppView(view, selectNeighbor);
      const monoId = monoForTab(id);
      if (monoId) onCloseMonoTab(monoId, selectNeighbor);
    },
    [onCloseAppView, onCloseMonoTab],
  );
  const onCloseDisplayedTab = useCallback(
    (id: string) => {
      if (isViewTab(id)) closeViewTab(id);
      else onCloseTitleTab(id);
    },
    [closeViewTab, onCloseTitleTab],
  );
  const onCloseDisplayedTabs = useCallback(
    (ids: string[], fallbackId: string) => {
      const navigation = displayedTabNavigation.current;
      const closing = new Set(ids);
      const workspaceIds = ids.filter((id) => !isViewTab(id));
      startTransition(() => {
        for (const id of ids) {
          if (isViewTab(id)) closeViewTab(id, false);
        }
        if (workspaceIds.length > 0) {
          // Kept from a view tab, the workspace beneath falls back to one of
          // this project's shown tabs that stays open; with none left, Close
          // All keeps a blank one rather than reaching into another project.
          const workspaceFallback = isViewTab(fallbackId)
            ? [
                activeTabIdRef.current,
                ...navigation.tabs.map((tab) => tab.id),
              ].find(
                (id) =>
                  !closing.has(id) &&
                  !isViewTab(id) &&
                  navigation.tabs.some((tab) => tab.id === id),
              )
            : fallbackId;
          if (workspaceFallback) onCloseTabs(workspaceIds, workspaceFallback);
          else onCloseEveryTab(workspaceIds);
        }
        if (closing.has(navigation.activeId)) navigation.select?.(fallbackId);
      });
    },
    [closeViewTab, onCloseTabs, onCloseEveryTab],
  );
  const onCloseAllDisplayedTabs = useCallback(
    (ids: readonly string[]) => {
      startTransition(() => {
        for (const id of ids) {
          if (isViewTab(id)) closeViewTab(id, false);
        }
        onCloseEveryTab(ids.filter((id) => !isViewTab(id)));
      });
    },
    [closeViewTab, onCloseEveryTab],
  );
  const onReorderDisplayedTabs = useCallback(
    (ids: string[], movedId?: string) => {
      setTitleTabOrder((current) =>
        mergeOrderedSubset(
          current.map((id) => ({ id })),
          ids.map((id) => ({ id })),
        ).map((tab) => tab.id),
      );
      onReorderTabs(
        ids.filter((id) => !isViewTab(id)),
        isViewTab(movedId ?? "") ? undefined : movedId,
      );
    },
    [onReorderTabs],
  );
  const onCloseVisibleTab = useCallback(() => {
    if (insetLayout && monoCovers && monoViewTabId) closeViewTab(monoViewTabId);
    else if (insetLayout && activeAppView) onCloseAppView(activeAppView);
    else onCloseFocused();
  }, [
    insetLayout,
    monoCovers,
    monoViewTabId,
    activeAppView,
    closeViewTab,
    onCloseAppView,
    onCloseFocused,
  ]);
  const onCycleVisibleTab = useCallback(
    (delta: number) => {
      if (!insetLayout) {
        (delta > 0 ? onNext : onPrev)();
        return;
      }
      const current =
        monoCovers && monoViewTabId
          ? monoViewTabId
          : activeAppView
            ? appViewTabId(activeAppView)
            : activeTabId;
      const index = titleTabs.findIndex((tab) => tab.id === current);
      const next =
        titleTabs[(index + delta + titleTabs.length) % titleTabs.length];
      if (next) onSelectTitleTab(next.id);
    },
    [
      insetLayout,
      monoCovers,
      monoViewTabId,
      activeAppView,
      activeTabId,
      titleTabs,
      onSelectTitleTab,
      onNext,
      onPrev,
    ],
  );
  const onActivateVisibleTab = useCallback(
    (slot: number) => {
      if (!insetLayout) {
        onActivate(slot);
        return;
      }
      const tab = slot < 0 ? titleTabs[titleTabs.length - 1] : titleTabs[slot];
      if (tab) onSelectTitleTab(tab.id);
    },
    [insetLayout, titleTabs, onSelectTitleTab, onActivate],
  );

  // The inset layout's shortcuts close every kind of title tab, like its
  // tab menu.
  const onCloseOtherVisibleTabs = useCallback(() => {
    if (!insetLayout) {
      onCloseOtherTabs();
      return;
    }
    const { tabs: shown, activeId } = displayedTabNavigation.current;
    if (!shown.some((tab) => tab.id === activeId)) return;
    onCloseDisplayedTabs(
      shown.filter((tab) => tab.id !== activeId).map((tab) => tab.id),
      activeId,
    );
  }, [insetLayout, onCloseOtherTabs, onCloseDisplayedTabs]);
  const onCloseAllVisibleTabs = useCallback(() => {
    if (!insetLayout) {
      onCloseAllTabs();
      return;
    }
    onCloseAllDisplayedTabs(
      displayedTabNavigation.current.tabs.map((tab) => tab.id),
    );
  }, [insetLayout, onCloseAllTabs, onCloseAllDisplayedTabs]);

  const actions = useRef({
    onNewFocused,
    onArchiveFocusedSession,
    onCloseOtherTabs: onCloseOtherVisibleTabs,
    onCloseAllTabs: onCloseAllVisibleTabs,
    onCloseFocused: onCloseVisibleTab,
    onNext: () => onCycleVisibleTab(1),
    onPrev: () => onCycleVisibleTab(-1),
    onVisitBack,
    onVisitForward,
    onActivate: onActivateVisibleTab,
    onSplit,
    onFocusDir,
    onToggleSidebar,
    onToggleSessionSidebar: onToggleSessionSidebarShortcut,
    onToggleMono,
    onToggleFocusMode,
    onToggleZenMode,
    onFocusNewChat,
    onCloseFocusPane,
    onGoToFile,
    onOpenCommandPalette,
    onReload,
    onFindInProject,
    onOpenSearch,
    onOpenInbox,
    onOpenNotes,
    pickProject,
    onNewTerminal,
    onNewTerminalTab,
    onToggleProjectTerminal,
    onNavigateSessionList,
    onNavigateProjectList,
    openSettings,
    onOpenApprovalSession,
    onToggleBrowserPanel,
  });
  actions.current = {
    onNewFocused,
    onArchiveFocusedSession,
    onCloseOtherTabs: onCloseOtherVisibleTabs,
    onCloseAllTabs: onCloseAllVisibleTabs,
    onCloseFocused: onCloseVisibleTab,
    onNext: () => onCycleVisibleTab(1),
    onPrev: () => onCycleVisibleTab(-1),
    onVisitBack,
    onVisitForward,
    onActivate: onActivateVisibleTab,
    onSplit,
    onFocusDir,
    onToggleSidebar,
    onToggleSessionSidebar: onToggleSessionSidebarShortcut,
    onToggleMono,
    onToggleFocusMode,
    onToggleZenMode,
    onFocusNewChat,
    onCloseFocusPane,
    onGoToFile,
    onOpenCommandPalette,
    onReload,
    onFindInProject,
    onOpenSearch,
    onOpenInbox,
    onOpenNotes,
    pickProject,
    onNewTerminal,
    onNewTerminalTab,
    onToggleProjectTerminal,
    onNavigateSessionList,
    onNavigateProjectList,
    openSettings,
    onOpenApprovalSession,
    onToggleBrowserPanel,
  };

  const debounce = useRef({ name: "", at: 0 });
  const run = useCallback((name: string, fn: () => void) => {
    const now = performance.now();
    if (name === debounce.current.name && now - debounce.current.at < 80)
      return;
    debounce.current = { name, at: now };
    fn();
  }, []);

  useEffect(() => {
    if (!IS_MAC) return;
    void invoke("autosave_set_enabled", { enabled: loadAutosave() }).catch(
      console.error,
    );
    void invoke("keybindings_set_overrides", {
      overrides: loadKeybindingOverrides(),
    }).catch(console.error);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The Quick Composer recorder owns the next key combination, including
      // bindings that the workspace would normally handle in capture phase.
      // It records only while focused, so check the focused element: a
      // document-wide query walked the whole DOM on every keystroke.
      if (
        document.activeElement?.getAttribute(
          "data-shortcut-recorder-active",
        ) === "true"
      )
        return;
      // Never act on a chord while an IME is composing: tabCommand and the
      // editor guards already do, and the app shortcut resolver does too, so
      // this keeps the whole handler consistent for whatever is added next.
      if (e.isComposing) return;
      const customCommand = matchCustomKeybinding(e);
      const pressed = (command: string, defaultMatch: boolean) =>
        keybindingPressed(command, e, defaultMatch);
      // A rebound zoom chord may be Option-only, so it is resolved outside the
      // Cmd/Ctrl guard that only the browser-standard defaults need.
      const zoom = resolveZoomKeybinding(e);
      // An image preview under the pointer zooms the image instead; its own
      // listener runs next.
      if (zoom && document.querySelector("[data-image-zoom]")) return;
      if (zoom) {
        e.preventDefault();
        e.stopPropagation();
        if (zoom === "zoom-in") {
          const next = saveUiScale(zoomInUiScale(loadUiScale()));
          void applyUiScale(next);
        } else if (zoom === "zoom-out") {
          const next = saveUiScale(zoomOutUiScale(loadUiScale()));
          void applyUiScale(next);
        } else {
          saveUiScale(UI_SCALE_DEFAULT);
          void applyUiScale(UI_SCALE_DEFAULT);
        }
        return;
      }
      const cmd = customCommand
        ? tabCommandForKeybinding(customCommand, e)
        : tabCommand(e);
      if (cmd && pressed(tabCommandKeybinding(cmd), !customCommand)) {
        if (cmd === "archive-session") {
          if (e.repeat) return;
          actions.current.onArchiveFocusedSession(e);
          return;
        }
        const target = e.target instanceof Element ? e.target : null;
        const listNavigation =
          cmd === "prev-session" ||
          cmd === "next-session" ||
          cmd === "prev-session-in-tab" ||
          cmd === "next-session-in-tab" ||
          cmd === "prev-project" ||
          cmd === "next-project";
        if (listNavigation) {
          const blockedTarget = Boolean(
            target?.closest(
              'input, textarea, select, [contenteditable="true"], .cm-editor, .monocode-terminal, [role="dialog"], [data-model-picker], [data-file-picker], [data-branch-picker], [data-skill-picker], [data-mention-picker], [data-app-search]',
            ),
          );
          const emptyComposerTarget = Boolean(
            target?.matches('textarea[data-composer-empty="true"]'),
          );
          const surfaceOpen =
            searchViewOpenRef.current ||
            inboxViewOpenRef.current ||
            (recordsViewOpenRef.current && !boardPaneVisibleRef.current) ||
            automationsViewOpenRef.current ||
            whiteboardViewOpenRef.current ||
            clickupViewOpenRef.current ||
            shareViewOpenRef.current ||
            browserViewOpenRef.current ||
            settingsOpenRef.current ||
            filePickerOpenRef.current ||
            Boolean(whatsNewVersionRef.current);
          if (
            !shouldHandleListNavigation({
              blockedTarget,
              emptyComposerTarget,
              surfaceOpen,
            })
          ) {
            return;
          }
        }
        if (
          target?.closest(".monocode-terminal") &&
          e.ctrlKey &&
          !e.metaKey &&
          (cmd === "back" ||
            cmd === "forward" ||
            /Mac|iPhone|iPad/.test(navigator.platform))
        ) {
          return;
        }
        if (
          (cmd === "split-right" || cmd === "split-down") &&
          target?.closest(".cm-editor, .excalidraw")
        ) {
          // In the whiteboard Ctrl+D duplicates the selection (fork, L-199).
          return;
        }
        const inPicker =
          target &&
          target.closest(
            "[data-model-picker], [data-file-picker], [data-branch-picker], [data-skill-picker], [data-mention-picker], [data-app-search]",
          );
        if (
          inPicker &&
          typeof cmd === "object" &&
          "activate" in cmd &&
          !(insetLayoutRef.current && target?.closest("[data-app-search]"))
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const a = actions.current;
        if (focusModeRef.current) {
          // Focus has no tabs or splits: leave the hidden workspace as it is.
          if (cmd === "new") run("new", a.onFocusNewChat);
          else if (cmd === "close")
            run("close", () => {
              if (focusPaneIdRef.current)
                a.onCloseFocusPane(focusPaneIdRef.current);
            });
          return;
        }
        if (cmd === "new") run("new", a.onNewFocused);
        else if (cmd === "close-others")
          run("close-others", a.onCloseOtherTabs);
        else if (cmd === "close-all") run("close-all", a.onCloseAllTabs);
        else if (cmd === "close") run("close", a.onCloseFocused);
        else if (cmd === "next") run("next", a.onNext);
        else if (cmd === "prev") run("prev", a.onPrev);
        else if (cmd === "cycle-next") run("next", a.onNext);
        else if (cmd === "cycle-prev") run("prev", a.onPrev);
        else if (cmd === "back") run("back", a.onVisitBack);
        else if (cmd === "forward") run("forward", a.onVisitForward);
        else if (cmd === "split-right")
          run("split-right", () => a.onSplit("right"));
        else if (cmd === "split-down")
          run("split-down", () => a.onSplit("down"));
        else if (cmd === "new-terminal") run("new-terminal", a.onNewTerminal);
        else if (cmd === "new-terminal-tab")
          run("new-terminal-tab", a.onNewTerminalTab);
        else if (cmd === "toggle-terminal")
          run("toggle-terminal", a.onToggleProjectTerminal);
        else if (cmd === "prev-session")
          run("prev-session", () => a.onNavigateSessionList(-1));
        else if (cmd === "next-session")
          run("next-session", () => a.onNavigateSessionList(1));
        else if (cmd === "prev-session-in-tab")
          run("prev-session-in-tab", () => a.onNavigateSessionList(-1, true));
        else if (cmd === "next-session-in-tab")
          run("next-session-in-tab", () => a.onNavigateSessionList(1, true));
        else if (cmd === "prev-project")
          run("prev-project", () => a.onNavigateProjectList(-1));
        else if (cmd === "next-project")
          run("next-project", () => a.onNavigateProjectList(1));
        else if (typeof cmd === "object" && "focus" in cmd)
          run(`focus-${cmd.focus}`, () => a.onFocusDir(cmd.focus));
        else if (typeof cmd === "object" && "activate" in cmd)
          run(`activate-${cmd.activate}`, () => a.onActivate(cmd.activate));
        return;
      }
      if (
        !searchViewOpenRef.current &&
        !inboxViewOpenRef.current &&
        (!recordsViewOpenRef.current || boardPaneVisibleRef.current) &&
        !automationsViewOpenRef.current &&
        !whiteboardViewOpenRef.current &&
        !clickupViewOpenRef.current &&
        !shareViewOpenRef.current &&
        !browserViewOpenRef.current &&
        !(
          e.target instanceof Element &&
          e.target.closest("[data-session-drop], [data-agent-tab]")
        ) &&
        handleEditorFindKey(e)
      ) {
        e.stopPropagation();
        return;
      }
      const shortcut = resolveAppShortcut(e);
      if (shortcut) {
        if (
          shortcut === "App: Search" &&
          e.target instanceof Element &&
          e.target.closest(".monocode-terminal") &&
          e.ctrlKey &&
          !e.metaKey
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const a = actions.current;
        if (shortcut === "App: New Window")
          run("new_window", () => void invoke("open_new_window"));
        else if (shortcut === "App: Open Project")
          run("open_project", () => void a.pickProject());
        else if (shortcut === "App: Toggle Sidebar")
          run("toggle_sidebar", a.onToggleSidebar);
        else if (shortcut === "App: Toggle Session Sidebar")
          run("toggle_session_sidebar", a.onToggleSessionSidebar);
        else if (shortcut === "App: Toggle Mono")
          run("toggle_mono", a.onToggleMono);
        else if (shortcut === "App: Toggle Focus")
          run("toggle_focus", a.onToggleFocusMode);
        else if (shortcut === "App: Zen Mode")
          run("toggle_zen", a.onToggleZenMode);
        else if (shortcut === "App: Toggle Session Panel")
          run("toggle_session_panel", toggleSessionPanel);
        else if (shortcut === "App: Toggle Browser Panel")
          run("toggle_browser_panel", a.onToggleBrowserPanel);
        else if (shortcut === "App: Go to File")
          run("go_to_file", a.onGoToFile);
        else if (shortcut === "App: Command Palette")
          run("open_command_palette", a.onOpenCommandPalette);
        else if (shortcut === "View: Reload") run("reload", a.onReload);
        else if (shortcut === "App: Search") run("open_search", a.onOpenSearch);
        else if (shortcut === "App: Settings")
          run("open_settings", () => a.openSettings());
        else if (shortcut === "App: Find in Files")
          run("find_in_project", a.onFindInProject);
        return;
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [run]);

  useEffect(() => {
    const unlisten: Array<Promise<() => void>> = [
      listen("new_tab", () => run("new", actions.current.onNewFocused)),
      listen("close_other_tabs", () =>
        run("close-others", actions.current.onCloseOtherTabs),
      ),
      listen("close_all_tabs", () =>
        run("close-all", actions.current.onCloseAllTabs),
      ),
      listen("close_tab", () => run("close", actions.current.onCloseFocused)),
      listen<boolean>("toggle_autosave", ({ payload }) => {
        const saved = saveAutosave(payload);
        if (saved !== payload && IS_MAC) {
          void invoke("autosave_set_enabled", { enabled: saved });
        }
      }),
      listen("next_tab", () => run("next", actions.current.onNext)),
      listen("prev_tab", () => run("prev", actions.current.onPrev)),
      listen("back_tab", () => run("back", actions.current.onVisitBack)),
      listen("forward_tab", () =>
        run("forward", actions.current.onVisitForward),
      ),
      listen("split_right", () =>
        run("split-right", () => actions.current.onSplit("right")),
      ),
      listen("split_down", () =>
        run("split-down", () => actions.current.onSplit("down")),
      ),
      listen("new_terminal", () =>
        run("new-terminal", actions.current.onNewTerminal),
      ),
      listen("new_terminal_tab", () =>
        run("new-terminal-tab", actions.current.onNewTerminalTab),
      ),
      listen("toggle_terminal", () =>
        run("toggle-terminal", actions.current.onToggleProjectTerminal),
      ),
      listen("focus_left", () =>
        run("focus-left", () => actions.current.onFocusDir("left")),
      ),
      listen("focus_right", () =>
        run("focus-right", () => actions.current.onFocusDir("right")),
      ),
      listen("focus_up", () =>
        run("focus-up", () => actions.current.onFocusDir("up")),
      ),
      listen("focus_down", () =>
        run("focus-down", () => actions.current.onFocusDir("down")),
      ),
      listen("toggle_sidebar", () =>
        run("toggle_sidebar", actions.current.onToggleSidebar),
      ),
      listen("toggle_session_sidebar", () =>
        run("toggle_session_sidebar", actions.current.onToggleSessionSidebar),
      ),
      listen("open_project", () => {
        void actions.current.pickProject();
      }),
      listen("go_to_file", () => run("go_to_file", actions.current.onGoToFile)),
      listen("open_command_palette", () =>
        run("open_command_palette", actions.current.onOpenCommandPalette),
      ),
      listen("reload", () => run("reload", actions.current.onReload)),
      listen("open_search", () => actions.current.onOpenSearch()),
      listen("open_inbox", () => actions.current.onOpenInbox()),
      listen("open_notes", () => actions.current.onOpenNotes()),
      listen("open_settings", () => actions.current.openSettings()),
      listen("check_for_updates", () => {
        void runUpdateFlow(true);
      }),
      listen("sidebar_opacity", () => {
        actions.current.openSettings("appearance");
      }),
      listen("find_in_project", () => actions.current.onFindInProject()),
      listen("find", () => {
        openFindInActiveEditor();
      }),
      listen("open_model_picker", () => {
        window.dispatchEvent(new Event("open_model_picker"));
      }),
      // Every window hears the click; only the one holding the session acts.
      listen<string>(NOTIFICATION_CLICK_EVENT, ({ payload: sessionId }) => {
        if (!sessionsRef.current.some((s) => s.id === sessionId)) return;
        const win = getCurrentWindow();
        // Windows leaves a minimized window minimized when it is only focused.
        void win
          .unminimize()
          .then(() => win.setFocus())
          .catch(() => {});
        actions.current.onOpenApprovalSession(sessionId);
      }),
      listen("zoom_in", () => {
        const next = zoomInUiScale(loadUiScale());
        saveUiScale(next);
        void applyUiScale(next);
      }),
      listen("zoom_out", () => {
        const next = zoomOutUiScale(loadUiScale());
        saveUiScale(next);
        void applyUiScale(next);
      }),
      listen("zoom_reset", () => {
        saveUiScale(UI_SCALE_DEFAULT);
        void applyUiScale(UI_SCALE_DEFAULT);
      }),
    ];
    return () => {
      void Promise.all(unlisten).then((fns) => fns.forEach((fn) => fn()));
    };
  }, [run]);

  const dockGridRef = useRef<HTMLDivElement>(null);
  const dockDragSize = useRef<number | null>(null);
  const paintDockSize = useCallback((size: number) => {
    const dock = findProjectTerminal(
      projectTerminalsRef.current,
      projectCwdRef.current,
    );
    const el = dockGridRef.current;
    if (!dock || !el || monoViewIdRef.current) return;
    dockDragSize.current = size;
    applyDockGridStyle(el, dock.side, size);
  }, []);
  const commitDockSize = useCallback(
    (size: number) => {
      dockDragSize.current = null;
      onProjectTerminalSize(size);
    },
    [onProjectTerminalSize],
  );
  const dockWasOpen = useRef<{ path: string; open: boolean } | null>(null);
  const dockGridEl = useRef<HTMLElement | null>(null);
  const dockAnimation = useRef<{ key: string; stop: () => void } | null>(
    null,
  );
  // The project whose dock stays rendered while it slides shut.
  const [dockClosing, setDockClosing] = useState<string | null>(null);
  const dockClosingShown =
    dockClosing != null &&
    !monoCovers &&
    !!currentProjectDock &&
    !currentProjectDock.open &&
    sameProjectPath(dockClosing, projectCwd);
  useLayoutEffect(() => {
    if (monoCovers) dockDragSize.current = null;
    if (dockDragSize.current != null) return;
    const el = dockGridRef.current;
    if (!el) return;
    const dock = currentProjectDock;
    const open = dockVisible && !monoCovers && !!dock;
    const side = dock && (open || dockClosingShown) ? dock.side : null;
    const size = dock?.size ?? 0;
    // Only a dock opening or closing in place slides; a project switch or a
    // mono covering the workspace shows or hides it at once.
    const previous = dockWasOpen.current;
    // Moving between the workspace and Focus's grid shows it at once too.
    const sameGrid = dockGridEl.current === el;
    dockGridEl.current = el;
    const inPlace =
      sameGrid && !!previous && sameProjectPath(previous.path, projectCwd);
    dockWasOpen.current = { path: projectCwd, open };
    const key = side ? `${open ? "open" : "close"}:${side}:${size}` : "";
    // Unrelated dock updates, like a terminal retitling itself, leave a
    // running slide alone.
    if (inPlace && dockAnimation.current?.key === key) return;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const animates =
      insetLayout && !reduceMotion && typeof el.animate === "function";
    // Render the dock once more so it can slide out; the grid keeps its
    // track until then.
    if (
      animates &&
      inPlace &&
      previous.open &&
      !open &&
      dock &&
      !monoCovers
    ) {
      setDockClosing(projectCwd);
      return;
    }
    const host = el.querySelector<HTMLElement>(":scope > [data-dock-shown]");
    const vertical = side ? isVerticalDock(side) : true;
    // A reversal mid-slide starts from wherever the track currently is.
    const current = host
      ? vertical
        ? host.getBoundingClientRect().height
        : host.getBoundingClientRect().width
      : 0;
    const reversing = !!dockAnimation.current;
    dockAnimation.current?.stop();
    dockAnimation.current = null;
    applyDockGridStyle(el, side, size);
    const opening = open && inPlace && (!previous.open || reversing);
    const closing = !open && !!side;
    if (!side || !animates || !(opening || closing)) return;
    const section = host?.firstElementChild;
    if (!host || !(section instanceof HTMLElement)) return;
    // The terminal keeps its full size and rides the moving edge, so it fits
    // once instead of on every frame.
    const property = vertical ? "gridTemplateRows" : "gridTemplateColumns";
    const leading = side === "top" || side === "left";
    host.style.display = "flex";
    host.style.flexDirection = vertical ? "column" : "row";
    host.style.justifyContent = leading ? "flex-end" : "flex-start";
    section.style.flexShrink = "0";
    if (vertical) section.style.height = `${size}px`;
    else section.style.width = `${size}px`;
    const track = (px: number) =>
      leading ? `${px}px minmax(0, 1fr)` : `minmax(0, 1fr) ${px}px`;
    const from = reversing ? current : opening ? 0 : size;
    const endTransition = beginLayoutTransition();
    const animation = el.animate(
      [{ [property]: track(from) }, { [property]: track(opening ? size : 0) }],
      {
        duration: opening ? 240 : 200,
        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        fill: "forwards",
      },
    );
    // Mounting the terminal can hold up the next frame; the slide starts
    // once that frame is out, not partway through.
    animation.pause();
    const start = requestAnimationFrame(() => animation.play());
    const stop = () => {
      cancelAnimationFrame(start);
      animation.onfinish = null;
      animation.cancel();
      host.style.display = "";
      host.style.flexDirection = "";
      host.style.justifyContent = "";
      section.style.flexShrink = "";
      section.style.height = "";
      section.style.width = "";
      endTransition();
      if (dockAnimation.current?.stop === stop) dockAnimation.current = null;
      if (closing) setDockClosing(null);
    };
    // A closed dock holds its last frame until it is no longer rendered.
    animation.onfinish = opening ? stop : () => setDockClosing(null);
    dockAnimation.current = { key, stop };
  }, [
    currentProjectDock,
    dockVisible,
    dockClosingShown,
    monoCovers,
    insetLayout,
    projectCwd,
    focusMode,
    // Zen has its own grid for the dock (L-233).
    zenMode,
    // In Focus the dock follows the focused pane into its body.
    focusMode ? focusPaneId : null,
  ]);
  useEffect(() => () => dockAnimation.current?.stop(), []);

  const lastRemoteSnapshot = useRef(new Map<string, HostSession>());
  const onRemoteSnapshot = useCallback(
    (shellId: string, snapshot?: HostSession) => {
      if (!snapshot) {
        lastRemoteSnapshot.current.delete(shellId);
        setSessions((current) =>
          current.map((entry) =>
            entry.id === shellId
              ? {
                  ...entry,
                  title: "New remote session",
                  blocks: [],
                  busy: false,
                }
              : entry,
          ),
        );
        return;
      }
      if (lastRemoteSnapshot.current.get(shellId) === snapshot) return;
      lastRemoteSnapshot.current.set(shellId, snapshot);
      const previous = sessionsRef.current.find(
        (entry) => entry.id === shellId,
      );
      const project = previous && remoteProjectFor(previous.cwd);
      if (previous && project) {
        const next = remoteSessionState(previous, snapshot, project);
        if (previous.busy && !next.busy) {
          const failure = [...next.blocks]
            .reverse()
            .find((block) => block.notice === "error");
          const stopped =
            boardStopRequests.current.has(shellId) &&
            boardStopRequests.current.get(shellId) === boardRunId(next);
          boardStopRequests.current.delete(shellId);
          void recordBoardOutcome(
            next,
            stopped ? "stopped" : failure ? "blocked" : "done",
            stopped ? "Stopped by you" : failure?.text,
          ).catch(() => {});
        }
      }
      setSessions((current) => {
        const shell = current.find((entry) => entry.id === shellId);
        if (!shell) return current;
        const project = remoteProjectFor(shell.cwd);
        if (!project) return current;
        return current.map((entry) =>
          entry.id === shellId
            ? remoteSessionState(entry, snapshot, project)
            : entry,
        );
      });
    },
    [],
  );

  const onManageWorktrees = useCallback(
    () => openSettings("worktrees"),
    [openSettings],
  );

  useFloatingMono(sessions, monosSnap, monosEnabled, {
    open: (monoId) =>
      ensureMonoSession(monoId, {
        home: homeDir,
        load: ensureOpenSession,
        create: newDefaultSession,
        add: (created) => {
          sessionsRef.current = [...sessionsRef.current, created];
          setSessions(sessionsRef.current);
        },
      }),
    submit: onSubmit,
    stop: onStop,
    approval: onApproval,
    question: onQuestionReply,
    questionInteraction: onQuestionInteraction,
    reveal: onOpenMono,
    openArtifact: async (monoId, id) => {
      await onOpenMono(monoId);
      const sessionId = findMono(monoId)?.sessionId;
      if (sessionId) onOpenMonoArtifact(sessionId, id);
    },
    openFile: onOpenFile,
    resume: onUsageLimitResume,
    create: () => createMono().id,
  });

  const sessionPaneProps = {
    onToggleChatTerminal,
    terminalOpenProject:
      !monoCovers && currentProjectDock?.open ? projectCwd : undefined,
    workspaceSwitchingSessionId: workspaceNavigation.pending
      ? active?.id
      : undefined,
    recents,
    hideProjectPicker: true,
    onFocus: onFocusPane,
    onClose: onClosePane,
    onCwdChange,
    onBranchChange,
    onWorktreeChange: onComposerWorktreeChange,
    onRemoteSnapshot,
    onWorkspaceModeChange,
    onWorktreeBaseChange,
    onManageWorktrees,
    onShowChanges: onShowSourceControl,
    onModelChange,
    onModelSettingsChange,
    onRuntimeModeChange,
    onSaveDraft,
    onRemoveDraft,
    onResendTurn,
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
    onContinueOnAccount: continueOnAccountWithNotice,
    onInboxCardDismiss,
    onLinkedWorkItemUpdateCardDismiss,
    onNoteCardDismiss,
    onHandoffCardDismiss,
    onUseQuickCard,
    onOpenLinkedWorkItem,
    onArchiveSession: onArchiveHistorySession,
    onDeleteSession: onDeleteHistorySession,
    onApproval,
    onQuestionReply,
    onFormReply,
    onQuestionInteraction,
    onOpenFile,
    onOpenDiff,
    onOpenPlan,
    onBuildPlan,
    onSecondOpinion,
    onHandoff,
    onContinue,
    onBtwSubmit,
    onBtwRetry,
    onBtwDelete,
    onBtwStop,
    onBtwModelChange,
    onNewTerminal: onNewTerminalInSession,
    remoteControlDesired,
    onRemoteControlChange: onChangeRemoteControl,
    onEditDraft: onEditOpenDraft,
    onOperatorDisable: onDisableOperator,
    onTasksToggle: onToggleTasks,
    onVisualMode,
    onSendAsTask,
    goOnRuns,
    goOnCaps,
    onGoOnToggle,
    onGoOnCap,
    onCloudLaunchOutcome,
    onReviewFix,
    onBranch,
    onSidechat,
  };

  // Renames, mascot picks and new projects show up on the rail.
  const monoViewMono = monoViewId ? monoForSession(monoViewId) : undefined;
  const selectedMonoActivity = resolveMonoActivity(
    monoActivity,
    monoViewSession,
  );
  // The chat marks the turn whose activity the overview is showing.
  const monoActivityShownTurnId =
    monoOverviewOpen && monoOverviewTab === "activity"
      ? selectedMonoActivity?.turnId
      : undefined;
  const monoViewBlocks = monoViewSession?.blocks;
  const monoViewBusy = !!monoViewSession?.busy;
  const monoViewCwd = monoViewSession ? sessionWorkCwd(monoViewSession) : "";
  const monoEditedPaths = useMemo(
    () =>
      monoViewBlocks && !monoViewBusy
        ? sessionEditPaths(monoViewBlocks)
        : undefined,
    [monoViewBlocks, monoViewBusy],
  );
  // The session's changes, on the overview's tab instead of under a message.
  const monoChangeTotals = useSessionChangeTotals(
    monoViewSession?.id ?? "",
    monoViewCwd,
    {
      enabled: !monoViewSession?.worktreeRemoved,
      busy: monoViewBusy,
      editedPaths: monoEditedPaths,
    },
  );
  const monoLaunches = useMemo(
    () => (monoViewBlocks ? monoSpawnedSessions(monoViewBlocks) : []),
    [monoViewBlocks],
  );
  const monoDocuments = useMemo(
    () => (monoViewBlocks ? artifactCards(monoViewBlocks) : []),
    [monoViewBlocks],
  );
  const monoActivityView =
    monoViewSession && selectedMonoActivity ? (
      <MonoActivityView
        key={selectedMonoActivity.turnId}
        blocks={selectedMonoActivity.blocks}
        live={selectedMonoActivity.live}
        cwd={sessionWorkCwd(monoViewSession)}
        onApproval={
          monoViewSession.worktreeRemoved
            ? undefined
            : (requestId, decision) =>
                onApproval(monoViewSession.id, requestId, decision)
        }
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    ) : null;
  // Status for the cards of the sessions the open Mono launched, rebuilt only
  // when one changes state or title rather than on every streamed token. One
  // that is no longer open cannot be running, so it reads as done.
  // A card names its session as the sidebar does. One that is not open has
  // its saved title fetched, rather than the prompt it was launched with, so
  // opening it does not rename the card.
  const [storedLaunchTitles, setStoredLaunchTitles] = useState<
    ReadonlyMap<string, string>
  >(() => new Map());
  const unopenedLaunchesKey = JSON.stringify(
    monoLaunches.flatMap((launch) =>
      storedLaunchTitles.has(launch.sessionId) ||
      sessions.some((entry) => entry.id === launch.sessionId)
        ? []
        : [launch.sessionId],
    ),
  );
  useEffect(() => {
    const ids: string[] = JSON.parse(unopenedLaunchesKey);
    if (ids.length === 0) return;
    let current = true;
    void Promise.all(ids.map((id) => getSession(id).catch(() => null))).then(
      (stored) => {
        if (!current) return;
        setStoredLaunchTitles((previous) => {
          const next = new Map(previous);
          stored.forEach((session, index) =>
            next.set(ids[index], session?.title ?? ""),
          );
          return next;
        });
      },
    );
    return () => {
      current = false;
    };
  }, [unopenedLaunchesKey]);
  const monoLaunchesKey = JSON.stringify(
    monoLaunches.map((launch) => {
      const live = sessions.find((entry) => entry.id === launch.sessionId);
      return live
        ? [launch.sessionId, launchedSessionState(live), live.title]
        : [
            launch.sessionId,
            "done",
            storedLaunchTitles.get(launch.sessionId) || launch.title,
          ];
    }),
  );
  const monoLaunchedSessions = useMemo(
    () =>
      new Map<string, LaunchedSessionView>(
        (
          JSON.parse(monoLaunchesKey) as [
            string,
            LaunchedSessionState,
            string,
          ][]
        ).map(([id, state, title]) => [id, { state, title }]),
      ),
    [monoLaunchesKey],
  );
  const monoShownSessionPane = shownMonoSessionId
    ? sessions.find((session) => session.id === shownMonoSessionId)
    : undefined;
  const monoShownSessionActive =
    !!monoShownSessionPane && monoShownSessionFocused;
  const monoShownSessionView = monoShownSessionPane
    ? {
        sessionId: monoShownSessionPane.id,
        title: sessionDisplayTitle(
          monoShownSessionPane.title,
          monoShownSessionPane.harness,
        ),
        pane: (
          <SessionPane
            {...sessionPaneProps}
            session={monoShownSessionPane}
            // The Mono view covers the workspace, so a review opens
            // beside the chat rather than in a hidden tab.
            onOpenDiff={onOpenMonoDiff}
            // The Mono runs this session; handing it off or asking for a
            // second opinion belongs in its own tab.
            onSecondOpinion={undefined}
            onHandoff={undefined}
            onContinue={undefined}
            visible={monoCovers && !focusMode}
            focused={monoShownSessionActive && !projectTerminalFocused}
            inSplit={false}
            addToChatTarget={false}
            composerFocused={
              monoShownSessionActive &&
              composerFocused &&
              !projectTerminalFocused &&
              !focusMode
            }
            composerFocusToken={composerFocusToken}
          />
        ),
      }
    : undefined;
  const monoOverviewPanel =
    monoViewMono && monoViewSession ? (
      <MonoOverview
        key={monoViewMono.id}
        open={monoOverviewOpen}
        monoId={monoViewMono.id}
        cwd={monoViewSession.cwd}
        agent={monoLook(monoViewMono)}
        state={monoState(monoViewSession)}
        launches={monoLaunches}
        sessions={sessions}
        history={history}
        documents={monoDocuments}
        activity={monoActivityView}
        changes={{
          sessionId: monoViewSession.id,
          cwd: monoViewCwd,
          totals: monoChangeTotals,
          request: monoChangesRequest,
          textHarness: monoViewSession.harness,
          projects: monoViewMono.projects,
        }}
        tab={monoOverviewTab}
        onTabChange={setMonoOverviewTab}
        onOpenSession={(sessionId) =>
          showMonoLaunchedSession(monoViewSession.id, sessionId)
        }
        shownSession={monoShownSessionView}
        // Back lands on every session it started.
        onBackFromSession={() => {
          setMonoShownSession(null);
          setMonoShownSessionFocused(false);
        }}
        onOpenSessionInWorkspace={onOpenMonoLaunchedSession}
        onOpenDocument={(id) => {
          setMonoShownSession(null);
          setMonoOverviewDocument(id);
        }}
        shownDocumentId={monoOverviewDocument ?? undefined}
        onBackFromDocument={() => setMonoOverviewDocument(null)}
        onOpenFile={onOpenFile}
        onClose={() => setMonoOverviewOpen(false)}
        windowControls={monoCovers && !IS_MAC ? <WindowControls /> : undefined}
      />
    ) : null;
  const monoSettingsDialog =
    monoCovers &&
    monoViewMono &&
    monoViewSession &&
    monoSettingsFor === monoViewMono.id ? (
      <MonoSettingsDialog
        key={monoViewMono.id}
        monoId={monoViewMono.id}
        agent={monoLook(monoViewMono)}
        status={monoState(monoViewSession).status}
        cwd={monoViewSession.cwd}
        harness={monoViewSession.harness}
        model={monoViewSession.model}
        modelSettings={monoViewSession.modelSettings}
        runtimeMode={monoViewSession.runtimeMode}
        providerAccount={
          supportsProviderAccounts(monoViewSession.harness)
            ? {
                accountId:
                  monoViewSession.providerAccountId ??
                  selectedProviderAccountId(monoViewSession.harness, monoViewSession.cwd),
                opensNewChat: false,
                onSelect: (accountId) =>
                  void onMonoAccountChange(monoViewSession.id, accountId),
              }
            : undefined
        }
        busy={!!monoViewSession.busy}
        onModelChange={(harness, model, switchChoice) =>
          onModelChange(monoViewSession.id, harness, model, switchChoice)
        }
        onModelSettingsChange={(settings) =>
          onModelSettingsChange(monoViewSession.id, settings)
        }
        onRuntimeModeChange={(mode) =>
          onRuntimeModeChange(monoViewSession.id, mode)
        }
        onReset={() => onResetMono(monoViewSession.id)}
        onClose={() => setMonoSettingsFor(null)}
      />
    ) : null;
  const monoRailState = useMemo(() => {
    const states = new Map<string, MonoState>();
    const unseen = new Map<string, number>();
    for (const mono of listMonos()) {
      const session = mono.sessionId
        ? sessions.find((entry) => entry.id === mono.sessionId)
        : undefined;
      if (session) states.set(mono.id, monoState(session));
      const count = mono.sessionId
        ? monoReplies.counts.get(mono.sessionId)
        : undefined;
      if (count) unseen.set(mono.id, count);
    }
    return { states, unseen };
    // The roster is read through its snapshot.
  }, [monosSnap, sessions, monoReplies.counts]);
  const monoRail = useStableValue(monoRailState);
  // Includes turns the app did not send, like the sidebar session list (L-122).
  const busyProjectPaths = useStableValue(
    workingProjectPaths(promptableSessions),
  );
  const onOpenRailMono = useCallback(
    (monoId: string) => void onOpenMono(monoId),
    [onOpenMono],
  );
  const onDeleteRailMono = useCallback(
    (monoId: string) => void onDeleteMono(monoId),
    [onDeleteMono],
  );
  // The memoized sidebar only skips a streamed batch if this keeps identity.
  const sidebarMonos = useMemo(
    () =>
      monosEnabled
        ? {
            activeId: monoViewMono?.id,
            states: monoRail.states,
            unseenCounts: monoRail.unseen,
            onOpen: onOpenRailMono,
            onCreate: onCreateMono,
            onDelete: onDeleteRailMono,
          }
        : undefined,
    [
      monosEnabled,
      monoViewMono?.id,
      monoRail,
      onOpenRailMono,
      onCreateMono,
      onDeleteRailMono,
    ],
  );
  const onDismissUpdate = useCallback(() => setUpdateNotice(null), []);

  const chromeSurfaceOpen =
    searchViewOpen ||
    settingsOpen ||
    inboxViewOpen ||
    recordsViewOpen ||
    automationsViewOpen ||
    browserViewOpen ||
    whiteboardViewOpen ||
    clickupViewOpen ||
    shareViewOpen;
  const compactProjectRail = collapsedProjectRailMode === "compact";
  const compactRailActive = compactProjectRail && !projectRailOpen;
  const compactTitleNavigation =
    IS_MAC && compactRailActive && !chromeSurfaceOpen;
  const compactTitleBar = compactTitleNavigation && !monoCovers;
  // The inset layout keeps its tabs across the top of the window at all
  // times, with the rail and the card below them.
  const titleBarSpansWindow = insetLayout || compactTitleBar;
  const titleBarInBody = !insetLayout && !compactTitleBar;
  // Matches when the sidebar portals Explorer or Changes into the panel.
  const insetRightPanelShown =
    insetLayout &&
    (rightPanelOpen || rightPanelClosing) &&
    !settingsOpen &&
    !monoCovers &&
    !activeAppView &&
    looksLikeProject(sidebarCwd);
  // The right panel grows from the card's edge and pushes the workspace. Its
  // own contents keep their full width and ride its edge.
  // A reversal mid-slide starts from wherever the width currently is.
  useLayoutEffect(() => {
    const toggled = rightPanelWasOpen.current !== rightPanelOpen;
    rightPanelWasOpen.current = rightPanelOpen;
    const pane = rightPanelRef.current;
    const content = pane?.firstElementChild;
    if (!toggled || !pane || !(content instanceof HTMLElement)) return;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const animate =
      insetRightPanelShown && typeof pane.animate === "function" && !reduceMotion;
    const current = pane.getBoundingClientRect().width;
    const from = rightPanelAnimation.current || !rightPanelOpen ? current : 0;
    rightPanelAnimation.current?.cancel();
    rightPanelAnimation.current = null;
    endRightPanelTransition.current?.();
    endRightPanelTransition.current = null;
    if (!animate) {
      content.style.width = "";
      if (!rightPanelOpen) setRightPanelClosing(false);
      return;
    }
    // The committed width; a running slide only overrides it. Only the
    // width is pinned: the column still stretches the contents to full
    // height, so the panel's scrolling content stays put while it slides.
    const full = parseFloat(pane.style.width) || pane.offsetWidth;
    content.style.width = `${full}px`;
    endRightPanelTransition.current = beginLayoutTransition();
    const animation = pane.animate(
      [{ width: `${from}px` }, { width: `${rightPanelOpen ? full : 0}px` }],
      {
        duration: rightPanelOpen ? 240 : 200,
        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        fill: "forwards",
      },
    );
    rightPanelAnimation.current = animation;
    animation.onfinish = () => {
      if (rightPanelAnimation.current !== animation) return;
      if (rightPanelOpen) {
        animation.cancel();
        rightPanelAnimation.current = null;
        endRightPanelTransition.current?.();
        endRightPanelTransition.current = null;
        content.style.width = "";
      } else {
        setRightPanelClosing(false);
      }
    };
  }, [rightPanelOpen]);
  // A slid-out panel holds its last frame until it is hidden, in the same
  // commit, so it never flashes back in place.
  useLayoutEffect(() => {
    if (rightPanelClosing || rightPanelOpen) return;
    rightPanelAnimation.current?.cancel();
    rightPanelAnimation.current = null;
    endRightPanelTransition.current?.();
    endRightPanelTransition.current = null;
    const content = rightPanelRef.current?.firstElementChild;
    if (content instanceof HTMLElement) {
      content.style.width = "";
    }
  }, [rightPanelClosing, rightPanelOpen]);
  // The same shared stats the sidebar's Changes tab reads, so the toggle
  // that opens it can carry its dot.
  const showRightPanelToggle =
    insetLayout && !settingsOpen && looksLikeProject(sidebarCwd);
  rightPanelToggleRef.current =
    showRightPanelToggle && !(monoCovers && monoViewMono) && !activeAppView
      ? onToggleRightPanel
      : null;
  const rightPanelChanges = useProjectDiffStats(
    gitCwd || sidebarCwd,
    showRightPanelToggle && isLocalProject(sidebarCwd),
  );
  const onToggleMonoOverview = () => setMonoOverviewOpen(!monoOverviewOpen);
  const onOpenMonoViewSettings = monoViewMono
    ? () => setMonoSettingsFor(monoViewMono.id)
    : undefined;
  // A new session takes over from a Mono in view.
  const onNewFromTitleBar = () => {
    if (monoViewIdRef.current) closeMonoView();
    onNew();
  };
  // Fork (L-206): the arrow beside the tab strip's + opens these views.
  const newTabViewList = newTabViews(
    (view) =>
      (view !== "notes" || notesEnabled) &&
      (view !== "activity" || trackerEnabled) &&
      (view !== "learn" || learnEnabled),
  );
  const onOpenViewFromTitleBar = (view: AppView) => sidebarPages[view]();
  const workspaceTitleBar = (
    <TitleBar
      // A Mono in full view stands apart from the project's tabs, except
      // in the inset layout, where it is one of them.
      tabs={monoCovers && !insetLayout ? NO_TITLE_TABS : titleTabs}
      content={
        insetLayout && settingsOpen ? (
          <div
            ref={setSettingsHeaderHost}
            data-settings-title
            className="flex h-full min-w-0 flex-1"
          />
        ) : undefined
      }
      mono={
        monoCovers && monoViewMono && monoViewSession
          ? { look: monoLook(monoViewMono), state: monoState(monoViewSession) }
          : undefined
      }
      // The inset layout keeps these in the Mono's pane, under its tab.
      onToggleMonoOverview={
        monoCovers && !insetLayout ? onToggleMonoOverview : undefined
      }
      monoOverviewOpen={monoOverviewOpen}
      onOpenMonoSettings={
        monoCovers && !insetLayout ? onOpenMonoViewSettings : undefined
      }
      hideWindowControls={monoCovers && monoOverviewOpen && !!monoOverviewPanel}
      activeId={
        monoViewSession
          ? insetLayout
            ? (monoViewTabId ?? "")
            : ""
          : insetLayout && activeAppView
            ? appViewTabId(activeAppView)
            : activeTabId
      }
      cwd={sidebarCwd}
      projectRailOpen={projectRailOpen}
      sessionSidebarOpen={sidebarPinnedShown}
      compactRail={!insetLayout && compactTitleNavigation}
      inset={insetLayout}
      rightPanelOpen={rightPanelOpen}
      onToggleRightPanel={
        showRightPanelToggle ? onToggleRightPanel : undefined
      }
      rightPanelDot={(rightPanelChanges?.files ?? 0) > 0}
      rightPanelUnavailable={!!activeAppView}
      canGoBack={!!monoViewId || tabVisitNav.canBack}
      canGoForward={tabVisitNav.canForward}
      onGoBack={onRailBack}
      onGoForward={onRailForward}
      onToggleSidebar={onToggleSidebar}
      onToggleSessionSidebar={onToggleSessionSidebar}
      onSelect={onSelectTitleTab}
      onNew={onNew}
      onGoToFile={onGoToFile}
      onNewTerminal={onNewTerminal}
      onNewSession={
        insetLayout && !settingsOpen && looksLikeProject(sidebarCwd)
          ? onNewFromTitleBar
          : undefined
      }
      onOpenSettings={onOpenSettings}
      onOpenInbox={onOpenInbox}
      onOpenNotes={notesEnabled ? onOpenNotes : undefined}
      onOpenTasks={onOpenTasks}
      onOpenKanban={sessionManagerInSidebar ? onOpenKanban : undefined}
      newTabViews={newTabViewList}
      onOpenView={onOpenViewFromTitleBar}
      onClose={onCloseDisplayedTab}
      onCloseMany={onCloseDisplayedTabs}
      onCloseAll={onCloseAllDisplayedTabs}
      onArchiveTab={onArchiveTitleTab}
      onDeleteTab={onDeleteTitleTab}
      onReorder={onReorderDisplayedTabs}
      onPlaceOnPane={onPlaceTabOnPane}
      onPinFile={onPinFile}
      recents={recents}
      onSelectProject={onSelectProject}
    />
  );

  // Session Manager's pane: only the tab strip, so the "New tab" setting is
  // visible there too (no window buttons, menus or navigation).
  const boardPaneTabs = boardOpen ? (
    <TitleBar
      embedded
      tabs={titleTabs}
      activeId={activeTabId}
      cwd={sidebarCwd}
      onToggleSidebar={onToggleSidebar}
      onSelect={activateTab}
      onNew={onNew}
      onClose={onCloseTitleTab}
      onCloseMany={onCloseTabs}
      onArchiveTab={onArchiveTitleTab}
      onDeleteTab={onDeleteTitleTab}
      onReorder={onReorderTabs}
      onPinFile={onPinFile}
    />
  ) : null;

  const sessionSidebar = (
    <Sidebar
      // Zen's panel has no room for it (L-230).
      peekDisabled={zenMode}
      remoteControlSessionIds={remoteControlDesired}
      mode={mode}
      onModeChange={onModeChange}
      chatSessions={chatSessions}
      sidechatSessions={sidechatSessions}
      onSelectChatSession={onSelectHistorySession}
      onNewChat={onNewChat}
      creatingChat={creatingChat}
      chatError={chatError}
      workingSessionIds={workingSessionIds}
      providerEntries={providerRailEntries}
      selectedProvider={selectedProvider}
      onSelectProvider={onSelectProvider}
      providerPanel={providerPanel}
      onOpenTasks={sidebarPages.tasks}
      onOpenKanban={sessionManagerInSidebar ? sidebarPages.kanban : undefined}
      tasksActive={recordsViewOpen && recordKind === "tasks"}
      kanbanActive={boardOpen}
      cwd={sidebarCwd}
      gitCwd={gitCwd}
      worktreeTabStats={worktreeTabStats}
      onSelectWorkspace={onSelectWorkspace}
      workspaceSwitchPending={
        workspaceNavigation.pending?.project === sidebarCwd
      }
      workspaceSwitchError={
        workspaceNavigation.error?.project === sidebarCwd
          ? workspaceNavigation.error.message
          : undefined
      }
      explorerRootLabel={explorerRootLabel}
      open={sidebarPinnedShown}
      tab={insetLayout ? "sessions" : sidebarTab}
      onTabChange={setSidebarTab}
      rightPanel={
        insetLayout && !settingsOpen && !monoCovers
          ? {
              host: rightPanelHost,
              open: rightPanelOpen || rightPanelClosing,
              tab: rightPanelTab,
              onTabChange: showRightPanel,
            }
          : undefined
      }
      filesSearchOpen={filesSearchOpen}
      onFilesSearchOpenChange={setFilesSearchOpen}
      onOpenFilesSearch={onFindInProject}
      searchFocusToken={searchFocusToken}
      sessions={sidebarHistory}
      busySessionIds={busySessionIds}
      approvalSessionIds={approvalSessionIds}
      activeSessionId={activeSessionId}
      status={historyFailed ? "error" : "idle"}
      pending={historyPending}
      onSelectSession={onSelectHistorySession}
      onSelectRemoteSession={onSelectRemoteSession}
      onRemoteSessionDeleted={onRemoteSessionDeleted}
      onPrefetchSession={onPrefetchHistorySession}
      onSessionNavigationOrder={onSessionNavigationOrder}
      onPlaceSessionOnPane={onPlaceSessionOnPane}
      onOpenSessionInFocus={focusMode ? onFocusDropSession : undefined}
      onRenameSession={onRenameHistorySession}
      onArchiveSession={onArchiveHistorySession}
      onArchiveSessions={onArchiveHistorySessions}
      onPinSession={onPinHistorySession}
      onPinSessions={onPinHistorySessions}
      onSetSessionLinkedWorkItem={onSetHistorySessionLinkedWorkItem}
      reminders={sessionReminders.reminders}
      onSetReminders={sessionReminders.schedule}
      onCancelReminders={sessionReminders.cancel}
      onDeleteSession={onDeleteHistorySession}
      onDeleteSessions={onDeleteHistorySessions}
      onOpenFile={onOpenFile}
      onOpenTerminal={onOpenTerminal}
      onFileMoved={onFileMoved}
      onFileDeleted={onFileDeleted}
      canGoBack={
        !!monoViewId ||
        tabVisitNav.canBack ||
        searchViewOpen ||
        settingsOpen ||
        inboxViewOpen ||
        recordsViewOpen ||
        automationsViewOpen ||
        browserViewOpen ||
        whiteboardViewOpen ||
        clickupViewOpen ||
        shareViewOpen
      }
      canGoForward={tabVisitNav.canForward}
      onGoBack={onRailBack}
      onGoForward={onRailForward}
      onOpenDiff={onOpenWorkingTreeDiff}
      onOpenAllChanges={onOpenAllChanges}
      onOpenCommit={onOpenCommit}
      selectedDiffPath={
        activeTab ? selectedChangePath(activeTab, gitCwd) : undefined
      }
      selectedDiffKind={activeTab ? selectedChangeKind(activeTab) : undefined}
      selectedCommitSha={activeTab ? selectedCommitSha(activeTab) : undefined}
      textHarness={pickTextHarness(active?.harness)}
      recents={recents}
      busyProjectPaths={busyProjectPaths}
      liveAgents={liveAgents}
      onSelectAgent={onSelectLiveAgent}
      onDismissAgent={onDismissLiveAgent}
      onSelectProject={onSelectProjectFromRail}
      onOpenProject={pickProject}
      onRemoveProject={onRemoveProject}
      monos={sidebarMonos}
      monoViewActive={monoCovers}
      onNew={onNew}
      openSessions={openProjectSessions}
      onNewTerminal={onNewTerminal}
      onSearch={sidebarPages.search}
      onOpenInbox={sidebarPages.inbox}
      onOpenInboxItem={onOpenLinkedWorkItem}
      onOpenInboxPaneItem={onOpenInboxPaneItem}
      onOpenNotes={notesEnabled ? sidebarPages.notes : undefined}
      onOpenAutomations={sidebarPages.automations}
      onOpenWhiteboard={sidebarPages.whiteboard}
      onOpenResources={sidebarPages.resources}
      onOpenLearn={learnEnabled ? sidebarPages.learn : undefined}
      // Fork (L-387): ClickUp stays in the sidebar in every project; the page itself handles setup.
      onOpenClickup={sidebarPages.clickup}
      onOpenBrowser={sidebarPages.browser}
      onGoToFile={onGoToFile}
      searchActive={searchViewOpen}
      inboxActive={inboxViewOpen}
      notesActive={recordsViewOpen && recordKind === "notes"}
      onOpenActivity={trackerEnabled ? sidebarPages.activity : undefined}
      activityActive={activityViewOpen}
      automationsActive={automationsViewOpen}
      whiteboardActive={whiteboardViewOpen}
      resourcesActive={resourcesViewOpen}
      learnActive={learnViewOpen}
      clickupActive={clickupViewOpen}
      browserActive={browserViewOpen}
      notesEnabled={notesEnabled}
      // The inset layout has no project rail: the sidebar header's menu
      // switches projects.
      projectRailOpen={!insetLayout && projectRailOpen}
      compactProjectRail={!insetLayout && compactProjectRail}
      titleBarAbove={insetLayout || compactTitleBar}
      inset={insetLayout}
      onToggleProjectRail={onToggleProjectRail}
      unseenFinishedIds={unseenFinishedIds}
      inboxUnseen={inboxUnseen}
      whiteboardUnseen={whiteboardUnseen}
      linkedSessionUpdateIds={linkedSessionUpdateIds}
      settingsOpen={settingsOpen}
      settingsSection={settingsSection}
      onOpenSettings={sidebarPages.settings}
      onOpenNotificationSettings={sidebarPages.notificationSettings}
      onSelectSettingsSection={onSelectSettingsSection}
      onCloseSettings={onCloseSettings}
      updateNotice={updateNotice}
      onOpenWhatsNew={onOpenWhatsNew}
      onDismissUpdate={onDismissUpdate}
    />
  );

  const usageFooter = !usageFooterVisible(
    insetLayout,
    settingsOpen ? "settings" : monoCovers ? "mono" : activeAppView ?? "workspace",
  ) ? null : (
      <UsageFooter
        processSessions={sessions}
        processMetadata={sidebarHistory}
        onStopProcess={onStop}
        onShowTerminal={!monoCovers && isLocalProject(projectCwd) ? onShowProjectTerminal : undefined}
        onPressureChange={transcriptPool.setResourcePressure}
        providers={usageProviders}
        session={usageSession}
        project={usageSource?.cwd ?? projectCwd}
        onSelectAccount={onSelectProviderAccount}
        onManageAccounts={() => openSettings("providers", "provider-accounts")}
        // A Mono in full view has no terminal of its own.
        terminals={monoCovers ? undefined : runningTerminals}
        terminalOpen={!monoCovers && runningTerminalOpen}
        onToggleTerminal={onToggleRunningTerminal}
        onNewTerminal={
          !monoCovers && isLocalProject(projectCwd) ? onNewTerminal : undefined
        }
        onToggleProjectTerminal={
          !monoCovers && isLocalProject(projectCwd)
            ? onToggleProjectTerminal
            : undefined
        }
        projectTerminalActive={
          !monoCovers &&
          !!currentProjectDock &&
          currentProjectDock.pane.files.length > 0
        }
        projectTerminalOpen={!monoCovers && !!currentProjectDock?.open}
        inset={insetLayout}
      />
    );

  // The project terminal docks sit in the workspace grid, or beside the
  // panes in Focus (L-136). They mount in one place only, so a terminal is
  // never attached twice.
  const projectDockHosts = projectTerminals.map((dock) => {
    const show =
      (dock.open || dockClosingShown) &&
      !monoCovers &&
      sameProjectPath(dock.projectPath, projectCwd);
    return (
      <div
        key={dock.projectPath}
        className={
          show ? "h-full min-h-0 min-w-0 w-full overflow-hidden" : "hidden"
        }
        style={show ? { gridArea: "dock" } : undefined}
        aria-hidden={!show}
        data-dock-shown={show ? "" : undefined}
      >
        <ProjectTerminalDock
          dock={dock}
          focused={show && projectTerminalFocused}
          onFocus={focusProjectTerminal}
          onHide={onHideProjectTerminal}
          onSideChange={onProjectTerminalSide}
          onSizePaint={paintDockSize}
          onSizeCommit={commitDockSize}
          onAddTerminal={onNewTerminal}
          onSelectTerminal={onSelectProjectTerminal}
          onCloseTerminal={onCloseProjectTerminal}
          onCloseOtherTerminals={onCloseOtherProjectTerminals}
          onReorderTerminals={onReorderProjectTerminals}
          onTerminalMetaChange={onTerminalMetaChange}
        />
      </div>
    );
  });

  const focusView = focusMode && !zenMode ? (
    <FocusView
      onZen={onToggleZenMode}
      grid={focusGrid}
      sessions={sessions}
      boardCards={sessionBoard.cards}
      recents={recents}
      focusedId={focusPaneId}
      renderPane={(session) => (
        <SessionPane
          {...sessionPaneProps}
          session={session}
          onFocus={onFocusFocusPane}
          onClose={onCloseFocusPane}
          onOpenDiff={onFocusOpenDiff}
          // Handoff and Second opinion open as Focus panes (L-164).
          visible
          focused={session.id === focusPaneId && !projectTerminalFocused}
          inSplit={false}
          addToChatTarget={false}
          composerFocused={
            session.id === focusPaneId &&
            composerFocused &&
            !projectTerminalFocused
          }
          composerFocusToken={composerFocusToken}
        />
      )}
      onGridChange={setFocusGrid}
      onFocusPane={onFocusFocusPane}
      onClosePane={onCloseFocusPane}
      onClosePanes={onCloseFocusPanes}
      onColumnCapChange={onFocusColumnCapChange}
      onExit={onToggleFocusMode}
      onNewChat={onFocusNewChat}
      onStartNew={onFocusStartNew}
      onOpenChat={(sessionId) => void onFocusContinue(sessionId)}
      onImport={
        enabledNativeProviders.length > 0
          ? () => setResumeSessionOpen(true)
          : undefined
      }
      dock={projectDockHosts}
      dockGridRef={dockGridRef}
      // The inset layout's sidebar peeks out over Focus with these pages
      // (L-148), so only the classic layout needs them in the header.
      onOpenTasks={insetLayout ? undefined : sidebarPages.tasks}
      onOpenAutomations={insetLayout ? undefined : sidebarPages.automations}
      onOpenWhiteboard={insetLayout ? undefined : sidebarPages.whiteboard}
      onOpenBrowser={insetLayout ? undefined : sidebarPages.browser}
      onOpenSettings={insetLayout ? undefined : sidebarPages.settings}
      footer={usageFooter}
    />
  ) : null;

  const zenBackToChat = (): void => setZenTool("chat");
  const zenMonoSession = zenMonoSessionId
    ? sessions.find((session) => session.id === zenMonoSessionId)
    : undefined;
  const zenView = zenMode ? (
    <ZenView
      rows={zenRowsShown}
      sessions={sessions}
      boardCards={sessionBoard.cards}
      recents={recents}
      chats={zenChatList}
      focusedId={focusPaneId}
      tool={zenTool}
      onToolChange={setZenTool}
      monoId={zenMonoId}
      showMonos={monosEnabled}
      onOpenMono={(monoId) => {
        setZenTool("monos");
        // Coming back to the open Mono keeps its chat as it was.
        if (monoId !== zenMonoId) void onZenOpenMono(monoId);
      }}
      pinned={zenPinned}
      onTogglePin={onToggleZenPin}
      onOpenSettings={() => void onZenOpenSettings()}
      renderPane={(session) => (
        <SessionPane
          {...sessionPaneProps}
          session={session}
          onFocus={onFocusFocusPane}
          onClose={onCloseFocusPane}
          onOpenDiff={onFocusOpenDiff}
          visible={zenTool === "chat"}
          focused={
            zenTool === "chat" &&
            session.id === focusPaneId &&
            !projectTerminalFocused
          }
          inSplit={false}
          addToChatTarget={false}
          composerFocused={
            zenTool === "chat" &&
            session.id === focusPaneId &&
            composerFocused &&
            !projectTerminalFocused
          }
          composerFocusToken={composerFocusToken}
        />
      )}
      renderTool={(tool) => {
        if (tool === "tasks")
          return (
            <TasksView
              slim
              cwd={projectCwd}
              recents={recents}
              onClose={zenBackToChat}
              onOpenSource={(sessionId) => onZenShow(0, sessionId)}
              onOpenBeside={() => undefined}
            />
          );
        if (tool === "notes")
          return (
            <NotesView
              slim
              tabbed
              active
              cwd={projectCwd}
              scopeProject={appViewScope}
              recents={recents}
              onClose={zenBackToChat}
            />
          );
        if (tool === "automations")
          return (
            <AutomationsView
              slim
              tabbed
              cwd={projectCwd}
              scopeProject={appViewScope}
              recents={recents}
              onClose={zenBackToChat}
              onLaunch={(automation, run) =>
                launchAutomation(automation, run, false)
              }
              onOpenSession={(sessionId) => onZenShow(0, sessionId)}
            />
          );
        if (tool === "phone") return <ShareTab onClose={zenBackToChat} />;
        return (
          <ZenMonoChat
            name={(zenMonoId && findMono(zenMonoId)?.name) || "Mono"}
            chat={
              zenMonoSession ? (
                <SessionPane
                  {...sessionPaneProps}
                  session={zenMonoSession}
                  visible
                  focused={!projectTerminalFocused}
                  inSplit={false}
                  addToChatTarget={false}
                  composerFocused={composerFocused && !projectTerminalFocused}
                  composerFocusToken={composerFocusToken}
                  onOpenMonoSession={(sessionId) =>
                    void onZenShow(0, sessionId)
                  }
                  monoComposerUsage
                />
              ) : null
            }
          />
        );
      }}
      onFocusPane={onFocusFocusPane}
      onShow={(at, sessionId) => void onZenShow(at, sessionId)}
      onNewChat={onZenNewChat}
      onClosePane={onCloseFocusPane}
      onColumnsChange={setZenWide}
      onExit={onToggleZenMode}
      dock={projectDockHosts}
      dockGridRef={dockGridRef}
      footer={usageFooter}
    />
  ) : null;

  return (
    <SessionStateContext.Provider value={sessionState}>
    <FocusModeToggle.Provider
      value={settingsOpen ? onFocusFromSettings : onToggleFocusMode}
    >
    <ZenModeToggle.Provider value={onToggleZenMode}>
    <OrchestrationActions.Provider value={orchestrationActions}>
      <OrchestrationWorkers.Provider value={orchestrationWorkers}>
        <div
          data-zen-fade={zenFade ?? undefined}
          className={`app-shell workspace-background flex h-full flex-col text-content ${
            insetLayout
              ? "inset-shell inset-outer"
              : HAS_NATIVE_GLASS
                ? "bg-background-base/[var(--window-background-opacity)]"
                : "bg-background-base"
          }`}
        >
          <WallpaperVideo />
          <GlassField />
          {titleBarSpansWindow && !focusMode ? workspaceTitleBar : null}
          <SavePromptDialogHost />
          <IdleHibernateWatcher busy={sessions.some(isSessionWorking)} />
          <LinkContextMenu />
          <SessionMetadataAutoWriter />
          {continueOffer
            ? (() => {
                const offered = sessions.find(
                  (session) => session.id === continueOffer.sessionId,
                );
                if (!offered) return null;
                let lastUser = offered.blocks.length - 1;
                while (
                  lastUser >= 0 &&
                  (offered.blocks[lastUser]!.role !== "user" ||
                    offered.blocks[lastUser]!.draft)
                )
                  lastUser--;
                return (
                  <ContinueOnAccountDialog
                    accountLabel={providerAccountLabel(
                      offered.harness as ProviderAccountProvider,
                      continueOffer.accountId,
                    )}
                    blockedReason={continueBlockedFor(offered)}
                    canContinueHere={canContinueOnAccount(offered)}
                    onCard={
                      lastUser >= 0 && !offered.worktreeRemoved
                        ? (preset) => {
                            setContinueOffer(null);
                            onContinue(
                              offered.id,
                              {
                                target: {
                                  harness: offered.harness,
                                  model: offered.model,
                                  modelSettings: offered.modelSettings,
                                },
                                accountId: continueOffer.accountId,
                                preset,
                              },
                              offered.blocks.slice(lastUser),
                            );
                          }
                        : undefined
                    }
                    onContinue={async () => {
                      await continueOnAccount(
                        continueOffer.sessionId,
                        continueOffer.accountId,
                      );
                      setContinueOffer(null);
                    }}
                    onNewChat={() => {
                      setContinueOffer(null);
                      openNewChatOnAccount(offered, continueOffer.accountId);
                    }}
                    onClose={() => setContinueOffer(null)}
                  />
                );
              })()
            : null}
          {resumeSessionOpen ? (
            <ResumeSessionDialog
              providers={enabledNativeProviders}
              onResume={onResumeNativeSession}
              onClose={() => setResumeSessionOpen(false)}
            />
          ) : null}
          {cloudDialog ? (
            <CloudSessionDialog
              key={`${cloudDialog.record.providerAccountId}:${cloudDialog.record.id}`}
              record={cloudDialog.record}
              unsavedMessage={cloudDialog.unsavedMessage}
              onClose={() => setCloudDialog(null)}
              onSaved={(saved) => {
                cloudRecords.add(saved);
                setCloudDialog((current) =>
                  current ? { record: saved } : current,
                );
              }}
            />
          ) : null}
          {/* Focus mode covers the workspace; it stays mounted underneath so
              tabs, terminals and scroll positions are as they were. */}
          <div
            className={focusMode ? "hidden" : "flex min-h-0 min-w-0 flex-1"}
            inert={focusMode || undefined}
          >
            {insetLayout ? (
              <div
                ref={setInsetRailHost}
                className="inset-rail-host flex h-full shrink-0"
              >
                {sessionSidebar}
              </div>
            ) : null}
            {/* `contents` keeps the classic layout's flat row; the inset
                layout stacks the tabs, the card and the footer. */}
            <div
              className={
                insetLayout
                  ? "flex min-h-0 min-w-0 flex-1 flex-col"
                  : "contents"
              }
            >
              <div
                className={
                  insetLayout
                    ? "inset-card mr-1.5 flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[10px] border border-stroke"
                    : "contents"
                }
              >
                {insetLayout ? null : sessionSidebar}

                <div
                  className={`flex min-h-0 min-w-0 flex-1 flex-col${
                    insetLayout ? "" : " body-glass"
                  }`}>
                  <TaskTabActionsContext.Provider value={taskTabActions}>
                    <SessionSurface host={boardOpen ? (boardWorkspaceHost ?? undefined) : undefined} fallbackClassName={chromeSurfaceOpen ? "hidden" : "flex min-h-0 min-w-0 flex-1"}>
                  <div
                    className={
                      searchViewOpen ||
                      settingsOpen ||
                      inboxViewOpen ||
                      (recordsViewOpen && !boardOpen) ||
                      automationsViewOpen ||
                      browserViewOpen ||
                      whiteboardViewOpen ||
                      clickupViewOpen ||
                      shareViewOpen
                        ? "hidden"
                        : "flex min-h-0 min-w-0 flex-1 flex-col"
                    }
                    aria-hidden={
                      searchViewOpen ||
                      settingsOpen ||
                      inboxViewOpen ||
                      (recordsViewOpen && !boardOpen) ||
                      automationsViewOpen ||
                      browserViewOpen ||
                      whiteboardViewOpen ||
                      clickupViewOpen ||
                      shareViewOpen
                    }
                    inert={
                      searchViewOpen ||
                      settingsOpen ||
                      inboxViewOpen ||
                      (recordsViewOpen && !boardOpen) ||
                      automationsViewOpen ||
                      whiteboardViewOpen ||
                      clickupViewOpen ||
                      shareViewOpen ||
                      browserViewOpen ||
                      undefined
                    }
                  >
                    {/* Not inside Session Manager's session pane: that pane is just one chat. */}
                    {!IS_MAC && !boardOpen ? (
                      <MenuBar
                        onNew={onNew}
                        onNewTerminal={onNewTerminal}
                        onToggleTerminal={onToggleProjectTerminal}
                        onGoToFile={onGoToFile}
                        onToggleSidebar={onToggleSidebar}
                        onToggleSessionSidebar={
                          onToggleSessionSidebarShortcut
                        }
                        onShowSourceControl={onToggleChanges}
                        onCloseCurrentTab={
                          activeTabId
                            ? () => onCloseTab(activeTabId)
                            : undefined
                        }
                        onCloseOtherTabs={onCloseOtherTabs}
                        onCloseAllTabs={onCloseAllTabs}
                        onPickProject={pickProject}
                        onFindInProject={onFindInProject}
                        onSearch={onOpenSearch}
                        onOpenInbox={onOpenInbox}
                        onOpenNotes={notesEnabled ? onOpenNotes : undefined}
                        onOpenTasks={onOpenTasks}
                        onOpenWhiteboard={sidebarPages.whiteboard}
                        onOpenResources={sidebarPages.resources}
                        onOpenBrowser={sidebarPages.browser}
                        onOpenKanban={onOpenKanban}
                        onZoomIn={() => {
                          const next = saveUiScale(
                            zoomInUiScale(loadUiScale()),
                          );
                          void applyUiScale(next);
                        }}
                        onZoomOut={() => {
                          const next = saveUiScale(
                            zoomOutUiScale(loadUiScale()),
                          );
                          void applyUiScale(next);
                        }}
                        onZoomReset={() => {
                          saveUiScale(UI_SCALE_DEFAULT);
                          void applyUiScale(UI_SCALE_DEFAULT);
                        }}
                      />
                    ) : null}
                    <div className="flex min-h-0 min-w-0 flex-1">
                      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                        {boardOpen && !monoCovers ? null : titleBarInBody && !focusMode ? workspaceTitleBar : null}

                        <main className="relative flex min-h-0 min-w-0 flex-1">
                          <div
                            ref={focusMode ? undefined : dockGridRef}
                            className="grid h-full min-h-0 min-w-0 flex-1"
                          >
                            {focusMode ? null : projectDockHosts}
                            <div
                              className="relative flex min-h-0 min-w-0 flex-row"
                              style={{ gridArea: "main" }}
                            >
                              <div className="relative min-h-0 min-w-0 flex-1">
                                {tabs.map((tab) => (
                                  <div
                                    key={tab.id}
                                    data-workspace-tab={tab.id}
                                    aria-hidden={
                                      tab.id !== activeTabId || monoCovers
                                    }
                                    className={
                                      tab.id === activeTabId && !monoCovers
                                        ? "absolute inset-0 flex h-full min-h-0 flex-col"
                                        : "hidden"
                                    }
                                  >
                                    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
                                      <PaneTree
                                        {...sessionPaneProps}
                                        visible={
                                          tab.id === activeTabId &&
                                          !inboxViewOpen &&
                                          !monoCovers &&
                                          !focusMode &&
                                          (!boardOpen || boardPaneVisible)
                                        }
                                        layout={tab.layout}
                                        sessions={sessions}
                                        editorPanes={[
                                          ...tab.editorPanes,
                                          ...(tab.terminalPanes ?? []),
                                        ]}
                                        dirtyFileIds={dirtyFiles}
                                        fileErrorCounts={fileErrorCounts}
                                        focusedId={
                                          tab.id === activeTabId &&
                                          !monoViewId &&
                                          !inboxViewOpen &&
                                          !tab.diffFocused &&
                                          !projectTerminalFocused
                                            ? tab.focusedId
                                            : ""
                                        }
                                        addToChatSessionId={
                                          tab.id === activeTabId
                                            ? active?.id
                                            : undefined
                                        }
                                        composerFocused={
                                          composerFocused &&
                                          !projectTerminalFocused &&
                                          !monoViewId &&
                                          !focusMode
                                        }
                                        composerFocusToken={composerFocusToken}
                                        onSelectFile={onSelectFileSurface}
                                        onCloseFile={onCloseFile}
                                        onCloseOtherFiles={onCloseOtherFiles}
                                        onPinFile={onPinFile}
                                        onReorderFiles={onReorderFiles}
                                        onFileDirtyChange={onFileDirtyChange}
                                        onFileErrorCountChange={
                                          onFileErrorCountChange
                                        }
                                        transcriptPool={transcriptPool}
                                        onRatio={(splitId, index, ratio) =>
                                          onRatio(tab.id, splitId, index, ratio)
                                        }
                                        editorNavigation={editorNavigation}
                                        onUpdatePlan={onUpdatePlan}
                                        onMovePane={onMovePane}
                                        onDetachPane={onDetachPane}
                                        onTerminalMetaChange={
                                          onTerminalMetaChange
                                        }
                                      />
                                    </div>
                                  </div>
                                ))}
                                {sessions
                                  .filter((session) =>
                                    isMonoSession(session.id),
                                  )
                                  .map((session) => {
                                    const visible = monoViewId === session.id && !focusMode;
                                    return (
                                      <div
                                        key={session.id}
                                        data-mono-view={session.id}
                                        aria-hidden={!visible}
                                        inert={!visible || undefined}
                                        className={
                                          visible
                                            ? "absolute inset-0 flex h-full min-h-0 flex-col"
                                            : "hidden"
                                        }
                                      >
                                        {insetLayout &&
                                        visible &&
                                        monoViewMono ? (
                                          <MonoViewActions
                                            name={monoLook(monoViewMono).name}
                                            overviewOpen={monoOverviewOpen}
                                            onToggleOverview={
                                              onToggleMonoOverview
                                            }
                                            onOpenSettings={
                                              onOpenMonoViewSettings
                                            }
                                            // The overview header's row, so both share a centre line.
                                            className="absolute right-2.5 top-0 z-10 h-10"
                                          />
                                        ) : null}
                                        <SessionPane
                                          {...sessionPaneProps}
                                          session={session}
                                          visible={visible}
                                          focused={
                                            visible &&
                                            !projectTerminalFocused &&
                                            !monoShownSessionActive
                                          }
                                          inSplit={false}
                                          addToChatTarget={visible}
                                          composerFocused={
                                            visible &&
                                            composerFocused &&
                                            !projectTerminalFocused &&
                                            !monoShownSessionActive
                                          }
                                          composerFocusToken={
                                            composerFocusToken
                                          }
                                          onShowMonoSessions={onShowMonoSessions}
                                          onShowMonoActivity={
                                            onShowMonoActivity
                                          }
                                          onOpenArtifact={onOpenMonoArtifact}
                                          onOpenDiff={onOpenMonoDiff}
                                          onCommitChanges={onCommitMonoChanges}
                                          monoActivityTurnId={
                                            monoActivityShownTurnId
                                          }
                                          onOpenMonoSession={onOpenMonoSession}
                                          monoLaunchedSessions={
                                            visible
                                              ? monoLaunchedSessions
                                              : undefined
                                          }
                                          openMonoSessionId={shownMonoSessionId}
                                          // The inset footer stays under a
                                          // Mono and shows its usage.
                                          monoComposerUsage={!insetLayout}
                                        />
                                      </div>
                                    );
                                  })}
                              </div>
                            </div>
                          </div>
                          {[...linkedWorkItemPanels.values()].map((panel) => (
                            <LinkedWorkItemPanel
                              repairSessions={repairSessions}
                              onRepairChecks={onRepairChecks}
                              onOpenSession={(sessionId) => {
                                closeLinkedWorkItemPanel(panel.sessionId);
                                onOpenInboxSession(sessionId);
                              }}
                              key={panel.sessionId}
                              target={panel.item}
                              cwd={panel.cwd}
                              recents={recents}
                              visible={
                                !searchViewOpen &&
                                !settingsOpen &&
                                !inboxViewOpen &&
                                !recordsViewOpen &&
                                !automationsViewOpen &&
                                !whiteboardViewOpen &&
                                !clickupViewOpen &&
                                !shareViewOpen &&
                                !browserViewOpen &&
                                !monoViewId &&
                                activeLinkedWorkItemPanel?.sessionId ===
                                  panel.sessionId
                              }
                              onClose={() =>
                                closeLinkedWorkItemPanel(panel.sessionId)
                              }
                            />
                          ))}
                          {browserPanelOpen || browserPanelMounted ? (
                            <BrowserSidePanel
                              open={browserPanelOpen}
                              visible={!anyAppViewOpen}
                              width={browserPanelWidth}
                              onWidth={setBrowserPanelWidth}
                              onClose={() => setBrowserPanelOpen(false)}
                              onGone={() => setBrowserPanelMounted(false)}
                            />
                          ) : null}
                          {/* Fork (L-290): Share beside the chats. */}
                          {!focusMode && !anyAppViewOpen ? <SharePanel /> : null}
                        </main>
                      </div>
                      {monoCovers ? monoOverviewPanel : null}
                      {monoSettingsDialog}
                    </div>
                  </div>
                    </SessionSurface>
                  </TaskTabActionsContext.Provider>
                  {searchViewOpen ||
                  (insetLayout && openAppViews.includes("search")) ? (
                    <AppViewSurface active={searchViewOpen}>
                      <SearchView
                        tabbed={insetLayout}
                        open={searchViewOpen}
                        cwd={gitCwd}
                        recents={recents}
                        history={projectHistory}
                        sessions={sessions.filter((session) => !session.inboxAsk)}
                        focusToken={searchViewFocusToken}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        onClose={onLeaveSearch}
                        onToggleSidebar={onToggleSidebar}
                        onOpenFile={onOpenFile}
                        onOpenSession={(sessionId, blockId, query) => {
                          if (blockId)
                            requestTranscriptJump(sessionId, blockId, query);
                          void onSelectHistorySession(sessionId);
                        }}
                        onOpenProject={onSelectProject}
                      />
                    </AppViewSurface>
                  ) : null}
                  <div className="hidden" aria-hidden>
                    {sessions
                      .filter((session) => session.inboxAsk)
                      .map((session) => {
                        const visible =
                          inboxViewOpen &&
                          !focusMode &&
                          inboxAskPortal?.sessionId === session.id;
                        return (
                          <SessionSurface
                            key={session.id}
                            host={visible ? inboxAskPortal.host : undefined}
                          >
                            <SessionPane
                              {...sessionPaneProps}
                              session={session}
                              visible={visible}
                              focused={visible}
                              inSplit={false}
                              composerFocused={composerFocused}
                              composerFocusToken={composerFocusToken}
                            />
                          </SessionSurface>
                        );
                      })}
                  </div>
                  {inboxViewOpen ||
                  (insetLayout && openAppViews.includes("inbox")) ? (
                    <AppViewSurface active={inboxViewOpen}>
                      <InboxView
                        target={inboxTarget}
                        tabbed={insetLayout}
                        active={inboxViewOpen}
                        cwd={sidebarCwd}
                        scopeProject={appViewScope}
                        recents={recents}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        onClose={onLeaveInbox}
                        onToggleSidebar={onToggleSidebar}
                        onStart={onStartInboxItem}
                        onAsk={onAskInboxItem}
                        onAskRestart={onRestartInboxAsk}
                        onAskMount={setInboxAskPortal}
                        sessions={inboxRelatedSessions}
                        repairSessions={repairSessions}
                        onRepairChecks={onRepairChecks}
                        onOpenSession={onOpenInboxSession}
                        onOpenIntegrations={onOpenInboxIntegrations}
                        onPullReview={onPullReview}
                      />
                    </AppViewSurface>
                  ) : null}
                  {notesViewOpen ||
                  (insetLayout && notesEnabled && openAppViews.includes("notes")) ? (
                    <AppViewSurface active={notesViewOpen}>
                      <NotesView
                        tabbed={insetLayout}
                        active={notesViewOpen && !zenMode}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        cwd={projectCwd}
                        scopeProject={appViewScope}
                        recents={recents}
                        onClose={onLeaveNotes}
                        onToggleSidebar={onToggleSidebar}
                      />
                    </AppViewSurface>
                  ) : null}
                  {resourcesViewOpen ||
                  (insetLayout && openAppViews.includes("resources")) ? (
                    <AppViewSurface active={resourcesViewOpen}>
                      <ResourcesView
                        tabbed={insetLayout}
                        active={resourcesViewOpen && !zenMode}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        onClose={onLeaveNotes}
                        onToggleSidebar={onToggleSidebar}
                        onOpenSettings={() => openSettings("resources")}
                      />
                    </AppViewSurface>
                  ) : null}
                  {learnViewOpen ||
                  (insetLayout &&
                    learnEnabled &&
                    openAppViews.includes("learn")) ? (
                    <AppViewSurface active={learnViewOpen}>
                      <LearnView
                        tabbed={insetLayout}
                        active={learnViewOpen && !zenMode}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        onClose={onLeaveNotes}
                        onToggleSidebar={onToggleSidebar}
                      />
                    </AppViewSurface>
                  ) : null}
                  {activityViewOpen ||
                  (insetLayout &&
                    trackerEnabled &&
                    openAppViews.includes("activity")) ? (
                    <AppViewSurface active={activityViewOpen}>
                      <ActivityView
                        tabbed={insetLayout}
                        active={activityViewOpen && !zenMode}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        onClose={onLeaveNotes}
                        onToggleSidebar={onToggleSidebar}
                        onOpenSession={onOpenActivitySession}
                        askChat={
                          askSession ? (
                            <SessionPane
                              {...sessionPaneProps}
                              session={askSession}
                              visible
                              focused={activityViewOpen && !zenMode}
                              inSplit={false}
                              addToChatTarget={false}
                              composerFocused={composerFocused}
                              composerFocusToken={composerFocusToken}
                            />
                          ) : null
                        }
                        askStatus={askStatus}
                        askThreads={askThreadRows}
                        askActiveId={askSessionId}
                        onAskOpen={(id, fresh) => void onAskOpen(id, fresh)}
                        onAskDelete={(id) => void onAskDelete(id)}
                        onOpenSettings={() => openSettings("general", "activity-tracker")}
                      />
                    </AppViewSurface>
                  ) : null}
              {recordsViewOpen && recordKind === "tasks" ? (
                <TasksView
                  active={!zenMode}
                  besideRail={insetLayout || projectRailOpen || compactProjectRail}
                  compactRail={!insetLayout && compactRailActive}
                  cwd={projectCwd}
                  recents={recents}
                  onClose={onLeaveNotes}
                  onToggleSidebar={onToggleSidebar}
                  onOpenSource={onOpenTaskSource}
                  onOpenBeside={onOpenTaskBeside}
                  onWorkOn={workOnTask}
                />
              ) : null}
              {boardOpen ? (
                <SessionBoardView
                  paneTabs={boardPaneTabs}
                  remoteControlSessionIds={remoteControlDesired}
                  cwd={projectCwd}
                  recents={recents}
                  cards={sessionBoard.cards}
                  onAddTodo={addSessionTodo}
                  onEditTodo={editSessionTodo}
                  onStartTodo={async (id) => {
                    await todoManager.start(id);
                  }}
                  onDeleteTodo={async (id) => {
                    await todoManager.delete(id);
                  }}
                  loading={!sessionBoard.ready}
                  error={sessionBoard.error}
                  activeSessionId={active?.id}
                  onWorkspaceHost={setBoardWorkspaceHost}
                  onPaneVisible={setBoardPaneVisible}
                  besideRail={insetLayout || projectRailOpen || compactProjectRail}
                  compactRail={!insetLayout && compactRailActive}
                  onClose={onLeaveNotes}
                  onToggleSidebar={onToggleSidebar}
                  onOpenSession={async (sessionId, altKey) => {
                    const session = await ensureOpenSession(sessionId);
                    if (!session) {
                      // Deleted elsewhere: drop its card instead of showing an error.
                      await forgetBoardSession(sessionId);
                      return false;
                    }
                    await onSelectHistorySession(sessionId, { altKey });
                  }}
                />
              ) : null}
              {todoComposer ? (
                <SessionTodoComposer
                  key={todoComposer.id}
                  initialLaunch={todoComposer.launch}
                  editing={todoComposer.editing}
                  title={
                    todoComposer.task
                      ? `Work on “${todoComposer.task.title}”`
                      : undefined
                  }
                  onClose={() => setTodoComposer(null)}
                  onSave={async (launch) => {
                    await todoManager.write(todoComposer.id, launch, {
                      edit: todoComposer.editing,
                      expectedRevision: todoComposer.revision,
                    });
                  }}
                  onStart={async (launch, reveal) => {
                    const { id, editing, revision, task } = todoComposer;
                    // Saved as a draft first, so a failed start keeps it in Session Manager.
                    await todoManager.write(
                      id,
                      { ...launch, draft: true, reveal: false },
                      { edit: editing, expectedRevision: revision },
                    );
                    await todoManager.start(id);
                    // Working on a task moves it to Progress (never backwards from Review/Completed).
                    if (
                      task &&
                      (task.status === "todo" || task.status === "blocked")
                    )
                      void updateTask(task.id, { status: "in_progress" }).catch(
                        (error: unknown) =>
                          console.warn(
                            "Could not move the task to Progress:",
                            error,
                          ),
                      );
                    if (reveal && (await ensureOpenSession(id)))
                      await onSelectHistorySession(id);
                  }}
                />
              ) : null}
                  {automationsViewOpen ||
                  (insetLayout && openAppViews.includes("automations")) ? (
                    <AppViewSurface active={automationsViewOpen}>
                      <AutomationsView
                        tabbed={insetLayout}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        cwd={projectCwd}
                        scopeProject={appViewScope}
                        recents={recents}
                        onClose={onLeaveAutomations}
                        onToggleSidebar={onToggleSidebar}
                        onLaunch={(automation, run) =>
                          launchAutomation(automation, run, true)
                        }
                        onOpenSession={onOpenAutomationSession}
                      />
                    </AppViewSurface>
                  ) : null}
                  {whiteboardViewOpen ||
                  (insetLayout && openAppViews.includes("whiteboard")) ? (
                    <AppViewSurface active={whiteboardViewOpen}>
                      <WhiteboardView
                        tabbed={insetLayout}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        sheetChat={(sheetId) =>
                          whiteboardChatSession &&
                          whiteboardChats[sheetId] === whiteboardChatSession.id ? (
                            <SessionPane
                              {...sessionPaneProps}
                              session={whiteboardChatSession}
                              visible
                              focused={whiteboardViewOpen && !zenMode}
                              inSplit={false}
                              addToChatTarget={false}
                              composerFocused={composerFocused}
                              composerFocusToken={composerFocusToken}
                            />
                          ) : null
                        }
                        sheetChatStatus={whiteboardChatStatus}
                        onOpenSheetChat={(sheetId, fresh) =>
                          void onOpenSheetChat(sheetId, fresh)
                        }
                        onSheetDeleted={forgetWhiteboardChat}
                        onClose={onLeaveWhiteboard}
                        onToggleSidebar={onToggleSidebar}
                      />
                    </AppViewSurface>
                  ) : null}
                  {clickupViewOpen ||
                  (insetLayout && openAppViews.includes("clickup")) ? (
                    <AppViewSurface active={clickupViewOpen}>
                      <ClickupView
                        tabbed={insetLayout}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        projects={recents.map((recent) => recent.path)}
                        currentProject={projectCwd === "~" ? null : projectCwd}
                        monos={clickupMonos}
                        samePath={sameProjectPath}
                        onClose={onLeaveClickup}
                        onToggleSidebar={onToggleSidebar}
                        onStartSession={onClickupStartSession}
                        onGiveToMono={onClickupGiveToMono}
                        onContinueSession={onClickupContinueSession}
                        sessionStatus={clickupSessionStatus}
                      />
                    </AppViewSurface>
                  ) : null}
                  {browserViewOpen ||
                  (insetLayout && openAppViews.includes("browser")) ? (
                    <AppViewSurface active={browserViewOpen}>
                      <BrowserView
                        active={browserViewOpen}
                        tabbed={insetLayout}
                        besideRail={
                          insetLayout || projectRailOpen || compactProjectRail
                        }
                        compactRail={!insetLayout && compactRailActive}
                        onClose={onLeaveBrowser}
                        onToggleSidebar={onToggleSidebar}
                      />
                    </AppViewSurface>
                  ) : null}
                  {settingsOpen ? (
                    <SettingsView
                      section={settingsSection}
                      anchor={settingsAnchor}
                      notificationProjectPath={notificationProjectPath}
                      notificationSettingsRequest={notificationSettingsRequest}
                      recents={recents}
                      cwd={sidebarCwd}
                      sessions={sidebarHistory}
                      liveSessions={sessions}
                      onRemoveWorktree={onRemoveWorktree}
                      onCheckWorktreeRemoval={onCheckWorktreeRemoval}
                      onDeleteWorktreeSessions={onDeleteWorktreeSessions}
                      besideRail
                      headerHost={insetLayout ? settingsHeaderHost : undefined}
                      onClose={onCloseSettings}
                      onSelectSection={onSelectSettingsSection}
                      onOpenSession={onOpenArchivedSession}
                      onArchiveSession={onArchiveHistorySession}
                      onDeleteSession={onDeleteHistorySession}
                      onRestoreProject={onRestoreProject}
                      onDeleteProject={(path) =>
                        onRemoveProject(path, { purgeData: true })
                      }
                      onOpenWhatsNew={onOpenWhatsNew}
                      onImportSessions={onImportSessions}
                      onResumeSession={enabledNativeProviders.length > 0 ? () => setResumeSessionOpen(true) : undefined}
                      collapsedProjectRailMode={collapsedProjectRailMode}
                      onCollapsedProjectRailModeChange={
                        setCollapsedProjectRailMode
                      }
                    />
                  ) : null}
                  {insetLayout || focusMode ? null : usageFooter}
                </div>
                {insetLayout ? (
                  // Part of the card: the project tools beside the
                  // workspace, behind a hairline.
                  <div
                    ref={setRightPanelRef}
                    inert={rightPanelClosing || undefined}
                    className={
                      insetRightPanelShown
                        ? "relative flex h-full shrink-0 flex-col overflow-hidden border-l border-stroke"
                        : "hidden"
                    }
                  >
                    <div
                      ref={setRightPanelHost}
                      aria-label="Project tools"
                      className="flex min-h-0 flex-1 flex-col"
                    />
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      aria-label="Resize right sidebar"
                      aria-valuenow={rightPanelResize.width}
                      aria-valuemin={RIGHT_PANEL_WIDTH_MIN}
                      aria-valuemax={RIGHT_PANEL_WIDTH_MAX}
                      className={`absolute inset-y-0 -left-px z-10 w-1.5 cursor-col-resize touch-none ${
                        rightPanelResize.dragging
                          ? "bg-content/15"
                          : "hover:bg-content/10"
                      }`}
                      onPointerDown={rightPanelResize.onPointerDown}
                      onDoubleClick={rightPanelResize.onDoubleClick}
                    />
                  </div>
                ) : null}
              </div>
              {insetLayout && !focusMode
                ? (usageFooter ??
                  // Settings has no footer, so the card runs down to the same
                  // gutter as its right edge.
                  <div
                    className={`${settingsOpen ? "h-1.5" : "h-[30px]"} shrink-0`}
                  />)
                : null}
            </div>
          </div>
          {focusView}
          {zenView}
          {/* Fork (L-290): Share over focus mode and app views. L-432: Zen has it as a tab. */}
          {(focusMode || anyAppViewOpen) && !zenMode ? <SharePanel overlay /> : null}

          {filePickerOpen ? (
            <FilePicker
              key={filePickerResetToken}
              open
              cwd={filesCwd}
              openPaths={openFilePaths}
              initialQuery={filePickerInitialQuery}
              onOpenFile={onOpenFile}
              onRunAction={(id) => {
                if (id === "reload") actions.current.onReload();
              }}
              onClose={() => setFilePickerOpen(false)}
            />
          ) : null}

          {chatFilesDialog && (
            <DeleteChatFilesDialog
              title={chatFilesDialog.title}
              fileCount={chatFilesDialog.fileCount}
              folder={chatFilesDialog.folder}
              onClose={(confirmed) => {
                chatFilesDialog.resolve(confirmed);
                setChatFilesDialog(undefined);
              }}
            />
          )}
          {sessionDeleteDialog && (
            <DeleteSessionDialog
              title={sessionDeleteDialog.title}
              unusedWorktree={sessionDeleteDialog.unusedWorktree}
              onClose={(choice) => {
                sessionDeleteDialog.resolve(choice);
                setSessionDeleteDialog(undefined);
              }}
            />
          )}
          <HarnessUpdateNotice
            topOffset={
              TOAST_TOP + (reminderNoticesHeight ? reminderNoticesHeight + 8 : 0)
            }
            onHeightChange={setHarnessUpdateHeight}
          />
          <NewLayoutNotice
            topOffset={
              TOAST_TOP +
              (reminderNoticesHeight ? reminderNoticesHeight + 8 : 0) +
              (harnessUpdateHeight ? harnessUpdateHeight + 8 : 0)
            }
            onHeightChange={setNewLayoutNoticeHeight}
          />
          <WebviewRecoveryNotice />
          {/* Fork (L-530): "Saved to Resources", with Add note and Show. */}
          <ResourceSavedToast />

          <ApprovalToasts
            notices={hiddenApprovalToasts}
            unsent={unsentToasts}
            onResend={onResendTurn}
            onDismissUnsent={onDismissUnsent}
            topOffset={
              TOAST_TOP +
              (reminderNoticesHeight ? reminderNoticesHeight + 8 : 0) +
              (harnessUpdateHeight ? harnessUpdateHeight + 8 : 0) +
              (newLayoutNoticeHeight ? newLayoutNoticeHeight + 8 : 0)
            }
            onFocusSession={onOpenApprovalSession}
            onApproval={onApproval}
          />
          <ReminderNotices
            reminders={sessionReminders.due}
            error={sessionReminders.error}
            onOpen={sessionReminders.open}
            onSnooze={sessionReminders.schedule}
            onDismiss={sessionReminders.cancel}
            onRetry={sessionReminders.refresh}
            onOpenSettings={() => openSettings("general", "notifications")}
            onHeightChange={setReminderNoticesHeight}
          />
          {whatsNewVersion ? (
            <WhatsNewDialog
              version={whatsNewVersion}
              onClose={() => setWhatsNewVersion(null)}
            />
          ) : null}
          {remoteProjectDialogOpen ? (
            <AddRemoteProjectDialog
              onCancel={() => setRemoteProjectDialogOpen(false)}
              onOpen={(key) => {
                setRemoteProjectDialogOpen(false);
                onSelectProject(key);
              }}
            />
          ) : null}
          {providerSignInRequest ? (
            <ProviderSignInDialog
              key={providerSignInRequest.key}
              harness={providerSignInRequest.harness}
              onClose={() => setProviderSignInRequest(null)}
            />
          ) : null}
        </div>
        <TranscriptPoolOutlet pool={transcriptPool} />
      </OrchestrationWorkers.Provider>
    </OrchestrationActions.Provider>
    </ZenModeToggle.Provider>
    </FocusModeToggle.Provider>
    </SessionStateContext.Provider>
  );
}
function conversationTitle(session: Session): string {
  const hostId = isRemoteProjectPath(session.cwd)
    ? remoteSessionFor(session.id)
    : undefined;
  const remote = hostId
    ? cachedRemoteSessionSummary(session.cwd, hostId)
    : undefined;
  const title = sessionDisplayTitle(
    remote?.title ?? session.title,
    remote?.harness ?? session.harness,
  );
  return title === "New session" ? "" : title;
}

function lastUserBlockId(session: Session): string | undefined {
  for (let i = session.blocks.length - 1; i >= 0; i--) {
    if (session.blocks[i]?.role === "user") return session.blocks[i]?.id;
  }
  return undefined;
}

function providerSignInRequestKey(session: Session): string {
  const lastBlockId = session.blocks[session.blocks.length - 1]?.id;
  return `${session.id}:${lastUserBlockId(session) ?? lastBlockId ?? "auth"}`;
}

function selectedChangePath(
  tab: WorkspaceTab,
  gitCwd?: string,
): string | undefined {
  const file = focusedFileTab(tab);
  if (!file) return undefined;
  if (isDiffTab(file)) {
    return displayPath(file.diff.path, gitCwd || file.cwd);
  }
  if (!isFilesystemTab(file) || !file.review) return undefined;
  return displayPath(file.path, gitCwd || file.cwd);
}

function selectedChangeKind(tab: WorkspaceTab): GitFileDiffKind | undefined {
  const file = focusedFileTab(tab);
  return file?.review ? file.changeKind : undefined;
}

function selectedCommitSha(tab: WorkspaceTab): string | undefined {
  const focused = focusedFileTab(tab);
  if (focused && isCommitTab(focused)) return focused.commit.sha;
  for (const pane of tab.editorPanes) {
    const file = pane.files.find((entry) => entry.id === pane.activeFileId);
    if (file && isCommitTab(file)) return file.commit.sha;
  }
}

function isBlankWorkspaceTab(tab: WorkspaceTab, sessions: Session[]): boolean {
  if (tab.editorPanes.some((pane) => pane.files.length > 0)) return false;
  if ((tab.terminalPanes ?? []).some((pane) => pane.files.length > 0))
    return false;
  const ids = leafIds(tab.layout);
  if (ids.length !== 1) return false;
  if (remoteSessionFor(ids[0]) || remotePendingWorktree(ids[0])) return false;
  return isBlankSession(sessions.find((entry) => entry.id === ids[0]));
}

function toTitleTab(
  tab: WorkspaceTab,
  sessions: Session[],
  dirtyFiles: Set<string>,
  unseenFinishedIds: ReadonlySet<string>,
): TitleTab {
  const paneIds = leafIds(tab.layout);
  const multiPane = paneIds.length > 1;
  const tabSessions = paneIds
    .map((id) => sessions.find((session) => session.id === id))
    .filter((session): session is Session => session != null);
  const sessionFocused = tabSessions.some(
    (session) => session.id === tab.focusedId,
  );
  const fileFocused =
    !sessionFocused &&
    (tab.editorPanes.some((pane) => pane.id === tab.focusedId) ||
      (tab.terminalPanes ?? []).some((pane) => pane.id === tab.focusedId));
  const focused =
    sessions.find((session) => session.id === tab.focusedId) ?? tabSessions[0];

  const seen = new Set<HarnessId>();
  const harnesses: HarnessId[] = [];
  const busySeen = new Set<HarnessId>();
  const busyHarnesses: HarnessId[] = [];
  const doneSeen = new Set<HarnessId>();
  const doneHarnesses: HarnessId[] = [];
  const ordered = focused
    ? [focused, ...tabSessions.filter((session) => session.id !== focused.id)]
    : tabSessions;
  for (const session of ordered) {
    if (
      session.busy &&
      !sessionNeedsInput(session) &&
      !busySeen.has(session.harness)
    ) {
      busySeen.add(session.harness);
      busyHarnesses.push(session.harness);
    }
    if (unseenFinishedIds.has(session.id) && !doneSeen.has(session.harness)) {
      doneSeen.add(session.harness);
      doneHarnesses.push(session.harness);
    }
    if (seen.has(session.harness)) continue;
    seen.add(session.harness);
    harnesses.push(session.harness);
  }

  const files: string[] = [];
  const seenKeys = new Set<string>();
  const pushFile = (file: FilePaneTab) => {
    const key = file.terminal
      ? `terminal:${file.id}`
      : file.plan
        ? `plan:${file.plan.blockId}`
        : file.releaseNotes
          ? `release-notes:${file.releaseNotes.version}`
          : file.task
            ? `task:${file.task.taskId}`
            : file.path;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    files.push(
      file.plan?.title?.trim() ||
        (file.releaseNotes
          ? releaseNotesTitle(file.releaseNotes.version)
          : file.task
            ? file.task.title
            : file.terminal
              ? terminalTabLabel(file)
              : basename(file.path)),
    );
  };
  const focusedPane =
    tab.editorPanes.find((pane) => pane.id === tab.focusedId) ??
    (tab.terminalPanes ?? []).find((pane) => pane.id === tab.focusedId);
  const otherPanes = [
    ...tab.editorPanes.filter((pane) => pane.id !== focusedPane?.id),
    ...(tab.terminalPanes ?? []).filter((pane) => pane.id !== focusedPane?.id),
  ];
  const panes = focusedPane ? [focusedPane, ...otherPanes] : otherPanes;
  for (const pane of panes) {
    const active = pane.files.find((file) => file.id === pane.activeFileId);
    if (active) pushFile(active);
  }
  for (const pane of panes) {
    for (const file of pane.files) pushFile(file);
  }

  const more = tabSessions
    .filter((session) => session.id !== focused?.id)
    .map(conversationTitle)
    .filter(Boolean);

  const hasTerminal = (tab.terminalPanes ?? []).some((pane) =>
    pane.files.some(isTerminalTab),
  );
  const focusedFile = focusedFileTab(tab);

  return {
    id: tab.id,
    project: focused
      ? projectName(focused.cwd)
      : focusedFile
        ? projectName(focusedFile.projectCwd ?? focusedFile.cwd)
        : "~",
    title: focused ? conversationTitle(focused) : "",
    sessionId: focused?.id,
    more,
    sessionCount: tabSessions.length,
    harnesses,
    busyHarnesses,
    doneHarnesses,
    files,
    multiPane,
    fileFocused,
    blank: isBlankWorkspaceTab(tab, sessions),
    dirty: tab.editorPanes.some((pane) =>
      pane.files.some(
        (file) => isFilesystemTab(file) && dirtyFiles.has(file.id),
      ),
    ),
    terminal: hasTerminal && harnesses.length === 0,
    previewFileId: previewWorkspaceFile(tab)?.id,
    groupId: tab.groupId,
  };
}

function dropOpenFiles(
  tab: WorkspaceTab,
  shouldDrop: (path: string) => boolean,
): WorkspaceTab {
  let layout = tab.layout;
  let focusedId = tab.focusedId;
  const editorPanes: EditorPane[] = [];
  for (const pane of tab.editorPanes) {
    const files = pane.files.filter(
      (file) => !isFilesystemTab(file) || !shouldDrop(file.path),
    );
    if (files.length === 0) {
      const sibling = siblingLeafId(layout, pane.id);
      const withoutPane = removePane(layout, pane.id);
      if (withoutPane) {
        layout = withoutPane;
        if (focusedId === pane.id)
          focusedId = sibling ?? firstLeafId(withoutPane);
      }
      continue;
    }
    editorPanes.push({
      ...pane,
      files,
      activeFileId: files.some((file) => file.id === pane.activeFileId)
        ? pane.activeFileId
        : files[0].id,
    });
  }
  return { ...tab, layout, focusedId, editorPanes };
}

function nudgeWorkspace(cwd?: string) {
  invalidateProjectFiles(cwd);
  notifyDirsChanged();
}

function nudgeOpenEditors(event: HarnessEvent, cwd: string) {
  if (event.type !== "tool.updated") return;
  const completed = event.status === "completed" || event.status === "success";

  const kind = event.kind?.trim().toLowerCase();
  if (kind === "execute" || event.preview?.kind === "shell") {
    if (!completed) return;
    nudgeWatchedFiles();
    window.setTimeout(() => nudgeWatchedFiles(), 150);
    notifyGitChanged();
    nudgeWorkspace(cwd);
    window.setTimeout(() => nudgeWorkspace(cwd), 150);
    return;
  }

  if (!isEditTool(event.kind, event.title, event.preview)) return;
  const resolved = [
    ...(event.paths ?? []),
    ...(event.preview?.path ? [event.preview.path] : []),
  ]
    .map((path) => resolveWorkspacePath(path, cwd) ?? path)
    .filter((path, index, paths) => paths.indexOf(path) === index);
  if (completed) {
    // A successful edit is authoritative. Reload it even if a startup race or
    // coarse filesystem timestamp makes the mtime appear unchanged.
    invalidateWatchedFiles(resolved.length > 0 ? resolved : undefined);
  } else if (resolved.length > 0) {
    nudgeWatchedFiles(resolved);
  }
  if (completed) {
    window.setTimeout(
      () => nudgeWatchedFiles(resolved.length > 0 ? resolved : undefined),
      150,
    );
    notifyGitChanged();
    nudgeWorkspace(cwd);
  }
}
