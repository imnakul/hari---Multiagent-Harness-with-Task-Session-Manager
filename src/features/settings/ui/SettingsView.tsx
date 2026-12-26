import { invoke } from "@tauri-apps/api/core";
import { createPortal } from "react-dom";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ConnectionsSettings } from "../../connections/ui/ConnectionsSettings";
import { LearnCloudSetting } from "../../learn/ui/LearnCloud";
import { MobileSettings } from "../../mobile/ui/MobileSettings";
import { AsideLinkSettings } from "../../aside-link/ui/AsideLinkSettings";
import {
  useActivePaneStyle,
  useInactivePaneDim,
} from "../../workspace/ui/PaneRing";
import { useSessionOverviewReturn } from "../../sessions/ui/useSessionMetadata";
import {
  DEFAULT_NOTES_INSTRUCTIONS,
  SESSION_AI_EFFORTS,
  SESSION_AI_EFFORT_LABEL,
  loadSessionMetadataAi,
  saveSessionMetadataAi,
  subscribeSessionMetadataAi,
  type SessionMetadataAiSettings,
} from "../../sessions/model/sessionMetadataAi";
import { DEFAULT_IMPROVE_INSTRUCTIONS } from "../../prompt-improve/model/promptImprove";
import { ResourcesSettings } from "../../resources/ui/ResourcesSettings";
import { applyCaptureShortcut } from "../../resources/ui/useResourceCapture";
import {
  DEFAULT_CAPTURE_SHORTCUT,
  updateResourceSettings,
  useResourceSettings,
} from "../../resources/model/resourceSettings";
import {
  DEFAULT_MODE_INSTRUCTIONS,
  PROMPT_MODE_META,
  type LessonMode,
} from "../../prompt-improve/model/promptModes";
import {
  clearPromptMemory,
  loadPromptImproveSettings,
  loadPromptMemory,
  removeProjectMemory,
  savePromptImproveSettings,
  savePromptMemory,
  setProjectGlossary,
  subscribePromptImproveSettings,
  subscribePromptMemory,
  type PromptImproveSettings,
} from "../../prompt-improve/model/promptImproveStore";
import {
  improveShortcutLabel,
  promptModeShortcutLabel,
} from "../../prompt-improve/ui/usePromptImprove";
import { ask } from "@tauri-apps/plugin-dialog";
import {
  ArrowDownCircle,
  Check,
  ChevronDown,
  ExternalLink,
  FolderOpen,
  Globe,
  ImagePlus,
  Loader,
  Pencil,
  Plus,
  Star,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "../../../shared/ui/icons";
import {
  createContext,
  useCallback,
  useId,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  COLOR_SURFACE_STYLES,
  isColorSurfaceStyle,
  loadGroupColorStyle,
  saveGroupColorStyle,
  subscribeGroupColorStyle,
} from "../../../shared/ui/colorSurface";
import {
  loadRepoColorMode,
  saveRepoColorMode,
  subscribeRepoColorMode,
} from "../../source-control/model/repoColors";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import {
  ColorPickerPopover,
  ColorSwatchRow,
} from "../../../shared/ui/ColorPickerPopover";
import { Popover } from "../../../shared/ui/Popover";
import { SegmentedSwitch } from "../../../shared/ui/SegmentedSwitch";
import { saveVisualDefault, useVisualDefault } from "../../visual/model/visualAnswers";
import { VisualCost } from "../../visual/ui/VisualCost";
import { VisualModeSwitch } from "../../visual/ui/VisualModeSwitch";
import { glassMaskUrl } from "../../../app/shell/GlassField";
import {
  GLASS_POINT_LABELS,
  GLASS_POINT_POSITIONS,
  GLASS_POINTS,
  GLASS_POINTS_FOLLOW,
  GLASS_SCREEN_PRESETS,
  loadGlassMode,
  loadGlassPoints,
  matchGlassScreenPreset,
  saveGlassMode,
  saveGlassPoints,
  screenField,
  subscribeGlassChange,
  type GlassMode,
  type GlassPoint,
  type GlassPoints,
  type GlassScreenPreset,
} from "../model/glassField";
import { UpdateToasts } from "./UpdateToasts";
import {
  checkCliUpdates,
  type CliUpdateNotice,
} from "../../../integrations/harness/core/cliVersions";
import { JiraSettings } from "./JiraSettings";
import { GradientBlurBackground } from "./GradientBlurBackground";
import { McpSettings } from "./McpSettings";
import { StorageSettings } from "./StorageSettings";
import { DebugInspector } from "../../debug-inspector/ui/DebugInspector";
import { SettingsToggle as Toggle } from "./SettingsToggle";
import { saveSidebarInboxTab, useSidebarInboxTab } from "../../inbox/model/sidebarInboxTab";
import { saveSidebarNavLayout, useSidebarNavLayout } from "../../../app/shell/sidebarNavLayout";
import {
  useAiNotesEnabled,
  useTrackerEnabled,
} from "../../activity/model/useActivityRecorder";
import {
  saveAiNotesEnabled,
  saveTrackerEnabled,
} from "../../activity/model/activity";
import { InboxProviderMark } from "../../inbox/ui/InboxProviderMark";
import { RemoveProjectDialog } from "../../projects/ui/RemoveProjectDialog";
import { WindowControls } from "../../../app/shell/WindowControls";
import { setIdleHibernate, useIdleHibernate } from "../../../app/shell/IdleHibernate";
import {
  COUNTDOWN_SECOND_CHOICES,
  IDLE_MINUTE_CHOICES,
  formatDuration,
} from "../../../app/shell/idleHibernateModel";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useColorScheme } from "../../../shared/hooks/useColorScheme";
import { useFlipOrder } from "../../../shared/hooks/useFlipOrder";
import {
  WORKSPACE_THEMES,
  WORKSPACE_THEME_DEFAULT,
  isWorkspaceThemeId,
  type WorkspacePalette,
  type WorkspaceThemeId,
} from "../model/workspaceThemes";
import {
  applyChatBackground,
  applyChatBackgroundEmptyOpacity,
  applyChatBackgroundSessionOpacity,
  applyChatBackgroundScope,
  applyDiffPalette,
  applyAccentColor,
  applyBodyGlass,
  applyPopoverBlur,
  applyPopoverHighlight,
  applyWallpaperOpacity,
  applyWallpaperPath,
  applyManagedWallpaperChoice,
  applyWallpaperEffect,
  subscribeWallpaperEffectError,
  applyWindowGlassStrength,
  applyWindowGlassAreaTints,
  loadWindowGlassAreas,
  saveWindowGlassAreas,
  matchWindowGlassPreset,
  WINDOW_GLASS_AREAS_FOLLOW,
  WINDOW_GLASS_PRESETS,
  type WindowGlassArea,
  type WindowGlassAreas,
  type WindowGlassPreset,
  applyPopoverSurfaceOpacity,
  applyTerminalFont,
  applyTerminalFontSize,
  applyUiFont,
  applyUiFontSize,
  applyThemePreference,
  applySidebarBlur,
  applySidebarOpacity,
  applyThemeDarkLightness,
  applyThemeLightLightness,
  applyThemeTint,
  applyWorkspaceTheme,
  BODY_GLASS_DEFAULT,
  INSET_LAYOUT_DEFAULT,
  INSET_GLASS_DEFAULT,
  ACCENT_COLOR_DEFAULT,
  CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT,
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
  POPOVER_BLUR_DEFAULT,
  POPOVER_BLUR_MAX,
  POPOVER_BLUR_MIN,
  POPOVER_HIGHLIGHT_DEFAULT,
  POPOVER_HIGHLIGHT_MAX,
  POPOVER_HIGHLIGHT_MIN,
  WALLPAPER_OPACITY_DEFAULT,
  WALLPAPER_OPACITY_MAX,
  WALLPAPER_OPACITY_MIN,
  WINDOW_GLASS_STRENGTH_DEFAULT,
  WINDOW_GLASS_STRENGTH_MAX,
  WINDOW_GLASS_STRENGTH_MIN,
  POPOVER_SURFACE_OPACITY_DEFAULT,
  POPOVER_SURFACE_OPACITY_MAX,
  POPOVER_SURFACE_OPACITY_MIN,
  TERMINAL_FONT_DEFAULT,
  TERMINAL_FONT_OPTIONS,
  TERMINAL_FONT_SIZE_DEFAULT,
  TERMINAL_FONT_SIZE_MAX,
  TERMINAL_FONT_SIZE_MIN,
  UI_FONT_DEFAULT,
  UI_FONT_OPTIONS,
  UI_FONT_SIZE_DEFAULT,
  UI_FONT_SIZE_MAX,
  UI_FONT_SIZE_MIN,
  THEME_PREFERENCE_DEFAULT,
  chatBackgroundSrc,
  loadBodyGlass,
  loadInsetLayout,
  loadInsetGlass,
  loadAccentColor,
  loadChatBackgroundEmptyOpacity,
  loadChatBackgroundPath,
  loadChatBackgroundSessionOpacity,
  loadChatBackgroundScope,
  loadPopoverBlur,
  loadPopoverHighlight,
  loadWallpaperOpacity,
  loadWallpaperPath,
  loadWallpaperEffect,
  loadWindowGlassStrength,
  loadPopoverSurfaceOpacity,
  loadTerminalFont,
  loadTerminalFontSize,
  loadUiFont,
  loadUiFontSize,
  loadDiffPalette,
  loadNewThreadBackgroundEffect,
  loadThemeDarkLightness,
  loadThemePreference,
  loadSidebarBlur,
  loadSidebarOpacity,
  loadThemeHue,
  loadThemeLightLightness,
  loadThemeSaturation,
  loadWorkspaceTheme,
  loadTranscriptLayout,
  loadTranscriptAnchor,
  saveBodyGlass,
  saveInsetLayout,
  saveInsetGlass,
  subscribeInsetLayout,
  saveAccentColor,
  saveChatBackgroundEmptyOpacity,
  saveChatBackgroundPath,
  saveChatBackgroundSessionOpacity,
  saveChatBackgroundScope,
  savePopoverBlur,
  savePopoverHighlight,
  saveWallpaperOpacity,
  saveWallpaperPath,
  saveWallpaperEffect,
  saveWindowGlassStrength,
  savePopoverSurfaceOpacity,
  saveTerminalFont,
  saveTerminalFontSize,
  saveUiFont,
  saveUiFontSize,
  saveDiffPalette,
  setNewThreadBackgroundEffect,
  saveThemeDarkLightness,
  saveThemeLightLightness,
  saveThemePreference,
  saveSidebarBlur,
  saveSidebarOpacity,
  saveThemeHue,
  saveThemeSaturation,
  saveWorkspaceTheme,
  isLightScheme,
  saveTranscriptLayout,
  saveTranscriptAnchor,
  syncNativeGlass,
  TRANSCRIPT_ANCHOR_CHANGE_EVENT,
  loadShowExcludedFiles,
  saveShowExcludedFiles,
  SHOW_EXCLUDED_FILES_DEFAULT,
  SIDEBAR_BLUR_DEFAULT,
  SIDEBAR_BLUR_MAX,
  SIDEBAR_BLUR_MIN,
  SIDEBAR_OPACITY_DEFAULT,
  SIDEBAR_OPACITY_MAX,
  SIDEBAR_OPACITY_MIN,
  THEME_DARK_LIGHTNESS_DEFAULT,
  THEME_DARK_LIGHTNESS_MAX,
  THEME_DARK_LIGHTNESS_MIN,
  THEME_HUE_DEFAULT,
  THEME_HUE_MAX,
  THEME_HUE_MIN,
  THEME_LIGHT_LIGHTNESS_DEFAULT,
  THEME_LIGHT_LIGHTNESS_MAX,
  THEME_LIGHT_LIGHTNESS_MIN,
  THEME_SATURATION_DEFAULT,
  THEME_SATURATION_MAX,
  THEME_SATURATION_MIN,
  type TerminalFontId,
  type ThemePreference,
  type ChatBackgroundScope,
  type UiFontId,
  DIFF_PALETTE_DEFAULT,
  type DiffPalette,
  NEW_THREAD_BACKGROUND_EFFECTS,
  NEW_THREAD_BACKGROUND_EFFECT_LABELS,
  NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTIONS,
  NEW_THREAD_BACKGROUND_EFFECT_DEFAULT,
  type NewThreadBackgroundEffect,
  type TranscriptLayout,
  isWallpaperVideo,
} from "../model/appearance";
import {
  pickAndSaveChatBackground,
  removeChatBackground,
} from "../../projects/model/chatBackground";
import {
  applyUiScale,
  loadUiScale,
  saveUiScale,
  subscribeUiScale,
  UI_SCALE_DEFAULT,
  UI_SCALE_PERCENTS,
} from "../model/uiScale";
import {
  getHarnessAvailabilitySnapshot,
  hasHarnessEvidence,
  harnessUnavailableHint,
  isHarnessAvailable,
  probeHarnessAvailability,
  subscribeHarnessAvailability,
} from "../../../integrations/harness/core/availability";
import {
  inspectHarnessBinary,
  type HarnessBinaryInspection,
} from "../../../integrations/harness/core/child";
import {
  loadProviderBinaryPath,
  providerBinaryPathChangePending,
  saveProviderBinaryPath,
  type ConfigurableBinaryProvider,
} from "../../providers/model/providerBinaryPaths";
import {
  compareSemver,
  MINIMUM_OPENCODE_VERSION,
  parseOpenCodeVersion,
} from "../../../integrations/harness/providers/opencode/opencodeProtocol";
import { refreshHarnessCatalogs, enforceHarnessIdleLimit } from "../../../integrations/harness/core/registry";
import {
  getProviderCheckSnapshot,
  runProviderCheck,
  subscribeProviderCheck,
} from "../../providers/model/providerCheck";
import { getCliCatalogSnapshot, subscribeCliCatalog } from "../../../integrations/harness/providers/antigravity-cli/antigravityCliCatalog";
import { HELPER_ISOLATION } from "../../../integrations/harness/core/helperIsolation";
import {
  loginHarness,
  supportsHarnessLogin,
} from "../../../integrations/harness/core/auth";
import {
  defaultModelId,
  firstEnabledHarness,
  getModelSnapshot,
  hasLiveCatalog,
  loadDefaultModels,
  loadHiddenPickerProviders,
  loadLastModelChoice,
  modelsFor,
  resolveModel,
  saveDefaultModel,
  saveLastModelChoice,
  savePickerProviderVisible,
  subscribeModels,
} from "../../sessions/model/models";
import {
  pathKey,
  prettyCwd,
  projectKey,
  projectName,
} from "../../../shared/lib/paths";
import { pickFolders, revealPath } from "../../../platform/tauri/fs";
import {
  loadGrainStrength,
  loadSlideshowFolder,
  loadSlideshowSeconds,
  loadSlideshowShuffle,
  type LookExperiment,
  lookExperimentsIn,
  saveGrainStrength,
  saveLookExperiment,
  saveSlideshowSettings,
  SLIDESHOW_INTERVALS,
  useLookExperiment,
} from "../model/lookExperimentFlags";
import { IS_LINUX, IS_MAC, IS_WIN } from "../../../platform/tauri/platform";
import {
  loadArchivedProjects,
  looksLikeProject,
  subscribeArchivedProjects,
  type ArchivedProject,
  type RecentProject,
} from "../../projects/model/recents";
import {
  HARNESSES,
  HARNESS_TITLE,
  sessionDisplayTitle,
  type HarnessId,
} from "../../sessions/model/session";
import {
  loadProjectProviderSettings,
  projectProvidersRevision,
  setProjectDefaultModel,
  setProjectDefaultProvider,
  setProjectProviderHidden,
  subscribeProjectProviders,
} from "../../sessions/model/projectProviders";
import {
  announceProviderAccountsChange,
  newProviderAccount,
  preferredProviderAccountId,
  providerAccounts,
  providerAccountsDefaultFirst,
  providerAccountExists,
  setPreferredProviderAccount,
  PROVIDER_ACCOUNT_PROVIDERS,
  removeProviderAccount,
  renameProviderAccount,
  saveProviderAccount,
  subscribeProviderAccounts,
  supportsProviderAccounts,
  supportsAccountProfiles,
  type ProviderAccount,
  type ProviderAccountProvider,
} from "../../providers/model/providerAccounts";
import { removeProviderAccountCredentials } from "../../providers/model/providerAccountCredentials";
import {
  identityKey,
  identityOrganizationTag,
  useProviderAccountIdentities,
} from "../../providers/model/providerAccountIdentity";
import { ProviderAccountSubtitle } from "../../providers/ui/ProviderAccountSubtitle";
import {
  saveLinkCardStyle,
  saveLinkPreviewMode,
  useLinkCardStyle,
  useLinkPreviewMode,
} from "../model/linkPreviewSettings";
import {
  saveTerminalLinkTarget,
  useTerminalLinkTarget,
} from "../model/terminalLinkSettings";
import {
  saveComposerAutocorrect,
  saveContinueMode,
  savePacedReveal,
  saveCodeWrap,
  useCodeWrap,
  usePacedReveal,
  saveMaskEmails,
  saveNewLayoutPromptDismissed,
  saveRailMonosPinned,
  saveShowRemainingUsage,
  useComposerAutocorrect,
  useContinueMode,
  useMaskEmails,
  useRailMonosPinned,
  useShowRemainingUsage,
} from "../model/displayPrefs";
import {
  accountStatus,
  accountUsageKey,
  useProviderAccountUsage,
} from "../../providers/model/accountUsage";
import { clearCachedRateLimits } from "../../providers/model/rateLimitsCache";
import {
  AccountStatusLabel,
  AccountUsageMeters,
  AccountUsageRefresh,
} from "../../providers/ui/ProviderAccountUsage";
import {
  loadSessionSidebarFilters,
  saveSessionSidebarFilters,
} from "../../sessions/model/sessionFilters";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import {
  clearInboxCache,
  githubStatus,
  type GithubStatus,
} from "../../inbox/model/githubTasks";
import {
  disconnectGitlab,
  gitlabConnected,
  saveGitlabConfig,
} from "../../inbox/model/gitlab";
import {
  azureDevOpsConnected,
  disconnectAzureDevOps,
  saveAzureDevOpsConfig,
} from "../../inbox/model/azureDevOps";
import {
  disconnectLinear,
  LINEAR_CHANGE_EVENT,
  linearConnected,
  listLinearTeams,
  loadHiddenLinearTeamIds,
  notifyLinearChange,
  saveHiddenLinearTeamIds,
  saveLinearToken,
  type LinearTeam,
} from "../../inbox/model/linear";
import {
  loadTabGroupColors,
  loadTabGroupCustomColors,
  loadTabGroupLabels,
  loadTabGroupMascots,
  resolveTabGroupColor,
  resolveTabGroupLabel,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
} from "../../workspace/model/tabGroups";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { ProjectLogoIcon } from "../../projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { PixelMascot } from "../../projects/ui/PixelMascot";
import {
  defaultMonoName,
  listMonos,
  monoLook,
  monoProjectsPhrase,
  monosSnapshot,
  subscribeMonos,
  updateMono,
  type Mono,
} from "../../monos/model/mono";
import { resetMonoDefaults } from "../../monos/model/monoFiles";
import { ConfirmReset } from "../../monos/ui/ConfirmReset";
import {
  filterKeybindings,
  loadAiHelperSettings,
  currentKeybindings,
  loadClaudeHooks,
  loadNewChatExecution,
  loadCheckProvidersOnStartup,
  loadIdleAgentLimit,
  loadCloseToTray,
  loadCollapsedProjectRailMode,
  loadComposerRunner,
  loadCompactModelLabels,
  loadGpuTerminalRendering,
  loadProcessMonitor,
  saveProcessMonitor,
  loadInteractiveIdleMinutes,
  saveInteractiveIdleMinutes,
  loadInteractiveFolderTrust,
  saveInteractiveFolderTrust,
  loadDetailedContext,
  loadDiffViewer,
  loadFileTabMode,
  loadFollowUpBehavior,
  loadFormatOnSave,
  loadGridArcadeEnabled,
  loadLiveAgentsEnabled,
  loadModelControls,
  loadSessionManagerInSidebar,
  loadLearnEnabled,
  loadNotesEnabled,
  loadSessionLabels,
  loadSessionMetadataHover,
  saveSessionLabels,
  saveSessionMetadataHover,
  saveSessionOverviewReturn,
  SESSION_OVERVIEW_RETURN_CHOICES,
  ACTIVE_PANE_STYLES,
  INACTIVE_PANE_DIMS,
  saveActivePaneStyle,
  saveInactivePaneDim,
  loadAllAccountsUsage,
  loadRemainingQuota,
  loadMonosEnabled,
  loadMonoMenuBarIcon,
  loadKeybindingOverrides,
  saveMonoMenuBarIcon,
  subscribeMonoMenuBarIcon,
  loadQuickComposerEnabled,
  loadQuickComposerShortcut,
  loadTabAnimationsEnabled,
  saveClaudeHooks,
  saveNewChatExecution,
  type NewChatExecution,
  saveCheckProvidersOnStartup,
  saveIdleAgentLimit,
  IDLE_AGENT_LIMITS,
  type IdleAgentLimit,
  saveCloseToTray,
  saveCollapsedProjectRailMode,
  saveComposerRunner,
  saveCompactModelLabels,
  saveGpuTerminalRendering,
  saveAiHelperSettings,
  saveDetailedContext,
  saveDiffViewer,
  saveFileTabMode,
  saveFollowUpBehavior,
  saveFormatOnSave,
  saveGridArcadeEnabled,
  saveLiveAgentsEnabled,
  saveSessionManagerInSidebar,
  saveModelControls,
  saveLearnEnabled,
  saveNotesEnabled,
  subscribeLearnEnabled,
  saveAllAccountsUsage,
  saveRemainingQuota,
  saveMonosEnabled,
  subscribeMonosEnabled,
  saveKeybindingOverride,
  validateKeybindingShortcut,
  saveQuickComposerEnabled,
  saveQuickComposerShortcut,
  loadShareBarEnabled,
  loadShareBarShortcut,
  saveShareBarEnabled,
  saveShareBarShortcut,
  SHARE_BAR_COMMAND,
  SHARE_BAR_DEFAULT_SHORTCUT,
  RESOURCES_CAPTURE_COMMAND,
  subscribeKeybindings,
  type KeybindingOverride,
  saveTabAnimationsEnabled,
  searchSettings,
  parseAiHelperSettings,
  CLASSIC_LAYOUT_HIDDEN_SETTINGS,
  INSET_LAYOUT_HIDDEN_SETTINGS,
  settingsSectionDescription,
  settingsSectionLabel,
  COLLAPSED_PROJECT_RAIL_MODE_DEFAULT,
  AI_HELPER_PROVIDERS,
  subscribeAiHelperSettings,
  type CollapsedProjectRailMode,
  type AiHelperSettings,
  type AiHelperTarget,
  type DiffViewer,
  type FileTabMode,
  type FollowUpBehavior,
  type ModelControls,
  type SettingsSearchResult,
  type SettingsSectionId,
} from "../model/settings";
import { loadSoundsEnabled, saveSoundsEnabled } from "../model/sounds";
import {
  loadFileOpeningBehavior,
  loadSessionOpeningBehavior,
  saveFileOpeningBehavior,
  saveSessionOpeningBehavior,
  type OpeningBehavior,
} from "../model/openingBehavior";
import { setQuickComposerShortcut } from "../../quick-composer/model/quickComposer";
import { setShareBarShortcut } from "../../mobile/model/shareBar";
import {
  isGlobalShortcut,
  QUICK_COMPOSER_DEFAULT_SHORTCUT,
  quickComposerShortcutLabel,
  quickComposerShortcutPreview,
  shortcutFromKeyEvent,
} from "../../quick-composer/model/quickComposerShortcut";
import {
  cachedNotificationPermission,
  loadNotificationsEnabled,
  openNotificationSettings,
  probeNotificationPermission,
  requestNotificationPermission,
  saveNotificationsEnabled,
  type NotificationPermission,
} from "../../notifications/model/notifications";
import {
  installPendingUpdate,
  packageManagedInstall,
  packageManagerHint,
  readAppVersion,
  runUpdateFlow,
  type UpdaterSnapshot,
} from "../../../app/model/updater";

import { SkillsPage } from "../../skills/ui/SkillsPage";
import { PromptsPage } from "../../prompts/ui/PromptsPage";
import { ProjectNotificationSettings } from "../../notifications/ui/ProjectNotificationSettings";
import { WorktreesPage } from "../../source-control/ui/WorktreesPage";
import {
  removeWorktree,
  type RemoveWorktree,
} from "../../source-control/model/worktrees";
import type { Session } from "../../sessions/model/session";
import { getCustomBinary } from "../../../integrations/harness/core/customBinary";
import { clearManagedWallpaper, pickImage } from "../../../platform/tauri/fs";
import { IS_WINDOWS } from "../../../platform/tauri/platform";
import { MigrationView } from "../../sessions/ui/MigrationView";
import { SelectMenu } from "../../sessions/ui/SelectMenu";
import { modelOptionMarks } from "../../sessions/ui/ModelBadges";
import { SharedHoverHighlight } from "../../sessions/ui/SharedHoverHighlight";
import { TerminalSpinner } from "../../sessions/ui/TerminalSpinner";

/**
 * The `data-setting-id` Settings should reveal when it opens: one of the ids in
 * `SETTINGS_INDEX`. Inbox integrations pass their provider id.
 */
export type SettingsAnchor = string;

const settingDomId = (id: string) => `setting-${id}`;

/** The row or group Settings just jumped to, so it can flash where you landed. */
const RevealedSetting = createContext<string | null>(null);

type Props = {
  section: SettingsSectionId;
  /** Card to scroll to; the General page is too long to land at the top. */
  anchor?: SettingsAnchor | null;
  /** Project to focus when opening notification settings from a quick action. */
  notificationProjectPath?: string | null;
  /** Changes for each quick action, including repeated requests for one project. */
  notificationSettingsRequest?: number;
  recents?: RecentProject[];
  cwd: string;
  sessions: SessionSummary[];
  liveSessions?: Session[];
  onRemoveWorktree?: RemoveWorktree;
  onCheckWorktreeRemoval?: RemoveWorktree;
  onDeleteWorktreeSessions?: (
    sessionIds: readonly string[],
  ) => Promise<boolean>;
  besideRail?: boolean;
  /**
   * The inset layout's title bar slot. When given, the breadcrumb and actions
   * render there in place of the tabs and the page drops its own header row;
   * `null` means the slot hasn't mounted yet, so neither shows for a frame.
   */
  headerHost?: HTMLElement | null;
  onClose: () => void;
  /** Lets search jump to a setting that lives on another page. */
  onSelectSection?: (section: SettingsSectionId) => void;
  onOpenSession: (sessionId: string) => void;
  onArchiveSession: (sessionId: string, archived: boolean) => void;
  onDeleteSession: (sessionId: string) => void;
  onRestoreProject?: (path: string) => void;
  onDeleteProject?: (path: string) => void;
  onOpenWhatsNew: (version: string) => void;
  onImportSessions: (sessions: Session[]) => void;
  /** Opens the Resume session dialog; absent while no native provider is enabled. */
  onResumeSession?: () => void;
  collapsedProjectRailMode?: CollapsedProjectRailMode;
  onCollapsedProjectRailModeChange?: (mode: CollapsedProjectRailMode) => void;
};

export function SettingsView({
  section,
  anchor = null,
  notificationProjectPath = null,
  notificationSettingsRequest = 0,
  recents,
  cwd,
  sessions,
  liveSessions,
  onRemoveWorktree = removeWorktree,
  onCheckWorktreeRemoval,
  onDeleteWorktreeSessions,
  besideRail = false,
  headerHost,
  onClose,
  onSelectSection,
  onOpenSession,
  onArchiveSession,
  onDeleteSession,
  onRestoreProject,
  onDeleteProject,
  onOpenWhatsNew,
  onImportSessions,
  onResumeSession,
  collapsedProjectRailMode,
  onCollapsedProjectRailModeChange,
}: Props) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const [revealed, setRevealed] = useState<string | null>(anchor);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const appearance = useAppearanceSettings(
    collapsedProjectRailMode,
    onCollapsedProjectRailModeChange,
  );

  useEffect(() => setRevealed(anchor), [anchor, notificationSettingsRequest]);

  // Section is a dependency so a search result on another page scrolls once
  // that page has mounted the row.
  useEffect(() => {
    if (!revealed) return;
    // A project quick action lets the project card focus itself after discovery.
    if (!(revealed === "project-notifications" && notificationProjectPath)) {
      document
        .getElementById(settingDomId(revealed))
        ?.scrollIntoView?.({ block: "center" });
    }
    const timer = window.setTimeout(() => setRevealed(null), 1800);
    return () => window.clearTimeout(timer);
  }, [revealed, section, notificationProjectPath, notificationSettingsRequest]);

  const onReveal = useCallback(
    (next: SettingsSectionId, settingId: string | null) => {
      if (next !== section) onSelectSection?.(next);
      setRevealed(settingId);
    },
    [onSelectSection, section],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    // Let dialogs and other Settings controls handle Escape first.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The breadcrumb and page actions, in the page's own header row or the
  // inset title bar. There the bar already sits 6px past the rail, and the
  // card ends 6px short of the window, so the padding keeps both ends 10px
  // inside the card's edges.
  const inTitleBar = headerHost !== undefined;
  const settingsHeader = (
    <>
      <div
        className={`flex min-w-0 flex-1 items-center gap-2 text-[13px] ${
          inTitleBar ? "pr-3 pl-1" : "px-3"
        }`}
      >
        <span className="shrink-0 text-content/45">Settings</span>
        <span aria-hidden className="shrink-0 text-content/25">
          /
        </span>
        <span className="min-w-0 truncate text-content">
          {settingsSectionLabel(section)}
        </span>
      </div>
      <div
        className={`flex shrink-0 items-center gap-1.5 ${
          inTitleBar ? "pr-4" : "pr-2"
        }`}
        data-tauri-drag-region="false"
      >
        {section === "appearance" ? (
          <button
            type="button"
            onClick={appearance.restoreDefaults}
            className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-content/50 hover:bg-content/10 hover:text-content"
          >
            <RotateCcw className="size-3.5" strokeWidth={1.75} />
            Restore defaults
          </button>
        ) : null}
        <SettingsSearch onReveal={onReveal} />
      </div>
    </>
  );

  return (
    <div
      role="region"
      aria-label="Settings"
      data-app-settings
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {headerHost !== undefined ? (
        headerHost &&
        createPortal(
          <div className="flex h-full min-w-0 flex-1 items-center">
            {settingsHeader}
          </div>,
          headerHost,
        )
      ) : (
        <div
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {IS_MAC && !besideRail ? <div className="w-[78px] shrink-0" /> : null}
          {settingsHeader}
          {IS_MAC ? null : <WindowControls />}
        </div>
      )}

      {section === "skills" ? (
        <SkillsPage
          key={cwd}
          cwd={cwd}
          header={
            <PageHeader
              title={settingsSectionLabel(section)}
              description={settingsSectionDescription(section)}
            />
          }
        />
      ) : section === "prompts" ? (
        <PromptsPage
          header={
            <PageHeader
              title={settingsSectionLabel(section)}
              description={settingsSectionDescription(section)}
            />
          }
        />
      ) : (
        <RevealedSetting.Provider value={revealed}>
          <div
            ref={lockOverscroll}
            className="@container/settings min-h-0 flex-1 overflow-y-auto overscroll-none"
          >
            <div className="mx-auto w-full max-w-5xl px-5 py-6 pb-16 @min-[560px]/settings:px-8 @min-[560px]/settings:py-8">
              {section === "providers" ? null : (
                <PageHeader
                  title={settingsSectionLabel(section)}
                  description={settingsSectionDescription(section)}
                  action={
                    section === "migration" && onResumeSession ? (
                      <SecondaryButton onClick={onResumeSession}>
                        <ArrowDownCircle
                          aria-hidden
                          className="size-3.5"
                          strokeWidth={1.75}
                        />
                        Resume session
                      </SecondaryButton>
                    ) : undefined
                  }
                />
              )}
              {section === "general" ? (
                <GeneralPage onOpenWhatsNew={onOpenWhatsNew} />
              ) : null}
              {section === "connections" ? (
                <div className="flex flex-col gap-10">
                  <ConnectionsSettings />
                  <MobileSettings />
                  <AsideLinkSettings />
                </div>
              ) : null}
              {section === "appearance" ? (
                <AppearancePage appearance={appearance} />
              ) : null}
              {section === "chat" ? <ChatPage /> : null}
              {section === "debug-inspector" ? <Group title="Read-only diagnostics" description="Observe existing activity. Inspector controls affect only the diagnostic buffer."><DebugInspector sessions={sessions} /></Group> : null}
              {section === "keybindings" ? <KeybindingsPage /> : null}
              {section === "monos" ? <MonosPage /> : null}
              {section === "mcp" ? (
                <McpSettings cwd={cwd} />
              ) : null}
              {section === "providers" ? (
                <ProvidersPage cwd={cwd} recents={recents} />
              ) : null}
              {section === "worktrees" ? (
                <WorktreesPage
                  cwd={cwd}
                  recents={recents}
                  liveSessions={liveSessions}
                  onRemove={onRemoveWorktree}
                  onCheckRemove={onCheckWorktreeRemoval}
                  onDeleteSessions={onDeleteWorktreeSessions}
                />
              ) : null}
              {section === "inbox" ? (
                <InboxPage
                  cwd={cwd}
                  recents={recents}
                  notificationProjectPath={notificationProjectPath}
                  notificationSettingsRequest={notificationSettingsRequest}
                />
              ) : null}
              {section === "archive" ? (
                <ArchivePage
                  cwd={cwd}
                  sessions={sessions}
                  onOpenSession={onOpenSession}
                  onArchiveSession={onArchiveSession}
                  onDeleteSession={onDeleteSession}
                  onRestoreProject={onRestoreProject}
                  onDeleteProject={onDeleteProject}
                />
              ) : null}
              {section === "storage" ? (
                <StorageSettings onOpenSession={onOpenSession} />
              ) : null}
              {section === "resources" ? <ResourcesSettings /> : null}
              {section === "migration" ? (
                <MigrationView onImportSessions={onImportSessions} />
              ) : null}
              {section === "experimentation" ? <ExperimentationPage /> : null}
            </div>
          </div>
        </RevealedSetting.Provider>
      )}
    </div>
  );
}

/** Jumps to any setting by name, including ones on another page. */
function SettingsSearch({
  onReveal,
}: {
  onReveal: (section: SettingsSectionId, settingId: string | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const results = useMemo(
    () =>
      searchSettings(
        query,
        undefined,
        insetLayout
          ? INSET_LAYOUT_HIDDEN_SETTINGS
          : CLASSIC_LAYOUT_HIDDEN_SETTINGS,
      ),
    [query, insetLayout],
  );
  const open = query.trim().length > 0;

  useEffect(() => setActive(0), [query]);

  const go = (result: SettingsSearchResult | undefined) => {
    if (!result) return;
    onReveal(result.section, result.settingId);
    setQuery("");
    input.current?.blur();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(results.length - 1, index + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      go(results[active]);
    }
  };

  return (
    <div ref={root} className="relative shrink-0">
      <label className="flex h-7 w-48 items-center gap-2 rounded-md border border-content/10 px-2 text-content/45 focus-within:border-content/20">
        <Search className="size-3.5 shrink-0" strokeWidth={1.75} />
        <input
          ref={input}
          role="combobox"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search settings"
          aria-label="Search settings"
          aria-expanded={open}
          aria-controls={listId}
          spellCheck={false}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear settings search"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
            className="grid size-4 shrink-0 place-items-center rounded text-content/45 hover:text-content"
          >
            <X className="size-3" strokeWidth={2} />
          </button>
        ) : null}
      </label>
      {open ? (
        <Popover
          anchor={root}
          side="bottom"
          align="end"
          width={300}
          maxHeight={320}
          onDismiss={(reason) => {
            setQuery("");
            if (reason === "escape") input.current?.focus();
          }}
          id={listId}
          role="listbox"
          aria-label="Settings search results"
          className="overflow-y-auto overscroll-contain p-1"
        >
          {results.length === 0 ? (
            <p className="px-2 py-1.5 text-[12px] text-content/45">
              No matching settings
            </p>
          ) : (
            results.map((result, index) => (
              <button
                key={`${result.section}:${result.settingId ?? "*"}`}
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => go(result)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] ${
                  index === active
                    ? "bg-selection text-content"
                    : "text-content hover:bg-content/5"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{result.label}</span>
                <span className="shrink-0 text-[11px] text-content/40">
                  {result.settingId ? result.sectionLabel : "Page"}
                </span>
              </button>
            ))
          )}
        </Popover>
      ) : null}
    </div>
  );
}

function ExperimentationPage(): ReactElement {
  const [processMonitor, setProcessMonitor] = useState(loadProcessMonitor);
  const [interactiveIdle, setInteractiveIdle] = useState(() =>
    String(loadInteractiveIdleMinutes()),
  );
  const [interactiveFolderTrust, setInteractiveFolderTrust] = useState(
    loadInteractiveFolderTrust,
  );
  const [detailedContext, setDetailedContext] = useState(loadDetailedContext);
  const [remainingQuota, setRemainingQuota] = useState(loadRemainingQuota);
  const [allAccountsUsage, setAllAccountsUsage] = useState(
    loadAllAccountsUsage,
  );
  const [compactModelLabels, setCompactModelLabels] = useState(
    loadCompactModelLabels,
  );

  const onDetailedContext = (next: boolean): void => {
    saveDetailedContext(next);
    setDetailedContext(next);
  };

  const onRemainingQuota = (next: boolean): void => {
    saveRemainingQuota(next);
    setRemainingQuota(next);
  };

  const onAllAccountsUsage = (next: boolean): void => {
    saveAllAccountsUsage(next);
    setAllAccountsUsage(next);
  };

  const [gpuTerminalRendering, setGpuTerminalRendering] = useState(
    loadGpuTerminalRendering,
  );

  const onCompactModelLabels = (next: boolean): void => {
    saveCompactModelLabels(next);
    setCompactModelLabels(next);
  };

  return (
    <>
      <Row
        id="process-monitor"
        label="Process monitor"
        description="Show CPU, memory and GPU for MonoCode-owned process trees in the bottom bar. Sampling runs only while enabled."
      >
        <Toggle
          label="Process monitor"
          on={processMonitor}
          onChange={(next) => {
            saveProcessMonitor(next);
            setProcessMonitor(next);
          }}
        />
      </Row>
      <Row
        id="interactive-idle"
        label="Interactive idle shutdown"
        description="Stop an empty Claude Interactive process after 5–60 idle minutes, only when no background work or interaction is pending. The next message resumes the same native session."
      >
        <input
          aria-label="Interactive idle shutdown minutes"
          type="number"
          min={5}
          max={60}
          className="w-20 rounded border border-stroke bg-surface-1 px-2 py-1 text-sm text-content"
          value={interactiveIdle}
          onChange={(event) => {
            const value = event.target.value;
            setInteractiveIdle(value);
            const next = Number(value);
            if (value && Number.isFinite(next) && next >= 5 && next <= 60)
              saveInteractiveIdleMinutes(next);
          }}
          onBlur={() => {
            const next = Math.min(
              60,
              Math.max(5, Math.round(Number(interactiveIdle) || 15)),
            );
            saveInteractiveIdleMinutes(next);
            setInteractiveIdle(String(next));
          }}
        />
      </Row>
      <Row
        id="interactive-folder-trust"
        label="Trust chat folders for Claude Interactive"
        description="Before Claude Interactive starts, mark the chat's folder as trusted in Claude's own settings, so Claude never stops at its hidden “Do you trust this folder?” question. Turn off to have Claude ask in the native terminal instead."
      >
        <Toggle
          label="Trust chat folders for Claude Interactive"
          on={interactiveFolderTrust}
          onChange={(next) => {
            saveInteractiveFolderTrust(next);
            setInteractiveFolderTrust(next);
          }}
        />
      </Row>
      <Row
        label="Detailed context"
        description="Show the full context inspector with usage breakdowns, quota, costing, skills, and System & Tools details. Values are estimated and might not be fully accurate yet."
      >
        <Toggle
          label="Detailed context"
          on={detailedContext}
          onChange={onDetailedContext}
        />
      </Row>
      <Row
        label="Remaining quota"
        description="Show plan limits as quota remaining—for example, 42% left—instead of quota already used."
      >
        <Toggle
          label="Remaining quota"
          on={remainingQuota}
          onChange={onRemainingQuota}
        />
      </Row>
      <Row
        id="all-accounts-usage"
        label="All accounts usage"
        description="Show usage for every configured provider account in the bottom bar at once, instead of only the selected account. Extra accounts collapse into a +N chip."
      >
        <Toggle
          label="All accounts usage"
          on={allAccountsUsage}
          onChange={onAllAccountsUsage}
        />
      </Row>
      <Row
        id="compact-model-labels"
        label="Compact model labels"
        description="Show each compact sidebar thread’s model, including the model handling its active turn when it differs from the next-turn selection."
      >
        <Toggle
          label="Compact model labels"
          on={compactModelLabels}
          onChange={onCompactModelLabels}
        />
      </Row>
      <Row
        id="gpu-terminal-rendering"
        label="GPU terminal rendering"
        description="Draw visible terminals with the graphics card (WebGL) instead of the CPU, which helps during heavy output. Up to 8 terminals use it at once; if the GPU fails, a terminal quietly falls back to normal drawing."
      >
        <Toggle
          label="GPU terminal rendering"
          on={gpuTerminalRendering}
          onChange={(next) => {
            saveGpuTerminalRendering(next);
            setGpuTerminalRendering(next);
          }}
        />
      </Row>
      <LookExperimentRows />
    </>
  );
}

const OPENING_BEHAVIOR_OPTIONS: { value: OpeningBehavior; label: string }[] = [
  { value: "new", label: "New tab" },
  { value: "current", label: "Current tab" },
  { value: "both", label: "Both" },
];

function GeneralPage({
  onOpenWhatsNew,
}: {
  onOpenWhatsNew: (version: string) => void;
}) {
  const [soundsEnabled, setSoundsEnabled] = useState(loadSoundsEnabled);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    loadNotificationsEnabled,
  );
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermission>(cachedNotificationPermission);
  const [notesEnabled, setNotesEnabled] = useState(loadNotesEnabled);
  const learnEnabled = useSyncExternalStore(
    subscribeLearnEnabled,
    loadLearnEnabled,
    () => false,
  );
  const trackerEnabled = useTrackerEnabled();
  const aiNotesEnabled = useAiNotesEnabled();
  const [sessionLabels, setSessionLabels] = useState(loadSessionLabels);
  const sessionOverviewReturn = useSessionOverviewReturn();
  const [sessionMetadataHover, setSessionMetadataHover] = useState(
    loadSessionMetadataHover,
  );
  const [fileOpeningBehavior, setFileOpeningBehavior] = useState(
    loadFileOpeningBehavior,
  );
  const [sessionOpeningBehavior, setSessionOpeningBehavior] = useState(
    loadSessionOpeningBehavior,
  );
  const [liveAgentsEnabled, setLiveAgentsEnabled] = useState(
    loadLiveAgentsEnabled,
  );
  const [sessionManagerInSidebar, setSessionManagerInSidebar] = useState(
    loadSessionManagerInSidebar,
  );
  const [fileTabMode, setFileTabMode] = useState<FileTabMode>(loadFileTabMode);
  const [tabAnimationsEnabled, setTabAnimationsEnabled] = useState(
    loadTabAnimationsEnabled,
  );
  const [closeToTray, setCloseToTray] = useState(loadCloseToTray);
  const [checkProvidersOnStartup, setCheckProvidersOnStartup] = useState(
    loadCheckProvidersOnStartup,
  );
  const [quickComposerEnabled, setQuickComposerEnabled] = useState(
    loadQuickComposerEnabled,
  );
  const [quickComposerError, setQuickComposerError] = useState<string | null>(
    null,
  );
  // Fork (Hari, L-314): read from Windows; null in dev builds, which never
  // add themselves to the sign-in programs.
  const [launchOnStartup, setLaunchOnStartup] = useState<boolean | null>(null);
  const [launchOnStartupError, setLaunchOnStartupError] = useState<string | null>(
    null,
  );
  useEffect(() => {
    if (!IS_WIN) return;
    let cancelled = false;
    void invoke<boolean | null>("startup_launch_get")
      .then((on) => {
        if (!cancelled) setLaunchOnStartup(on);
      })
      .catch((error: unknown) => console.warn("Launch on startup: could not read it", error));
    return () => {
      cancelled = true;
    };
  }, []);

  // The user may flip the switch in System Settings and come back: re-read
  // the OS state whenever the window regains focus while the toggle is on.
  useEffect(() => {
    if (!notificationsEnabled) return;
    const refresh = () => {
      void probeNotificationPermission().then(setNotificationPermission);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [notificationsEnabled]);

  const onSoundsEnabled = (next: boolean) => {
    saveSoundsEnabled(next);
    setSoundsEnabled(next);
  };

  const onNotificationsEnabled = (next: boolean) => {
    saveNotificationsEnabled(next);
    setNotificationsEnabled(next);
    if (!next) return;
    void requestNotificationPermission().then(setNotificationPermission);
  };

  const onNotesEnabled = (next: boolean) => {
    saveNotesEnabled(next);
    setNotesEnabled(next);
  };

  const onSessionLabels = (next: boolean): void => {
    saveSessionLabels(next);
    setSessionLabels(next);
  };

  const onSessionMetadataHover = (next: boolean): void => {
    saveSessionMetadataHover(next);
    setSessionMetadataHover(next);
  };

  const onQuickComposerEnabled = (next: boolean) => {
    setQuickComposerError(null);
    void setQuickComposerShortcut(next)
      .then(() => {
        saveQuickComposerEnabled(next);
        setQuickComposerEnabled(next);
      })
      .catch((error: unknown) => {
        // Keep the previous persisted preference when native registration fails.
        setQuickComposerError(String(error));
      });
  };

  const onLiveAgentsEnabled = (next: boolean) => {
    saveLiveAgentsEnabled(next);
    setLiveAgentsEnabled(next);
  };

  const onSessionManagerInSidebar = (next: boolean) => {
    saveSessionManagerInSidebar(next);
    setSessionManagerInSidebar(next);
  };

  const onFileTabMode = (next: FileTabMode) => {
    saveFileTabMode(next);
    setFileTabMode(next);
  };

  const onFileOpeningBehavior = (next: OpeningBehavior) => {
    saveFileOpeningBehavior(next);
    setFileOpeningBehavior(next);
  };

  const onSessionOpeningBehavior = (next: OpeningBehavior) => {
    saveSessionOpeningBehavior(next);
    setSessionOpeningBehavior(next);
  };

  const onTabAnimationsEnabled = (next: boolean) => {
    saveTabAnimationsEnabled(next);
    setTabAnimationsEnabled(next);
  };

  const onCheckProvidersOnStartup = (next: boolean) => {
    saveCheckProvidersOnStartup(next);
    setCheckProvidersOnStartup(next);
  };

  const onCloseToTray = (next: boolean) => {
    saveCloseToTray(next);
    setCloseToTray(next);
  };

  const onLaunchOnStartup = (next: boolean) => {
    setLaunchOnStartupError(null);
    setLaunchOnStartup(next);
    void invoke("startup_launch_set", { on: next }).catch((error: unknown) => {
      setLaunchOnStartup(!next);
      setLaunchOnStartupError(String(error));
    });
  };

  return (
    <>
      <Group
        title="Alerts"
        description="How MonoCode reaches you while you are looking somewhere else."
      >
        <Row
          id="sounds"
          label="Sounds"
          description="Short cues for project activity, finished turns, and available updates. Choose project notification categories in Inbox settings. Switches and Copy on a finished turn also play."
        >
          <Toggle
            label="Sounds"
            on={soundsEnabled}
            onChange={onSoundsEnabled}
          />
        </Row>
        <Row
          id="notifications"
          label="Notifications"
          description="Notify when a reminder is due, or when an agent finishes or needs input in another session or while MonoCode is in the background. Click the notification to open that session."
        >
          {notificationsEnabled && notificationPermission === "denied" ? (
            <NotificationsBlocked />
          ) : null}
          {notificationsEnabled && notificationPermission === "unsupported" ? (
            <span className="text-[12px] text-content/45">
              Not available on this platform
            </span>
          ) : null}
          <Toggle
            label="Notifications"
            on={notificationsEnabled}
            onChange={onNotificationsEnabled}
          />
        </Row>
      </Group>

      <Group
        title="Workspace"
        description="How project navigation and workspace tabs behave."
      >
        <Row
          id="file-tabs"
          label="File tabs"
          description="Open files beside the active chat, or give each file a normal tab in the top bar. Top-bar files can still be combined into split panes."
        >
          <Segmented
            label="File tabs"
            value={fileTabMode}
            options={[
              { value: "pane", label: "Beside chat" },
              { value: "workspace", label: "Top bar" },
            ]}
            onChange={onFileTabMode}
          />
        </Row>
        <Row
          id="file-opening-behavior"
          label="File behaviour"
          description="Choose whether a file opens in a new tab or reuses the current file tab. Both reuses on a normal click and opens a new tab with Shift+click (Alt+click also works). Unsaved files are never replaced."
        >
          <Segmented
            label="File behaviour"
            value={fileOpeningBehavior}
            options={OPENING_BEHAVIOR_OPTIONS}
            onChange={onFileOpeningBehavior}
          />
        </Row>
        <Row
          id="session-opening-behavior"
          label="Session behaviour"
          description="Choose whether a session opens in a new tab or reuses the focused session tab when it is safe. Both reuses on a normal click and opens a new tab with Shift+click (Alt+click also works)."
        >
          <Segmented
            label="Session behaviour"
            value={sessionOpeningBehavior}
            options={OPENING_BEHAVIOR_OPTIONS}
            onChange={onSessionOpeningBehavior}
          />
        </Row>
        <Row
          id="tab-animations"
          label="Tab animations"
          description="Animate tabs as they open and close. Turn this off for instant tab changes."
        >
          <Toggle
            label="Tab animations"
            on={tabAnimationsEnabled}
            onChange={onTabAnimationsEnabled}
          />
        </Row>
        <Row
          id="notes"
          label="Notes"
          description="A global markdown notebook on the project rail. Save a finished turn from the transcript, then mention it later with @note or add it to chat."
        >
          <Toggle label="Notes" on={notesEnabled} onChange={onNotesEnabled} />
        </Row>
        <Row
          id="learn"
          label="Learn"
          description="Practise design, product and technical words with questions and flashcards, and get feedback from Claude, Codex or Antigravity. Your answers are saved on this computer."
        >
          <Toggle label="Learn" on={learnEnabled} onChange={saveLearnEnabled} />
        </Row>
        <Row
          id="learn-sync"
          label="Learn sync"
          description="Keep Learn the same on your computer and phone through your own Convex project, even when the other one is off. Everything is encrypted before it leaves this computer."
        >
          <LearnCloudSetting />
        </Row>
        <Row
          id="activity-tracker"
          label="Activity tracker"
          description="Logs every prompt and finished agent turn on this machine and shows your day in Activity on the project rail: agent time per project, plus app, website, idle and meeting time when ActivityWatch is running. Turn this off to stop all tracking and hide Activity."
        >
          <Toggle
            label="Activity tracker"
            on={trackerEnabled}
            onChange={saveTrackerEnabled}
          />
        </Row>
        <Row
          id="activity-notes"
          label="Activity notes (Antigravity)"
          description="With the tracker on, Google's Antigravity CLI (agy) writes a short note after each prompt or finished turn, using your own agy sign-in and quota. It sees prompt text, a short reply excerpt, repo, branch, app names, website domains and meeting times — never code, window or tab titles, or full URLs."
        >
          <Toggle
            label="Activity notes"
            on={trackerEnabled && aiNotesEnabled}
            onChange={saveAiNotesEnabled}
            disabled={!trackerEnabled}
          />
        </Row>
        <Row
          id="session-labels"
          label="Show label where available"
          description="When a chat has a label (set it at the top of its Session overview), show it in accent colour in place of the chat title on session cards and tabs."
        >
          <Toggle
            label="Show label where available"
            on={sessionLabels}
            onChange={onSessionLabels}
          />
        </Row>
        <Row
          id="session-metadata-hover"
          label="Show metadata on hover"
          description="Hovering a chat card or tab shows its label, where it left off and its Summary headings instead of the branch and folder details. Chats without a label or Summary keep the usual hover."
        >
          <Toggle
            label="Show metadata on hover"
            on={sessionMetadataHover}
            onChange={onSessionMetadataHover}
          />
        </Row>
        <Row
          id="session-overview-return"
          label="Open Session overview when you come back"
          description="When you come back to a chat you have been away from for this long, open its Session overview on the Summary. Only chats with a Summary open it."
        >
          <Segmented
            label="Open Session overview when you come back"
            value={sessionOverviewReturn}
            options={SESSION_OVERVIEW_RETURN_CHOICES.map((value) => ({
              value,
              label: value === "off" ? "Off" : `${value} min`,
            }))}
            onChange={saveSessionOverviewReturn}
          />
        </Row>
        {(IS_MAC || IS_WIN) && (
          <Row
            id="quick-composer"
            label="Quick composer"
            description={`Press ${quickComposerShortcutLabel(loadQuickComposerShortcut())} in any app to float a prompt over it and start a session without switching to MonoCode. Change the shortcut in Keybindings. Enter starts it in the background; ${IS_MAC ? "⌘Return" : "Ctrl+Enter"} starts it and brings the session forward.${IS_WIN ? " Alt+Space normally opens the Windows window menu; assigning it here uses it for Quick Composer while MonoCode is running." : ""}`}
          >
            {quickComposerError ? (
              <span className="text-[12px] text-content/45">
                {quickComposerError}
              </span>
            ) : null}
            <Toggle
              label="Quick composer"
              on={quickComposerEnabled}
              onChange={onQuickComposerEnabled}
            />
          </Row>
        )}
        <Row
          id="working-agents"
          label="Working agents"
          description="When two or more chats are in flight, a card on the project rail lists them so you can jump across projects. Finished turns stay until you open that session."
        >
          <Toggle
            label="Working agents"
            on={liveAgentsEnabled}
            onChange={onLiveAgentsEnabled}
          />
        </Row>
        <Row
          id="session-manager-sidebar"
          label="Session Manager in sidebar"
          description="Shows the Session Manager board in the sidebar. It is always in the View menu, and agents can still use it."
        >
          <Toggle
            label="Session Manager in sidebar"
            on={sessionManagerInSidebar}
            onChange={onSessionManagerInSidebar}
          />
        </Row>
        <Row
          id="check-providers-on-startup"
          label="Check providers when MonoCode opens"
          description="Runs a quick background check a moment after launch, so models are ready when you start."
        >
          <Toggle
            label="Check providers when MonoCode opens"
            on={checkProvidersOnStartup}
            onChange={onCheckProvidersOnStartup}
          />
        </Row>
        {IS_WIN && (
          <Row
            id="close-to-tray"
            label="Close to tray"
            description="Closing a window hides it to the system tray instead of quitting, so running agents keep going. Reopen from the tray icon, and quit for real from its menu. Turn this off to have close end the window."
          >
            <Toggle
              label="Close to tray"
              on={closeToTray}
              onChange={onCloseToTray}
            />
          </Row>
        )}
        {IS_WIN && launchOnStartup !== null && (
          <Row
            id="launch-on-startup"
            label="Launch on startup"
            description="Start MonoCode in the tray when you sign in to Windows, so your phone can reach this computer without opening a window."
          >
            {launchOnStartupError ? (
              <span className="text-[12px] text-content/45">
                {launchOnStartupError}
              </span>
            ) : null}
            <Toggle
              label="Launch on startup"
              on={launchOnStartup}
              onChange={onLaunchOnStartup}
            />
          </Row>
        )}
        {IS_WIN && <AutoHibernateRows />}
      </Group>

      <Group title="About">
        <UpdateRow onOpenWhatsNew={onOpenWhatsNew} />
      </Group>
    </>
  );
}

/** Choices for a time picker, plus the saved value when the phone set another. */
function timeOptions(
  choices: readonly number[],
  saved: number,
  toSeconds: number,
): { value: string; label: string }[] {
  const values = choices.includes(saved) ? [...choices] : [...choices, saved].sort((a, b) => a - b);
  return values.map((value) => ({ value: String(value), label: formatDuration(value * toSeconds) }));
}

/**
 * Fork (Hari, L-292, L-468): auto-hibernate's switch and times. Saved in Rust,
 * shared with the bottom-bar button and the phone's Control tab.
 */
function AutoHibernateRows(): ReactNode {
  const state = useIdleHibernate();
  const [error, setError] = useState<string | null>(null);
  const save = (patch: Parameters<typeof setIdleHibernate>[0]): void => {
    setError(null);
    setIdleHibernate(patch).catch(() => setError("Couldn't save. Try again."));
  };
  return (
    <>
      <Row
        id="auto-hibernate"
        label="Auto-hibernate"
        description="Hibernates the computer once no chat is working and the keyboard and mouse have not been touched for a while. A countdown shows on top of every app and on your phone first; touching the keyboard or mouse, or Stop, starts the wait over. Stays on after hibernating."
      >
        {error ? <span className="text-[12px] text-red-400">{error}</span> : null}
        <Toggle label="Auto-hibernate" on={state.on} onChange={(on) => save({ on })} />
      </Row>
      {state.on && (
        <>
          <Row
            id="auto-hibernate-idle"
            label="Idle time"
            description="How long with no chat working and no keyboard or mouse input before the countdown starts."
          >
            <Select
              label="Idle time"
              value={String(state.idleMinutes)}
              options={timeOptions(IDLE_MINUTE_CHOICES, state.idleMinutes, 60)}
              onChange={(value) => save({ idleMinutes: Number(value) })}
            />
          </Row>
          <Row
            id="auto-hibernate-countdown"
            label="Countdown"
            description="How long the countdown runs before the computer hibernates."
          >
            <Select
              label="Countdown"
              value={String(state.countdownSeconds)}
              options={timeOptions(COUNTDOWN_SECOND_CHOICES, state.countdownSeconds, 1)}
              onChange={(value) => save({ countdownSeconds: Number(value) })}
            />
          </Row>
        </>
      )}
    </>
  );
}

function ChatPage() {
  const [aiHelper, setAiHelper] = useState(loadAiHelperSettings);
  const pacedReveal = usePacedReveal();
  const codeWrap = useCodeWrap();
  const linkPreviewMode = useLinkPreviewMode();
  const visualDefault = useVisualDefault();
  const linkCardStyle = useLinkCardStyle();
  const terminalLinkTarget = useTerminalLinkTarget();
  const [transcriptLayout, setTranscriptLayout] =
    useState<TranscriptLayout>(loadTranscriptLayout);
  const [transcriptAnchor, setTranscriptAnchor] =
    useState(loadTranscriptAnchor);
  const [followUpBehavior, setFollowUpBehavior] =
    useState<FollowUpBehavior>(loadFollowUpBehavior);
  const [modelControls, setModelControls] =
    useState<ModelControls>(loadModelControls);
  const [diffViewer, setDiffViewer] = useState<DiffViewer>(loadDiffViewer);
  const [formatOnSave, setFormatOnSave] = useState(loadFormatOnSave);
  const [composerRunner, setComposerRunner] = useState(loadComposerRunner);
  const composerAutocorrect = useComposerAutocorrect();
  const continueMode = useContinueMode();
  const [gridArcadeEnabled, setGridArcadeEnabled] = useState(
    loadGridArcadeEnabled,
  );
  const [, setAiHelperOptionsVersion] = useState(0);

  useEffect(() => {
    const refresh = () => {
      setAiHelper(loadAiHelperSettings());
      setAiHelperOptionsVersion((version) => version + 1);
    };
    const unsubscribers = [
      subscribeAiHelperSettings(refresh),
      subscribeProviderAccounts(refresh),
      subscribeModels(refresh),
      subscribeHarnessAvailability(refresh),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, []);

  useEffect(() => {
    const onAnchor = (event: Event) => {
      setTranscriptAnchor((event as CustomEvent<boolean>).detail === true);
    };
    window.addEventListener(TRANSCRIPT_ANCHOR_CHANGE_EVENT, onAnchor);
    return () => {
      window.removeEventListener(TRANSCRIPT_ANCHOR_CHANGE_EVENT, onAnchor);
    };
  }, []);

  const onTranscriptLayout = (next: TranscriptLayout) => {
    saveTranscriptLayout(next);
    setTranscriptLayout(next);
  };

  const onTranscriptAnchor = (next: boolean) => {
    saveTranscriptAnchor(next);
    setTranscriptAnchor(next);
  };

  const onFollowUpBehavior = (next: FollowUpBehavior) => {
    saveFollowUpBehavior(next);
    setFollowUpBehavior(next);
  };

  const onModelControls = (next: ModelControls) => {
    saveModelControls(next);
    setModelControls(next);
  };

  const onDiffViewer = (next: DiffViewer) => {
    saveDiffViewer(next);
    setDiffViewer(next);
  };

  const onFormatOnSave = (next: boolean) => {
    saveFormatOnSave(next);
    setFormatOnSave(next);
  };

  const onComposerRunner = (next: boolean) => {
    saveComposerRunner(next);
    setComposerRunner(next);
  };

  const onGridArcadeEnabled = (next: boolean) => {
    saveGridArcadeEnabled(next);
    setGridArcadeEnabled(next);
  };

  const onAiHelperSettings = (next: AiHelperSettings) => {
    saveAiHelperSettings(next);
    setAiHelper(next);
  };

  const onAiHelperMode = (mode: "automatic" | "custom") => {
    if (mode === "automatic") {
      onAiHelperSettings({ mode: "automatic" });
      return;
    }
    const firstAvailable = (["claude", "codex", "opencode"] as const).find(
      (provider) => isHarnessAvailable(provider),
    );
    onAiHelperSettings({
      mode: "custom",
      primary: { provider: firstAvailable ?? "claude" },
      fallback: null,
    });
  };

  const onAiHelperTarget = (
    slot: "primary" | "fallback",
    target: AiHelperTarget,
  ) => {
    if (aiHelper.mode !== "custom") return;
    const next = parseAiHelperSettings({ ...aiHelper, [slot]: target });
    onAiHelperSettings(next);
  };

  const onAddAiHelperFallback = () => {
    if (aiHelper.mode !== "custom" || aiHelper.fallback) return;
    const provider =
      AI_HELPER_PROVIDERS.find(
        (candidate) => candidate !== aiHelper.primary.provider,
      ) ?? aiHelper.primary.provider;
    onAiHelperSettings({
      ...aiHelper,
      fallback: { provider },
    });
  };

  const onRemoveAiHelperFallback = () => {
    if (aiHelper.mode !== "custom") return;
    onAiHelperSettings({ ...aiHelper, fallback: null });
  };

  return (
    <>
      <Group
        title="Transcript"
        description="How a conversation reads as it grows."
      >
        <Row
          id="transcript-layout"
          label="Transcript layout"
          description="Full width keeps user prompts as a spanning card. Chat aligns them to the right with a max width, like a messaging app."
        >
          <Segmented
            label="Transcript layout"
            value={transcriptLayout}
            options={[
              { value: "full", label: "Full width" },
              { value: "chat", label: "Chat" },
            ]}
            onChange={onTranscriptLayout}
          />
        </Row>
        <Row
          id="anchor-prompts"
          label="Anchor prompts to top"
          description="When you send, the new prompt sits at the top of the transcript and the reply grows into the space below. Turn this off to keep the classic layout, with the latest message resting on the composer."
        >
          <Toggle
            label="Anchor prompts to top"
            on={transcriptAnchor}
            onChange={onTranscriptAnchor}
          />
        </Row>
        <Row
          id="paced-reveal"
          label="Smooth text reveal"
          description="Reveal incoming bursts gradually. Turn this off to show received text immediately. This changes presentation timing, not processing speed."
        >
          <Toggle
            label="Smooth text reveal"
            on={pacedReveal}
            onChange={savePacedReveal}
          />
        </Row>
        <Row
          id="code-wrap"
          label="Wrap code"
          description="Wrap long lines in code blocks so they stay inside the block. Turn this off to scroll long lines sideways instead."
        >
          <Toggle label="Wrap code" on={codeWrap} onChange={saveCodeWrap} />
        </Row>
        {/* Fork (L-575, L-576). */}
        <Row
          id="visual-answers"
          label="Visual answers"
          description="What new chats start with. Auto lets the agent add a small card, table or chart when it is quicker to read than text; On asks for them more often. You can change it in each chat."
        >
          <VisualModeSwitch mode={visualDefault} onChange={saveVisualDefault} />
        </Row>
        <Row
          id="visual-cost"
          label="Visuals cost"
          description="An estimate of what visuals added in chats where they are Auto or On, including the instructions each chat gets once. It doesn't subtract the text a visual replaced. On a subscription nothing is billed per reply; read it as usage."
        >
          <VisualCost />
        </Row>
        <Row
          id="link-previews"
          label="Link previews"
          description="Preview web links in replies with the page's image, title and description. On hover fetches a page only when you point at its link; Always also shows each link as a chip with the site's icon and the page title (or the site name) once the reply finishes. Previews stay in memory and are never saved to disk."
        >
          <Segmented
            label="Link previews"
            value={linkPreviewMode}
            options={[
              { value: "off", label: "Off" },
              { value: "hover", label: "On hover" },
              { value: "always", label: "Always" },
            ]}
            onChange={saveLinkPreviewMode}
          />
        </Row>
        {/* Fork (L-229): cards show only in Always mode, so their style does too. */}
        {linkPreviewMode === "always" ? (
          <Row
            label="Card style"
            description="How a link's page card looks in a reply. Compact is small, with the image at the side. Wide uses more of the reply's width to show more of the title and description. Large shows a big image above the text; Large side shows it beside the text."
          >
            <Segmented
              label="Card style"
              value={linkCardStyle}
              options={[
                { value: "compact", label: "Compact" },
                { value: "wide", label: "Wide" },
                { value: "large", label: "Large" },
                { value: "large-side", label: "Large side" },
              ]}
              onChange={saveLinkCardStyle}
            />
          </Row>
        ) : null}
        <Row
          id="terminal-links"
          label="Web links"
          description="Where web links you click open: in chats, notes, previews and terminals (such as a dev server's localhost address). MonoCode opens them in the Browser panel beside the chat, or in the Browser tab when another view (such as Settings or the Whiteboard) covers the chats. Right-click a link to pick the other one."
        >
          <Segmented
            label="Web links"
            value={terminalLinkTarget}
            options={[
              { value: "monocode", label: "MonoCode" },
              { value: "default", label: "Default browser" },
            ]}
            onChange={saveTerminalLinkTarget}
          />
        </Row>
      </Group>

      <Group
        title="Composer"
        description="What the composer does with what you type."
      >
        <Row
          id="follow-up"
          label="Follow-up behavior"
          description="Queue follow-ups until the active turn finishes, or steer the active turn immediately."
        >
          <Segmented
            label="Follow-up behavior"
            value={followUpBehavior}
            options={[
              { value: "queue", label: "Queue" },
              { value: "steer", label: "Steer" },
            ]}
            onChange={onFollowUpBehavior}
          />
        </Row>
        <Row
          id="model-controls"
          label="Model controls"
          description="Show model options beside the picker instead of inside the model menu."
        >
          <Segmented
            label="Model controls"
            value={modelControls}
            options={[
              { value: "menu", label: "Menu" },
              { value: "beside", label: "Beside" },
            ]}
            onChange={onModelControls}
          />
        </Row>
        <Row
          id="composer-autocorrect"
          label="Autocorrect"
          description="Spell check and autocorrect prompts in session and mono composers. Turn this off to keep the text exactly as typed."
        >
          <Toggle
            label="Autocorrect"
            on={composerAutocorrect}
            onChange={saveComposerAutocorrect}
          />
        </Row>
        <Row
          id="continue-mode"
          label="Continue button (experimental)"
          description="Adds Continue next to Handoff on replies. It opens a new chat beside this one with a context card that goes with your first message."
        >
          <Toggle
            label="Continue button"
            on={continueMode}
            onChange={saveContinueMode}
          />
        </Row>
      </Group>

      <Group
        title="AI helper"
        description="Which model writes chat titles, commit messages and pull request descriptions."
      >
        <Row
          id="ai-helper"
          label="AI helper"
          description="Automatic uses the chat's provider for titles and the first installed provider for commits and PRs."
        >
          <Segmented
            label="AI helper"
            value={aiHelper.mode}
            options={[
              { value: "automatic", label: "Automatic" },
              { value: "custom", label: "Choose a model" },
            ]}
            onChange={onAiHelperMode}
          />
        </Row>
        {aiHelper.mode === "custom" ? (
          <>
            <AiHelperTargetEditor
              id="ai-helper-primary"
              label="Main model"
              target={aiHelper.primary}
              onChange={(target) => onAiHelperTarget("primary", target)}
            />
            {aiHelper.fallback ? (
              <AiHelperTargetEditor
                id="ai-helper-fallback"
                label="Backup model"
                target={aiHelper.fallback}
                onChange={(target) => onAiHelperTarget("fallback", target)}
                action={
                  <button
                    type="button"
                    onClick={onRemoveAiHelperFallback}
                    className="text-[12px] text-content/55 hover:text-content"
                  >
                    Remove backup
                  </button>
                }
              />
            ) : (
              <Row label="Backup model">
                <button
                  type="button"
                  onClick={onAddAiHelperFallback}
                  className="text-[12px] text-content/55 hover:text-content"
                >
                  Add backup
                </button>
              </Row>
            )}
            <p className="px-4 py-3 text-[12px] leading-relaxed text-content/45">
              If the main model's reply is unusable, MonoCode asks it to fix the
              reply once, then tries the backup once. Sign-in or permission
              errors never switch to the backup. Helpers run without tools and
              can't change your files.
            </p>
          </>
        ) : null}
      </Group>

      <SessionMetadataAiGroup />

      <PromptImproveGroup />

      <PromptMemoryGroup />

      <Group
        title="Editor"
        description="What happens when you save a file in the workspace editor."
      >
        <Row
          id="format-on-save"
          label="Format on save"
          description="Run Prettier on supported files before writing. Off keeps the text you typed, including quote style."
        >
          <Toggle
            label="Format on save"
            on={formatOnSave}
            onChange={onFormatOnSave}
          />
        </Row>
      </Group>

      <Group
        title="Code review"
        description="Where a turn's changes open when you go to read them."
      >
        <Row
          id="diff-view"
          label="Diff view"
          description="Editor keeps working-tree changes in the file. Unified stacks every changed file in one review, with sticky headers and collapsed unchanged lines."
        >
          <Segmented
            label="Diff view"
            value={diffViewer}
            options={[
              { value: "editor", label: "Editor" },
              { value: "unified", label: "Unified" },
            ]}
            onChange={onDiffViewer}
          />
        </Row>
      </Group>

      <Group
        title="Extras"
        description="Idle animation, and nothing else. Turn both off for a still workspace."
      >
        <Row
          id="composer-mascot"
          label="Composer mascot"
          description="When a turn is running, the project mascot runs along the composer, bonks the scroll-to-latest button the first time, then jumps it, and sometimes grabs a coin."
        >
          <Toggle
            label="Composer mascot"
            on={composerRunner}
            onChange={onComposerRunner}
          />
        </Row>
        <Row
          id="empty-session-games"
          label="Empty session games"
          description="Pac-man and snake idle on the empty-session grid. Hover the band to take control of whichever is on screen. Turn this off to keep the pane still."
        >
          <Toggle
            label="Empty session games"
            on={gridArcadeEnabled}
            onChange={onGridArcadeEnabled}
          />
        </Row>
      </Group>
    </>
  );
}

/** Settings for the AI label and Summary in the Session overview (fork, L-190, L-192). */
function SessionMetadataAiGroup() {
  const settings = useSyncExternalStore(
    subscribeSessionMetadataAi,
    loadSessionMetadataAi,
  );
  const update = (patch: Partial<SessionMetadataAiSettings>) =>
    saveSessionMetadataAi({ ...settings, ...patch });
  const instructions = settings.instructions || DEFAULT_NOTES_INSTRUCTIONS;
  const isDefault = instructions.trim() === DEFAULT_NOTES_INSTRUCTIONS.trim();

  return (
    <Group
      title="Session overview"
      description="The AI buttons and Auto in a chat's Session overview. The Summary only grows: each run adds what is new and replaces the Left off line."
    >
      <Row
        id="session-metadata-ai-model"
        label="Model"
        description="Same as AI helper follows the AI helper settings above."
      >
        <Segmented
          label="Session overview model"
          value={settings.helper ? "custom" : "same"}
          options={[
            { value: "same", label: "Same as AI helper" },
            { value: "custom", label: "Choose a model" },
          ]}
          onChange={(value) =>
            update({
              helper:
                value === "custom"
                  ? (settings.helper ?? { provider: AI_HELPER_PROVIDERS[0] })
                  : null,
            })
          }
        />
      </Row>
      {settings.helper ? (
        <AiHelperTargetEditor
          id="session-metadata-ai-target"
          label="Notes model"
          target={settings.helper}
          onChange={(helper) => update({ helper })}
        />
      ) : null}
      <Row
        id="session-metadata-ai-effort"
        label="Effort"
        description="How hard the model thinks when it writes the label and Summary. Automatic lets the provider decide; providers without an effort setting ignore it."
      >
        <Segmented
          label="Session overview effort"
          value={settings.effort ?? "auto"}
          options={[
            { value: "auto", label: "Automatic" },
            ...SESSION_AI_EFFORTS.map((effort) => ({
              value: effort,
              label: SESSION_AI_EFFORT_LABEL[effort],
            })),
          ]}
          onChange={(value) => {
            const effort = SESSION_AI_EFFORTS.find(
              (candidate) => candidate === value,
            );
            const { effort: _previous, ...rest } = settings;
            saveSessionMetadataAi(effort ? { ...rest, effort } : rest);
          }}
        />
      </Row>
      <Row
        id="session-metadata-auto-notes"
        label="Auto summary for new chats"
        description="A minute after a turn ends, the AI adds what is new to the chat's Summary and writes a label if it has none. Each chat has its own Auto switch in its Session overview. Uses one AI helper call per quiet turn."
      >
        <Toggle
          label="Auto summary for new chats"
          on={settings.autoDefault}
          onChange={(autoDefault) => update({ autoDefault })}
        />
      </Row>
      <div
        id={settingDomId("session-metadata-instructions")}
        data-setting-id="session-metadata-instructions"
        className="flex flex-col gap-2 px-4 py-3.5"
      >
        <div className="flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-content">
              Notes instructions
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-content/45">
              How the notes should look. The fixed rules (only new points, one
              point per outcome, the Left off line) always apply.
            </p>
          </div>
          <button
            type="button"
            disabled={isDefault}
            onClick={() => update({ instructions: "" })}
            className="shrink-0 text-[12px] text-content/55 hover:text-content disabled:opacity-40 disabled:hover:text-content/55"
          >
            Reset to default
          </button>
        </div>
        <textarea
          aria-label="Notes instructions"
          value={instructions}
          onChange={(event) =>
            update({
              instructions:
                event.target.value.trim() === DEFAULT_NOTES_INSTRUCTIONS.trim()
                  ? ""
                  : event.target.value,
            })
          }
          rows={6}
          spellCheck={false}
          className="block w-full resize-y rounded-md border border-content/10 bg-content/4 px-2.5 py-2 font-mono text-[12px] leading-relaxed text-content outline-none focus:border-content/25"
        />
      </div>
    </Group>
  );
}

const MODE_INSTRUCTION_HELP: Record<LessonMode, string> = {
  reframe:
    "Teaches the expert words for what your draft describes, then rewrites it with them. With a Claude helper it checks each source on the web; other helpers give search links marked not verified.",
  sharpen:
    "Works out how a top professional would do the task, what proves it right, and rewrites the prompt to ask for that deeper version.",
};

/** Reframe or Sharpen instructions, adapted from pstack (fork, L-527). */
function ModeInstructions({ mode }: { mode: LessonMode }) {
  const settings = useSyncExternalStore(
    subscribePromptImproveSettings,
    loadPromptImproveSettings,
  );
  const fallback = DEFAULT_MODE_INSTRUCTIONS[mode];
  const value = settings.modeInstructions[mode] || fallback;
  const isDefault = value.trim() === fallback.trim();
  const label = `${PROMPT_MODE_META[mode].label} instructions`;
  const shortcut = promptModeShortcutLabel(mode);
  const save = (next: string): void =>
    savePromptImproveSettings({
      ...loadPromptImproveSettings(),
      modeInstructions: {
        ...loadPromptImproveSettings().modeInstructions,
        [mode]: next.trim() === fallback.trim() ? "" : next,
      },
    });
  return (
    <div
      id={settingDomId(`prompt-${mode}-instructions`)}
      data-setting-id={`prompt-${mode}-instructions`}
      className="flex flex-col gap-2 px-4 py-3.5"
    >
      <div className="flex items-end gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-content">{label}</div>
          <p className="mt-1 text-[12px] leading-relaxed text-content/45">
            {MODE_INSTRUCTION_HELP[mode]} From the ✨ arrow
            {shortcut ? ` or ${shortcut}` : ""}. Adapted from pstack (MIT).
          </p>
        </div>
        <button
          type="button"
          disabled={isDefault}
          onClick={() => save("")}
          className="shrink-0 text-[12px] text-content/55 hover:text-content disabled:opacity-40 disabled:hover:text-content/55"
        >
          Reset to default
        </button>
      </div>
      <textarea
        aria-label={label}
        value={value}
        onChange={(event) => save(event.target.value)}
        rows={6}
        spellCheck={false}
        className="block w-full resize-y rounded-md border border-content/10 bg-content/4 px-2.5 py-2 font-mono text-[12px] leading-relaxed text-content outline-none focus:border-content/25"
      />
    </div>
  );
}

/** ✨ Improve prompt in the composers (fork, L-252). */
function PromptImproveGroup() {
  const settings = useSyncExternalStore(
    subscribePromptImproveSettings,
    loadPromptImproveSettings,
  );
  const update = (patch: Partial<PromptImproveSettings>) =>
    savePromptImproveSettings({ ...settings, ...patch });
  const instructions = settings.instructions || DEFAULT_IMPROVE_INSTRUCTIONS;
  const isDefault = instructions.trim() === DEFAULT_IMPROVE_INSTRUCTIONS.trim();
  const shortcut = improveShortcutLabel();

  return (
    <Group
      title="Improve prompt"
      description="✨ beside Send rewrites your draft into a clearer prompt, in place. Hold Original to compare, or Restore original to put your words back. The helper sees the draft, the last few turns and the project name."
    >
      <Row
        id="prompt-improve-enabled"
        label="Improve prompt button"
        description={`Shows ✨ in chat composers and in Session Manager's draft composer. Remote chats don't show it.${
          shortcut ? ` Shortcut: ${shortcut}.` : ""
        }`}
      >
        <Toggle
          label="Improve prompt button"
          on={settings.enabled}
          onChange={(enabled) => update({ enabled })}
        />
      </Row>
      <Row
        id="prompt-improve-model"
        label="Model"
        description="Same as AI helper follows the AI helper settings above, including its backup."
      >
        <Segmented
          label="Improve prompt model"
          value={settings.helper ? "custom" : "same"}
          options={[
            { value: "same", label: "Same as AI helper" },
            { value: "custom", label: "Choose a model" },
          ]}
          onChange={(value) =>
            update({
              helper:
                value === "custom"
                  ? (settings.helper ?? { provider: AI_HELPER_PROVIDERS[0] })
                  : null,
            })
          }
        />
      </Row>
      {settings.helper ? (
        <AiHelperTargetEditor
          id="prompt-improve-target"
          label="Rewrite model"
          target={settings.helper}
          onChange={(helper) => update({ helper })}
        />
      ) : null}
      <Row
        id="prompt-improve-effort"
        label="Effort"
        description="Automatic lets the provider decide. Low is fastest; providers without an effort setting ignore it, and Extra high only applies where the model offers it."
      >
        <Segmented
          label="Improve prompt effort"
          value={settings.effort ?? "auto"}
          options={[
            { value: "auto", label: "Automatic" },
            ...SESSION_AI_EFFORTS.map((effort) => ({
              value: effort,
              label: SESSION_AI_EFFORT_LABEL[effort],
            })),
          ]}
          onChange={(value) => {
            const effort = SESSION_AI_EFFORTS.find((candidate) => candidate === value);
            const { effort: _previous, ...rest } = settings;
            savePromptImproveSettings(effort ? { ...rest, effort } : rest);
          }}
        />
      </Row>
      <div
        id={settingDomId("prompt-improve-instructions")}
        data-setting-id="prompt-improve-instructions"
        className="flex flex-col gap-2 px-4 py-3.5"
      >
        <div className="flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-content">
              Rewrite instructions
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-content/45">
              How the rewrite should read. The fixed rules (only rewrite, never
              do the work; keep file paths, @mentions, URLs and IDs exactly as
              typed) always apply.
            </p>
          </div>
          <button
            type="button"
            disabled={isDefault}
            onClick={() => update({ instructions: "" })}
            className="shrink-0 text-[12px] text-content/55 hover:text-content disabled:opacity-40 disabled:hover:text-content/55"
          >
            Reset to default
          </button>
        </div>
        <textarea
          aria-label="Rewrite instructions"
          value={instructions}
          onChange={(event) =>
            update({
              instructions:
                event.target.value.trim() ===
                DEFAULT_IMPROVE_INSTRUCTIONS.trim()
                  ? ""
                  : event.target.value,
            })
          }
          rows={6}
          spellCheck={false}
          className="block w-full resize-y rounded-md border border-content/10 bg-content/4 px-2.5 py-2 font-mono text-[12px] leading-relaxed text-content outline-none focus:border-content/25"
        />
      </div>
      <ModeInstructions mode="reframe" />
      <ModeInstructions mode="sharpen" />
      <Row
        id="prompt-autocomplete"
        label="Autocomplete"
        description="Grey suggestions while you type, from prompts you sent, saved prompts, the project glossary and file names. Tab accepts, Esc hides. Nothing leaves this computer; the last 200 prompts are kept for it and cleared with Clear memory."
      >
        <Toggle
          label="Autocomplete"
          on={settings.autocomplete}
          onChange={(autocomplete) => update({ autocomplete })}
        />
      </Row>
      <Row
        id="prompt-reply-suggestions"
        label="Suggested replies"
        description="When an agent reply finishes, the box offers what you might send next: the questions it asked, as option pills, and its yes/no or next steps at once, then 3–4 messages an AI helper writes from your last message and the reply. Click to add (pick several); nothing is sent until Enter. Each finished reply in an open chat costs one short helper call."
      >
        <Toggle
          label="Suggested replies"
          on={settings.replySuggestions}
          onChange={(replySuggestions) => update({ replySuggestions })}
        />
      </Row>
      {settings.replySuggestions ? (
        <Row
          id="prompt-reply-suggestions-model"
          label="Suggested replies model"
          description="A small, fast model is enough. Antigravity and OpenCode start warming up while the reply streams, so their suggestions arrive sooner."
        >
          <Segmented
            label="Suggested replies model"
            value={settings.replySuggestionsHelper ? "custom" : "same"}
            options={[
              { value: "same", label: "Same as Improve prompt" },
              { value: "custom", label: "Choose a model" },
            ]}
            onChange={(value) =>
              update({
                replySuggestionsHelper:
                  value === "custom"
                    ? (settings.replySuggestionsHelper ?? {
                        provider: AI_HELPER_PROVIDERS[0],
                      })
                    : null,
              })
            }
          />
        </Row>
      ) : null}
      {settings.replySuggestions && settings.replySuggestionsHelper ? (
        <AiHelperTargetEditor
          id="prompt-reply-suggestions-target"
          label="Suggestions model"
          target={settings.replySuggestionsHelper}
          onChange={(replySuggestionsHelper) => update({ replySuggestionsHelper })}
        />
      ) : null}
      {settings.replySuggestions ? (
        <Row
          id="prompt-reply-suggestions-effort"
          label="Suggestions effort"
          description="Low is the default and the fastest; suggestions are short. Automatic lets the provider decide, and Extra high only applies where the model offers it."
        >
          <Segmented
            label="Suggested replies effort"
            value={settings.replySuggestionsEffort}
            options={[
              { value: "auto", label: "Automatic" },
              ...SESSION_AI_EFFORTS.map((effort) => ({
                value: effort,
                label: SESSION_AI_EFFORT_LABEL[effort],
              })),
            ]}
            onChange={(value) => {
              const effort = SESSION_AI_EFFORTS.find(
                (candidate) => candidate === value,
              );
              update({ replySuggestionsEffort: effort ?? "auto" });
            }}
          />
        </Row>
      ) : null}
    </Group>
  );
}

/** What Improve prompt has learned; local only, editable, clearable (fork, L-252). */
function PromptMemoryGroup() {
  const settings = useSyncExternalStore(
    subscribePromptImproveSettings,
    loadPromptImproveSettings,
  );
  const memory = useSyncExternalStore(subscribePromptMemory, loadPromptMemory);
  const projects = Object.entries(memory.projects).sort(([, a], [, b]) =>
    a.name.localeCompare(b.name),
  );
  const isEmpty =
    !memory.profile.trim() &&
    projects.length === 0 &&
    memory.samples.length === 0 &&
    memory.accepted === 0 &&
    memory.edited === 0;

  const clearMemory = async () => {
    const confirmed = await ask(
      "Forget everything Improve prompt has learned: How I write, every project glossary and the repeated requests it was counting? Rules already added to AGENTS.md stay in those files.",
      {
        title: "Clear Improve prompt memory",
        kind: "warning",
        okLabel: "Clear memory",
        cancelLabel: "Cancel",
      },
    );
    if (confirmed) clearPromptMemory();
  };

  return (
    <Group
      title="How I write"
      description="What Improve prompt learns from the rewrites you keep and the edits you make before sending. It stays on this computer and is only sent inside an Improve prompt request."
      action={
        <button
          type="button"
          disabled={isEmpty}
          onClick={() => void clearMemory()}
          className="text-[12px] text-content/55 hover:text-content disabled:opacity-40 disabled:hover:text-content/55"
        >
          Clear memory
        </button>
      }
    >
      <Row
        id="prompt-improve-learn"
        label="Learn how I write"
        description="Off keeps using what is already here but adds nothing new."
      >
        <Toggle
          label="Learn how I write"
          on={settings.learn}
          onChange={(learn) =>
            savePromptImproveSettings({ ...settings, learn })
          }
        />
      </Row>
      <Row
        id="prompt-improve-rules"
        label="Suggest AGENTS.md rules"
        description="When you ask for the same thing in three prompts in a project, offer to add it to that project's AGENTS.md under Standing rules. Nothing is written until you click Add."
      >
        <Toggle
          label="Suggest AGENTS.md rules"
          on={settings.suggestRules}
          onChange={(suggestRules) =>
            savePromptImproveSettings({ ...settings, suggestRules })
          }
        />
      </Row>
      <div
        id={settingDomId("prompt-improve-memory")}
        data-setting-id="prompt-improve-memory"
        className="flex flex-col gap-2 px-4 py-3.5"
      >
        <div className="text-[13px] font-medium text-content">
          Writing profile
        </div>
        <p className="text-[12px] leading-relaxed text-content/45">
          One habit per line, such as “I say ‘the panel’ for the Session
          overview”. Edit or delete anything that is wrong.
        </p>
        <textarea
          aria-label="Writing profile"
          value={memory.profile}
          placeholder="Nothing learned yet. Use ✨ a few times, or write your own lines here."
          onChange={(event) =>
            savePromptMemory({ ...memory, profile: event.target.value })
          }
          rows={5}
          spellCheck={false}
          className="block w-full resize-y rounded-md border border-content/10 bg-content/4 px-2.5 py-2 font-mono text-[12px] leading-relaxed text-content outline-none placeholder:text-content/35 focus:border-content/25"
        />
        <p className="text-[12px] tabular-nums text-content/45">
          Rewrites sent as written: {memory.accepted} · Edited before sending:{" "}
          {memory.edited}
          {memory.samples.length > 0
            ? ` · Edits waiting to be learned: ${memory.samples.length}`
            : ""}
        </p>
        <div className="pt-2 text-[13px] font-medium text-content">
          Project glossaries
        </div>
        {projects.length === 0 ? (
          <p className="text-[12px] leading-relaxed text-content/45">
            No projects yet. A project appears here after its first rewrite.
          </p>
        ) : (
          <ul role="list" className="flex flex-col gap-3">
            {projects.map(([key, project]) => {
              const added = project.rules.filter(
                (rule) => rule.state === "added",
              ).length;
              return (
                <li key={key} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="min-w-0 flex-1 truncate text-[12px] font-medium text-content/80"
                      title={key}
                    >
                      {project.name || key}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-content/40">
                      {project.rules.length} repeated{" "}
                      {project.rules.length === 1 ? "request" : "requests"}
                      {added > 0 ? ` · ${added} in AGENTS.md` : ""}
                    </span>
                    <button
                      type="button"
                      title={`Forget ${project.name || key}`}
                      aria-label={`Forget ${project.name || key}`}
                      onClick={() =>
                        savePromptMemory(removeProjectMemory(memory, key))
                      }
                      className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 transition-[transform,background-color,color] duration-150 hover:bg-selection-hover hover:text-content active:scale-96"
                    >
                      <Trash2
                        aria-hidden
                        className="size-3.5"
                        strokeWidth={1.75}
                      />
                    </button>
                  </div>
                  <textarea
                    aria-label={`${project.name || key} glossary`}
                    value={project.glossary}
                    placeholder="term = what it means, one per line"
                    onChange={(event) =>
                      savePromptMemory(
                        setProjectGlossary(memory, key, event.target.value),
                      )
                    }
                    rows={3}
                    spellCheck={false}
                    className="block w-full resize-y rounded-md border border-content/10 bg-content/4 px-2.5 py-2 font-mono text-[12px] leading-relaxed text-content outline-none placeholder:text-content/35 focus:border-content/25"
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Group>
  );
}

function AiHelperTargetEditor({
  id,
  label,
  target,
  onChange,
  action,
}: {
  id: string;
  label: string;
  target: AiHelperTarget;
  onChange: (target: AiHelperTarget) => void;
  action?: ReactNode;
}) {
  // Every provider can be picked; ones whose tools can't be switched off get
  // a warning and are stopped if they try one (fork, L-193).
  const providerOptions = AI_HELPER_PROVIDERS.map((provider) => {
    const isolation = HELPER_ISOLATION[provider];
    const notInstalled =
      hasHarnessEvidence(provider) && !isHarnessAvailable(provider);
    return {
      value: provider,
      label: `${HARNESS_TITLE[provider]}${notInstalled ? " (not installed)" : ""}`,
      title: isolation.reason,
      description: isolation.reason,
    };
  });
  const models = modelsFor(target.provider);
  const modelOptions = [
    { value: "", label: "Automatic model" },
    ...models.map((model) => ({
      value: model.nativeId ?? model.id,
      label: model.name,
      ...modelOptionMarks(model),
    })),
  ];
  const accounts = supportsProviderAccounts(target.provider)
    ? providerAccounts(target.provider)
    : [];
  const warnings: string[] = [];
  if (hasHarnessEvidence(target.provider) && !isHarnessAvailable(target.provider)) {
    warnings.push("Not installed. MonoCode will skip it.");
  }
  if (
    target.accountId !== undefined &&
    supportsProviderAccounts(target.provider) &&
    !providerAccountExists(target.provider, target.accountId)
  ) {
    warnings.push("This account was removed. MonoCode will skip it.");
  }
  if (
    target.model &&
    !models.some((model) => (model.nativeId ?? model.id) === target.model)
  ) {
    warnings.push(
      "Not in the current model list. The provider will decide if it works.",
    );
  }
  const isolationReason = HELPER_ISOLATION[target.provider].reason;
  if (!HELPER_ISOLATION[target.provider].verified && isolationReason) {
    warnings.push(isolationReason);
  }

  const setProvider = (value: string) => {
    const provider = AI_HELPER_PROVIDERS.find(
      (candidate) => candidate === value,
    );
    if (!provider) return;
    onChange({ provider });
  };

  return (
    <Row
      id={id}
      label={label}
      description={warnings.length > 0 ? warnings.join(" ") : undefined}
    >
      <Select
        label={`${label} provider`}
        value={target.provider}
        options={providerOptions}
        onChange={setProvider}
      />
      {supportsProviderAccounts(target.provider) ? (
        <Select
          label={`${label} account`}
          value={target.accountId ?? "default"}
          options={accounts.map((account) => ({
            value: account.id,
            label: account.label,
          }))}
          onChange={(accountId) =>
            onChange({
              provider: target.provider,
              ...(accountId === "default" ? {} : { accountId }),
              ...(target.model === undefined ? {} : { model: target.model }),
            })
          }
        />
      ) : null}
      <Select
        label={`${label} model`}
        value={target.model ?? ""}
        options={modelOptions}
        onChange={(model) =>
          onChange({
            provider: target.provider,
            ...(target.accountId === undefined
              ? {}
              : { accountId: target.accountId }),
            ...(model ? { model } : {}),
          })
        }
      />
      {action}
    </Row>
  );
}

function InboxPage({
  cwd,
  recents,
  notificationProjectPath,
  notificationSettingsRequest,
}: {
  cwd: string;
  recents?: RecentProject[];
  notificationProjectPath?: string | null;
  notificationSettingsRequest?: number;
}) {
  const revealed = useContext(RevealedSetting);
  const sidebarInboxTab = useSidebarInboxTab();
  return (
    <>
      <Group title="Side panel">
        <Row
          id="sidebar-inbox-tab"
          label="Show Inbox in the side panel"
          description="Adds an Inbox tab next to Sessions, Explorer and Changes. It lists GitHub pull requests and issues for the repository you're working in."
        >
          <Toggle
            label="Show Inbox in the side panel"
            on={sidebarInboxTab}
            onChange={saveSidebarInboxTab}
          />
        </Row>
      </Group>
      <div
        id={settingDomId("project-notifications")}
        data-setting-id="project-notifications"
        className="pt-8"
      >
        <ProjectNotificationSettings
          cwd={cwd}
          recents={recents}
          notificationProjectPath={notificationProjectPath}
          notificationSettingsRequest={notificationSettingsRequest}
          highlighted={revealed === "project-notifications"}
        />
      </div>
      <Group
        id="github"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="github" className="size-4 shrink-0" />
            GitHub
          </span>
        }
        description="Pull requests, reviews, and issues, read through the GitHub CLI."
      >
        <GithubSettings />
      </Group>

      <Group
        id="gitlab"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="gitlab" className="size-4 shrink-0" />
            GitLab
          </span>
        }
        description="Merge requests from GitLab.com or a self-managed instance."
      >
        <GitlabSettings />
      </Group>

      <Group
        id="azuredevops"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark
              provider="azuredevops"
              className="size-4 shrink-0"
            />
            ADO
          </span>
        }
        description="Pull requests and Boards work items from your ADO organization."
      >
        <AzureDevOpsSettings />
      </Group>

      <Group
        id="jira"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="jira" className="size-4 shrink-0" />
            Jira
          </span>
        }
        description="Jira Cloud issues from the projects you pick."
      >
        <JiraSettings />
      </Group>

      <Group
        id="linear"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="linear" className="size-4 shrink-0" />
            Linear
          </span>
        }
        description="Issues assigned to you, from the teams you pick."
      >
        <LinearSettings />
      </Group>
    </>
  );
}

function GithubSettings() {
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  const checkStatus = useCallback(async () => {
    const generation = ++request.current;
    setChecking(true);
    setError(null);
    try {
      const next = await githubStatus();
      if (generation === request.current) setStatus(next);
    } catch (err: unknown) {
      if (generation === request.current) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (generation === request.current) setChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
    return () => {
      request.current += 1;
    };
  }, [checkStatus]);

  const description = status?.connected
    ? "GitHub CLI is installed and authenticated. MonoCode uses it for GitHub inbox items."
    : status?.installed
      ? "Run gh auth login in a terminal, complete the sign-in flow, then check again."
      : "Install GitHub CLI from cli.github.com, run gh auth login in a terminal, then check again.";
  const label = checking
    ? "Checking"
    : status?.connected
      ? "Connected"
      : status?.installed
        ? "Sign in required"
        : "Not installed";

  return (
    <>
      <Row label="Connection" description={description}>
        <span className="text-[12px] text-content/50">{label}</span>
        {!checking && !status?.installed ? (
          <SecondaryButton
            onClick={() => {
              void openUrl("https://cli.github.com/").catch(() => {});
            }}
          >
            Installation guide
          </SecondaryButton>
        ) : null}
        <SecondaryButton onClick={() => void checkStatus()} disabled={checking}>
          {checking ? "Checking" : "Check again"}
        </SecondaryButton>
      </Row>
      {error ? (
        <p className="border-b border-content/5 px-4 pb-3 text-[12px] text-red-400/90 last:border-b-0">
          {error}
        </p>
      ) : null}
    </>
  );
}

function GitlabSettings() {
  const [url, setUrl] = useState("https://gitlab.com");
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void gitlabConnected()
      .then((status) => {
        if (cancelled) return;
        setConnected(status.connected);
        setUrl(status.url);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSave = async () => {
    if (!token.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const status = await saveGitlabConfig(url, token);
      setUrl(status.url);
      setToken("");
      setConnected(status.connected);
      clearInboxCache();
    } catch (err: unknown) {
      setConnected(false);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onDisconnect = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const status = await disconnectGitlab(url);
      setConnected(false);
      setUrl(status.url);
      clearInboxCache();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Row
        label="Connection"
        description="Connect GitLab.com or a self-managed GitLab instance. Use a personal access token with API access; the token is stored locally and Disconnect deletes it."
      >
        {connected ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <span className="max-w-56 truncate text-[12px] text-content/50">
              {url}
            </span>
            <SecondaryButton
              onClick={() => void onDisconnect()}
              disabled={busy}
            >
              Disconnect
            </SecondaryButton>
          </div>
        ) : (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <label className="flex h-7 w-52 max-w-full shrink-0 items-center rounded-md border border-content/10 px-2 focus-within:border-content/20">
              <input
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://gitlab.com"
                aria-label="GitLab URL"
                autoComplete="url"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
              />
            </label>
            <label className="flex h-7 w-52 max-w-full shrink-0 items-center rounded-md border border-content/10 px-2 focus-within:border-content/20">
              <input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void onSave();
                }}
                placeholder="glpat-…"
                aria-label="GitLab access token"
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
              />
            </label>
            <SecondaryButton
              onClick={() => void onSave()}
              disabled={busy || !token.trim()}
            >
              {busy ? "Saving" : "Connect"}
            </SecondaryButton>
          </div>
        )}
      </Row>
      {error ? (
        <p className="border-b border-content/5 px-4 pb-3 text-[12px] text-red-400/90 last:border-b-0">
          {error}
        </p>
      ) : null}
    </>
  );
}

function AzureDevOpsSettings() {
  const [url, setUrl] = useState("https://dev.azure.com/myorg");
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void azureDevOpsConnected()
      .then((status) => {
        if (cancelled) return;
        setConnected(status.connected);
        if (status.url) setUrl(status.url);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSave = async () => {
    if (!token.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const status = await saveAzureDevOpsConfig(url, token);
      setUrl(status.url);
      setToken("");
      setConnected(status.connected);
      clearInboxCache();
    } catch (err: unknown) {
      setConnected(false);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onDisconnect = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const status = await disconnectAzureDevOps(url);
      setConnected(false);
      setUrl(status.url || url);
      clearInboxCache();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Row
        label="Connection"
        description="Connect your ADO organization with a personal access token (Boards + Repos read & write for comments). The token is stored locally and Disconnect deletes it."
      >
        {connected ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <span className="max-w-56 truncate text-[12px] text-content/50">
              {url}
            </span>
            <SecondaryButton
              onClick={() => void onDisconnect()}
              disabled={busy}
            >
              Disconnect
            </SecondaryButton>
          </div>
        ) : (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <label className="flex h-7 w-52 max-w-full shrink-0 items-center rounded-md border border-content/10 px-2 focus-within:border-content/20">
              <input
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://dev.azure.com/myorg"
                aria-label="Azure DevOps organization URL"
                autoComplete="url"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
              />
            </label>
            <label className="flex h-7 w-52 max-w-full shrink-0 items-center rounded-md border border-content/10 px-2 focus-within:border-content/20">
              <input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void onSave();
                }}
                placeholder="PAT…"
                aria-label="Azure DevOps personal access token"
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
              />
            </label>
            <SecondaryButton
              onClick={() => void onSave()}
              disabled={busy || !token.trim()}
            >
              {busy ? "Saving" : "Connect"}
            </SecondaryButton>
          </div>
        )}
      </Row>
      {error ? (
        <p className="border-b border-content/5 px-4 pb-3 text-[12px] text-red-400/90 last:border-b-0">
          {error}
        </p>
      ) : null}
    </>
  );
}

function LinearSettings() {
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [teams, setTeams] = useState<LinearTeam[]>([]);
  const [hiddenTeamIds, setHiddenTeamIds] = useState(loadHiddenLinearTeamIds);

  const loadTeams = useCallback(async () => {
    try {
      const next = await listLinearTeams();
      setTeams(next);
    } catch {
      setTeams([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void linearConnected()
      .then((status) => {
        if (cancelled) return;
        setConnected(status.connected);
        if (status.connected) void loadTeams();
      })
      .catch(() => {
        if (!cancelled) setConnected(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadTeams]);

  // The inbox filter menu writes the same list, so follow it while both are mounted.
  useEffect(() => {
    const onChange = () => setHiddenTeamIds(loadHiddenLinearTeamIds());
    window.addEventListener(LINEAR_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(LINEAR_CHANGE_EVENT, onChange);
  }, []);

  const onSave = async () => {
    if (!token.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await saveLinearToken(token);
      setToken("");
      setConnected(true);
      clearInboxCache();
      notifyLinearChange();
      await loadTeams();
    } catch (err: unknown) {
      setConnected(false);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onDisconnect = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await disconnectLinear();
      setConnected(false);
      setTeams([]);
      clearInboxCache();
      notifyLinearChange();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleTeam = (id: string) => {
    const next = new Set(hiddenTeamIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const ids = [...next];
    setHiddenTeamIds(ids);
    saveHiddenLinearTeamIds(ids);
    clearInboxCache();
  };

  return (
    <>
      <Row
        label="API key"
        description="Create a personal API key in Linear → Settings → Security & Access. Disconnect deletes it."
      >
        {connected ? (
          <SecondaryButton onClick={() => void onDisconnect()} disabled={busy}>
            Disconnect
          </SecondaryButton>
        ) : (
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <label className="flex h-7 w-52 max-w-full shrink-0 items-center rounded-md border border-content/10 px-2 focus-within:border-content/20">
              <input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void onSave();
                }}
                placeholder="lin_api_…"
                aria-label="Linear API key"
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
              />
            </label>
            <SecondaryButton
              onClick={() => void onSave()}
              disabled={busy || !token.trim()}
            >
              {busy ? "Saving" : "Connect"}
            </SecondaryButton>
          </div>
        )}
      </Row>
      {error ? (
        <p className="border-b border-content/5 px-4 pb-3 text-[12px] text-red-400/90 last:border-b-0">
          {error}
        </p>
      ) : null}
      {connected && teams.length > 0 ? (
        <div className="border-b border-content/5 px-4 py-3.5 last:border-b-0">
          <div className="text-[13px] font-medium text-content">Teams</div>
          <p className="mt-1 text-[12px] leading-relaxed text-content/45">
            Unchecked teams stay out of the inbox.
          </p>
          <div className="-mx-2 mt-2 flex flex-col gap-0.5">
            {teams.map((team) => {
              const checked = !hiddenTeamIds.includes(team.id);
              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => toggleTeam(team.id)}
                  className="flex h-7 items-center gap-2 rounded-md px-2 text-left text-[13px] text-content hover:bg-content/5"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {team.name}
                    {team.key ? (
                      <span className="ml-1.5 text-content/40">{team.key}</span>
                    ) : null}
                  </span>
                  {checked ? (
                    <Check className="size-3.5 shrink-0" strokeWidth={2.25} />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </>
  );
}

function UpdateRow({
  onOpenWhatsNew,
}: {
  onOpenWhatsNew: (version: string) => void;
}) {
  const [snapshot, setSnapshot] = useState<UpdaterSnapshot>({
    phase: "idle",
    currentVersion: "…",
  });

  useEffect(() => {
    let cancelled = false;
    void Promise.all([readAppVersion(), packageManagedInstall()]).then(
      ([currentVersion, packageManaged]) => {
        if (cancelled) return;
        setSnapshot((current) => ({
          ...current,
          currentVersion,
          packageManaged: packageManaged ?? undefined,
        }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const busy =
    snapshot.phase === "checking" || snapshot.phase === "downloading";
  const hasUpdate = snapshot.phase === "available";

  const onClick = async () => {
    if (busy) return;
    if (hasUpdate) {
      await installPendingUpdate(setSnapshot);
      return;
    }
    await runUpdateFlow(true, setSnapshot);
  };

  const status =
    snapshot.phase === "available"
      ? `Version ${snapshot.availableVersion} is available.`
      : snapshot.phase === "downloading"
        ? `Downloading${snapshot.progress != null ? ` ${snapshot.progress}%` : "…"}`
        : snapshot.phase === "checking"
          ? "Checking for updates…"
          : snapshot.phase === "current"
            ? "You're on the latest version."
            : snapshot.phase === "error"
              ? (snapshot.error ?? "Update check failed.")
              : snapshot.packageManaged
                ? packageManagerHint(snapshot.packageManaged)
                : "MonoCode updates itself from the release feed.";

  return (
    <Row
      id="update"
      label={
        <span className="flex items-baseline gap-2">
          Version
          <span className="font-mono text-[12px] text-content/45">
            {snapshot.currentVersion}
          </span>
        </span>
      }
      description={status}
    >
      <div className="flex items-center gap-2">
        <SecondaryButton
          onClick={() => onOpenWhatsNew(snapshot.currentVersion)}
          disabled={snapshot.currentVersion === "…"}
        >
          What's new
        </SecondaryButton>
        <SecondaryButton onClick={() => void onClick()} disabled={busy}>
          {busy ? (
            <Loader className="size-3.5 animate-spin" aria-hidden />
          ) : hasUpdate ? (
            <ArrowDownCircle className="size-3.5 text-accent" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" strokeWidth={1.75} aria-hidden />
          )}
          {hasUpdate ? "Download" : "Check for updates"}
        </SecondaryButton>
      </div>
    </Row>
  );
}

type AppearanceSettings = ReturnType<typeof useAppearanceSettings>;

function useAppearanceSettings(
  controlledCollapsedProjectRailMode?: CollapsedProjectRailMode,
  onControlledCollapsedProjectRailModeChange?: (
    mode: CollapsedProjectRailMode,
  ) => void,
) {
  const [themePreference, setThemePreference] =
    useState<ThemePreference>(loadThemePreference);
  const [accentColor, setAccentColor] = useState(loadAccentColor);
  const [workspaceTheme, setWorkspaceTheme] =
    useState<WorkspaceThemeId>(loadWorkspaceTheme);
  const [opacity, setOpacity] = useState(loadSidebarOpacity);
  const [blur, setBlur] = useState(loadSidebarBlur);
  const [themeHue, setThemeHue] = useState(loadThemeHue);
  const [themeSaturation, setThemeSaturation] = useState(loadThemeSaturation);
  const [themeDarkLightness, setThemeDarkLightness] = useState(
    loadThemeDarkLightness,
  );
  const [themeLightLightness, setThemeLightLightness] = useState(
    loadThemeLightLightness,
  );
  const [bodyGlass, setBodyGlass] = useState(loadBodyGlass);
  const [popoverSurfaceOpacity, setPopoverSurfaceOpacity] = useState(
    loadPopoverSurfaceOpacity,
  );
  const [popoverBlur, setPopoverBlur] = useState(loadPopoverBlur);
  const [popoverHighlight, setPopoverHighlight] =
    useState(loadPopoverHighlight);
  const [wallpaperPath, setWallpaperPath] = useState(loadWallpaperPath);
  const [wallpaperEffect, setWallpaperEffect] =
    useState<NewThreadBackgroundEffect>(loadWallpaperEffect);
  const [wallpaperEffectBusy, setWallpaperEffectBusy] = useState(false);
  const [wallpaperEffectError, setWallpaperEffectError] = useState<
    string | null
  >(null);
  const wallpaperEffectRef = useRef(wallpaperEffect);
  const wallpaperChoiceSequence = useRef(0);
  const wallpaperCommittedChoice = useRef(0);
  const wallpaperPickerSequence = useRef(0);
  const wallpaperPickerEpoch = useRef(0);
  const wallpaperErrorRevision = useRef(0);
  const wallpaperBusyCount = useRef(0);
  const [wallpaperOpacity, setWallpaperOpacity] =
    useState(loadWallpaperOpacity);
  const [windowGlassStrength, setWindowGlassStrength] = useState(
    loadWindowGlassStrength,
  );
  const [windowGlassAreas, setWindowGlassAreas] =
    useState<WindowGlassAreas>(loadWindowGlassAreas);
  const [uiFont, setUiFont] = useState<UiFontId>(loadUiFont);
  const [uiFontSize, setUiFontSize] = useState(loadUiFontSize);
  const [terminalFont, setTerminalFont] =
    useState<TerminalFontId>(loadTerminalFont);
  const [terminalFontSize, setTerminalFontSize] =
    useState(loadTerminalFontSize);
  const [insetGlass, setInsetGlass] = useState(loadInsetGlass);
  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const [showExcludedFiles, setShowExcludedFiles] = useState(
    loadShowExcludedFiles,
  );
  const [chatBackgroundPath, setChatBackgroundPath] = useState(
    loadChatBackgroundPath,
  );
  const [chatBackgroundEmptyOpacity, setChatBackgroundEmptyOpacity] = useState(
    loadChatBackgroundEmptyOpacity,
  );
  const [chatBackgroundSessionOpacity, setChatBackgroundSessionOpacity] =
    useState(loadChatBackgroundSessionOpacity);
  const [chatBackgroundScope, setChatBackgroundScope] =
    useState<ChatBackgroundScope>(loadChatBackgroundScope);
  const [diffPalette, setDiffPalette] = useState<DiffPalette>(loadDiffPalette);
  const [newThreadBackgroundEffect, setBackgroundEffect] =
    useState<NewThreadBackgroundEffect>(loadNewThreadBackgroundEffect);
  const [chatBackgroundBusy, setChatBackgroundBusy] = useState(false);
  const [chatBackgroundError, setChatBackgroundError] = useState<string | null>(
    null,
  );
  const [uiScale, setUiScale] = useState(loadUiScale);
  const [storedCollapsedProjectRailMode, setStoredCollapsedProjectRailMode] =
    useState<CollapsedProjectRailMode>(loadCollapsedProjectRailMode);
  const collapsedProjectRailMode =
    controlledCollapsedProjectRailMode ?? storedCollapsedProjectRailMode;

  useEffect(() => subscribeWallpaperEffectError(setWallpaperEffectError), []);

  useEffect(() => subscribeUiScale(() => setUiScale(loadUiScale())), []);

  const onThemePreference = useCallback((next: ThemePreference) => {
    applyThemePreference(next);
    saveThemePreference(next);
    setThemePreference(next);
  }, []);

  const onUiFont = useCallback((value: UiFontId) => {
    const next = applyUiFont(value);
    saveUiFont(next);
    setUiFont(next);
  }, []);

  const onUiFontSize = useCallback((value: number) => {
    const next = applyUiFontSize(value);
    saveUiFontSize(next);
    setUiFontSize(next);
  }, []);

  const onTerminalFont = useCallback((value: TerminalFontId) => {
    const next = applyTerminalFont(value);
    saveTerminalFont(next);
    setTerminalFont(next);
  }, []);

  const onTerminalFontSize = useCallback((value: number) => {
    const next = applyTerminalFontSize(value);
    saveTerminalFontSize(next);
    setTerminalFontSize(next);
  }, []);

  const onAccentColor = useCallback((value: string | null) => {
    const next = applyAccentColor(value);
    saveAccentColor(next);
    setAccentColor(next);
  }, []);

  const onWorkspaceTheme = useCallback((value: WorkspaceThemeId) => {
    const next = applyWorkspaceTheme(value);
    saveWorkspaceTheme(next);
    setWorkspaceTheme(next);
  }, []);

  const onOpacity = useCallback((percent: number) => {
    const next = applySidebarOpacity(percent / 100);
    saveSidebarOpacity(next);
    setOpacity(next);
  }, []);

  const onBlur = useCallback((radius: number) => {
    const next = applySidebarBlur(radius);
    saveSidebarBlur(next);
    setBlur(next);
  }, []);

  const onTint = useCallback((hue: number, saturation: number) => {
    const next = applyThemeTint(hue, saturation);
    saveThemeHue(next.hue);
    saveThemeSaturation(next.saturation);
    setThemeHue(next.hue);
    setThemeSaturation(next.saturation);
  }, []);

  const onDarkLightness = useCallback((value: number) => {
    const next = applyThemeDarkLightness(value);
    saveThemeDarkLightness(next);
    setThemeDarkLightness(next);
  }, []);

  const onLightLightness = useCallback((value: number) => {
    const next = applyThemeLightLightness(value);
    saveThemeLightLightness(next);
    setThemeLightLightness(next);
  }, []);

  const onBodyGlass = useCallback((next: boolean) => {
    applyBodyGlass(next);
    saveBodyGlass(next);
    setBodyGlass(next);
    if (IS_LINUX) syncNativeGlass(isLightScheme() ? "light" : "dark");
  }, []);

  const onPopoverSurfaceOpacity = useCallback((value: number) => {
    const next = applyPopoverSurfaceOpacity(value);
    savePopoverSurfaceOpacity(next);
    setPopoverSurfaceOpacity(next);
  }, []);

  const onPopoverBlur = useCallback((value: number) => {
    const next = applyPopoverBlur(value);
    savePopoverBlur(next);
    setPopoverBlur(next);
  }, []);

  const onPopoverHighlight = useCallback((value: number) => {
    const next = applyPopoverHighlight(value);
    savePopoverHighlight(next);
    setPopoverHighlight(next);
  }, []);

  const onWallpaperOpacity = useCallback((value: number) => {
    const next = applyWallpaperOpacity(value);
    saveWallpaperOpacity(next);
    setWallpaperOpacity(next);
  }, []);

  const beginWallpaperAction = useCallback(() => {
    wallpaperBusyCount.current += 1;
    setWallpaperEffectBusy(true);
  }, []);

  const finishWallpaperAction = useCallback(() => {
    wallpaperBusyCount.current = Math.max(0, wallpaperBusyCount.current - 1);
    setWallpaperEffectBusy(wallpaperBusyCount.current > 0);
  }, []);

  const onWallpaperEffect = useCallback(
    async (effect: NewThreadBackgroundEffect) => {
      const revision = ++wallpaperErrorRevision.current;
      wallpaperEffectRef.current = effect;
      saveWallpaperEffect(effect);
      setWallpaperEffect(effect);
      beginWallpaperAction();
      setWallpaperEffectError(null);
      try {
        const result = await applyWallpaperEffect(effect);
        if (revision !== wallpaperErrorRevision.current || result.stale) return;
        setWallpaperEffectError(
          result.effectError ? "Wallpaper effect could not be applied." : null,
        );
      } finally {
        finishWallpaperAction();
      }
    },
    [beginWallpaperAction, finishWallpaperAction],
  );

  const onWindowGlassStrength = useCallback((value: number) => {
    const next = applyWindowGlassStrength(value);
    saveWindowGlassStrength(next);
    setWindowGlassStrength(next);
  }, []);

  // Fork (L-483): one area's own strength, or null to follow the main slider.
  const onWindowGlassAreas = useCallback((areas: WindowGlassAreas) => {
    saveWindowGlassAreas(areas);
    setWindowGlassAreas(areas);
    applyWindowGlassAreaTints(loadWindowGlassStrength(), areas);
  }, []);
  const onWindowGlassArea = useCallback(
    (area: WindowGlassArea, value: number | null) => {
      onWindowGlassAreas({ ...loadWindowGlassAreas(), [area]: value });
    },
    [onWindowGlassAreas],
  );
  const onWindowGlassPreset = useCallback(
    (preset: WindowGlassPreset) => onWindowGlassAreas(WINDOW_GLASS_PRESETS[preset]),
    [onWindowGlassAreas],
  );

  const onChooseWallpaper = useCallback(async () => {
    const pickerRequest = ++wallpaperPickerSequence.current;
    const pickerEpoch = wallpaperPickerEpoch.current;
    let wallpaperActionStarted = false;
    try {
      const selected = await pickImage("Choose Windows wallpaper");
      if (pickerEpoch !== wallpaperPickerEpoch.current || !selected) return;

      beginWallpaperAction();
      wallpaperActionStarted = true;
      const choiceRevision = ++wallpaperChoiceSequence.current;
      const errorRevision = ++wallpaperErrorRevision.current;
      setWallpaperEffectError(null);
      const result = await applyManagedWallpaperChoice(selected, {
        canCommit: () =>
          pickerEpoch === wallpaperPickerEpoch.current &&
          choiceRevision > wallpaperCommittedChoice.current,
        getEffect: () => wallpaperEffectRef.current,
        commit: (managedPath) => {
          if (
            pickerEpoch !== wallpaperPickerEpoch.current ||
            choiceRevision <= wallpaperCommittedChoice.current
          ) {
            return false;
          }
          saveWallpaperPath(managedPath);
          wallpaperCommittedChoice.current = choiceRevision;
          setWallpaperPath(managedPath);
          if (errorRevision === wallpaperErrorRevision.current) {
            setWallpaperEffectError(null);
          }
          return true;
        },
        publishError: false,
      });
      if (!result.success && !result.stale) {
        if (errorRevision === wallpaperErrorRevision.current) {
          setWallpaperEffectError(
            result.failure === "persistence"
              ? "Wallpaper could not be saved."
              : result.failure === "render"
                ? "Wallpaper could not be applied."
                : "Wallpaper could not be loaded.",
          );
        }
      }
    } catch (error) {
      console.debug("[monocode] wallpaper persist", error);
      if (
        pickerRequest === wallpaperPickerSequence.current &&
        pickerEpoch === wallpaperPickerEpoch.current
      ) {
        wallpaperErrorRevision.current += 1;
        setWallpaperEffectError("Wallpaper could not be selected.");
      }
    } finally {
      if (wallpaperActionStarted) finishWallpaperAction();
    }
  }, [beginWallpaperAction, finishWallpaperAction]);

  const onRemoveWallpaper = useCallback(() => {
    const removeRevision = ++wallpaperChoiceSequence.current;
    wallpaperCommittedChoice.current = removeRevision;
    wallpaperPickerEpoch.current += 1;
    wallpaperErrorRevision.current += 1;
    saveWallpaperPath("");
    setWallpaperPath("");
    setWallpaperEffectError(null);
    void applyWallpaperPath("");
    void clearManagedWallpaper().catch((error) => {
      console.debug("[monocode] wallpaper cleanup", error);
    });
  }, []);

  const onInsetLayout = useCallback((next: boolean) => {
    saveNewLayoutPromptDismissed(true);
    saveInsetLayout(next);
  }, []);

  const onInsetGlass = useCallback((next: boolean) => {
    saveInsetGlass(next);
    setInsetGlass(next);
    syncNativeGlass(isLightScheme() ? "light" : "dark");
  }, []);

  const onShowExcludedFiles = useCallback((next: boolean) => {
    saveShowExcludedFiles(next);
    setShowExcludedFiles(next);
  }, []);

  const onChooseChatBackground = useCallback(async () => {
    setChatBackgroundBusy(true);
    setChatBackgroundError(null);
    try {
      const path = await pickAndSaveChatBackground();
      if (!path) return;
      saveChatBackgroundPath(path);
      applyChatBackground(path);
      setChatBackgroundPath(path);
    } catch (error) {
      setChatBackgroundError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setChatBackgroundBusy(false);
    }
  }, []);

  const onClearChatBackground = useCallback(async () => {
    setChatBackgroundBusy(true);
    setChatBackgroundError(null);
    try {
      await removeChatBackground();
      saveChatBackgroundPath(null);
      applyChatBackground(null);
      setChatBackgroundPath(null);
    } catch (error) {
      setChatBackgroundError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setChatBackgroundBusy(false);
    }
  }, []);

  const onChatBackgroundEmptyOpacity = useCallback((percent: number) => {
    const next = applyChatBackgroundEmptyOpacity(percent / 100);
    saveChatBackgroundEmptyOpacity(next);
    setChatBackgroundEmptyOpacity(next);
  }, []);

  const onChatBackgroundSessionOpacity = useCallback((percent: number) => {
    const next = applyChatBackgroundSessionOpacity(percent / 100);
    saveChatBackgroundSessionOpacity(next);
    setChatBackgroundSessionOpacity(next);
  }, []);

  const onChatBackgroundScope = useCallback((next: ChatBackgroundScope) => {
    applyChatBackgroundScope(next);
    saveChatBackgroundScope(next);
    setChatBackgroundScope(next);
  }, []);

  const onDiffPalette = useCallback((next: DiffPalette) => {
    applyDiffPalette(next);
    saveDiffPalette(next);
    setDiffPalette(next);
  }, []);

  const onNewThreadBackgroundEffect = useCallback(
    (next: NewThreadBackgroundEffect) => {
      setNewThreadBackgroundEffect(next);
      setBackgroundEffect(next);
    },
    [],
  );

  const onUiScale = useCallback((percent: number) => {
    const next = saveUiScale(percent / 100);
    setUiScale(next);
    void applyUiScale(next);
  }, []);

  const onCollapsedProjectRailMode = useCallback(
    (next: CollapsedProjectRailMode) => {
      saveCollapsedProjectRailMode(next);
      setStoredCollapsedProjectRailMode(next);
      onControlledCollapsedProjectRailModeChange?.(next);
    },
    [onControlledCollapsedProjectRailModeChange],
  );

  const restoreDefaults = useCallback(() => {
    onThemePreference(THEME_PREFERENCE_DEFAULT);
    onUiFont(UI_FONT_DEFAULT);
    onUiFontSize(UI_FONT_SIZE_DEFAULT);
    onTerminalFont(TERMINAL_FONT_DEFAULT);
    onTerminalFontSize(TERMINAL_FONT_SIZE_DEFAULT);
    onAccentColor(ACCENT_COLOR_DEFAULT);
    onWorkspaceTheme(WORKSPACE_THEME_DEFAULT);
    onOpacity(Math.round(SIDEBAR_OPACITY_DEFAULT * 100));
    onBlur(SIDEBAR_BLUR_DEFAULT);
    onTint(THEME_HUE_DEFAULT, THEME_SATURATION_DEFAULT);
    onDarkLightness(THEME_DARK_LIGHTNESS_DEFAULT);
    onLightLightness(THEME_LIGHT_LIGHTNESS_DEFAULT);
    onBodyGlass(BODY_GLASS_DEFAULT);
    onPopoverSurfaceOpacity(POPOVER_SURFACE_OPACITY_DEFAULT);
    onPopoverBlur(POPOVER_BLUR_DEFAULT);
    onPopoverHighlight(POPOVER_HIGHLIGHT_DEFAULT);
    onWallpaperOpacity(WALLPAPER_OPACITY_DEFAULT);
    void onWallpaperEffect("none");
    onWindowGlassStrength(WINDOW_GLASS_STRENGTH_DEFAULT);
    onWindowGlassAreas(WINDOW_GLASS_AREAS_FOLLOW);
    saveGlassPoints(GLASS_POINTS_FOLLOW);
    saveGlassMode("area");
    onRemoveWallpaper();
    onInsetLayout(INSET_LAYOUT_DEFAULT);
    onInsetGlass(INSET_GLASS_DEFAULT);
    onShowExcludedFiles(SHOW_EXCLUDED_FILES_DEFAULT);
    onChatBackgroundEmptyOpacity(
      Math.round(CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT * 100),
    );
    onChatBackgroundSessionOpacity(
      Math.round(CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT * 100),
    );
    onChatBackgroundScope(CHAT_BACKGROUND_SCOPE_DEFAULT);
    onDiffPalette(DIFF_PALETTE_DEFAULT);
    onNewThreadBackgroundEffect(NEW_THREAD_BACKGROUND_EFFECT_DEFAULT);
    if (chatBackgroundPath) void onClearChatBackground();
    onUiScale(Math.round(UI_SCALE_DEFAULT * 100));
    onCollapsedProjectRailMode(COLLAPSED_PROJECT_RAIL_MODE_DEFAULT);
  }, [
    chatBackgroundPath,
    onBlur,
    onBodyGlass,
    onInsetLayout,
    onInsetGlass,
    onChatBackgroundEmptyOpacity,
    onChatBackgroundSessionOpacity,
    onChatBackgroundScope,
    onDiffPalette,
    onNewThreadBackgroundEffect,
    onClearChatBackground,
    onAccentColor,
    onWorkspaceTheme,
    onShowExcludedFiles,
    onThemePreference,
    onOpacity,
    onPopoverBlur,
    onPopoverHighlight,
    onPopoverSurfaceOpacity,
    onRemoveWallpaper,
    onWallpaperOpacity,
    onWallpaperEffect,
    onWindowGlassStrength,
    onTerminalFont,
    onTerminalFontSize,
    onThemePreference,
    onTint,
    onUiFont,
    onUiFontSize,
    onDarkLightness,
    onLightLightness,
    onUiScale,
    onCollapsedProjectRailMode,
  ]);

  return {
    themePreference,
    uiFont,
    uiFontSize,
    terminalFont,
    terminalFontSize,
    accentColor,
    workspaceTheme,
    opacity,
    blur,
    themeHue,
    themeSaturation,
    themeDarkLightness,
    themeLightLightness,
    bodyGlass,
    popoverSurfaceOpacity,
    popoverBlur,
    popoverHighlight,
    wallpaperPath,
    wallpaperOpacity,
    wallpaperEffect,
    wallpaperEffectBusy,
    wallpaperEffectError,
    windowGlassStrength,
    windowGlassAreas,
    insetGlass,
    insetLayout,
    showExcludedFiles,
    chatBackgroundPath,
    chatBackgroundEmptyOpacity,
    chatBackgroundSessionOpacity,
    chatBackgroundScope,
    diffPalette,
    newThreadBackgroundEffect,
    chatBackgroundBusy,
    chatBackgroundError,
    uiScale,
    collapsedProjectRailMode,
    onThemePreference,
    onUiFont,
    onUiFontSize,
    onTerminalFont,
    onTerminalFontSize,
    onAccentColor,
    onWorkspaceTheme,
    onOpacity,
    onBlur,
    onTint,
    onDarkLightness,
    onLightLightness,
    onBodyGlass,
    onPopoverSurfaceOpacity,
    onPopoverBlur,
    onPopoverHighlight,
    onWallpaperOpacity,
    onWallpaperEffect,
    onWindowGlassStrength,
    onWindowGlassArea,
    onWindowGlassPreset,
    onChooseWallpaper,
    onRemoveWallpaper,
    onInsetLayout,
    onInsetGlass,
    onShowExcludedFiles,
    onChooseChatBackground,
    onClearChatBackground,
    onChatBackgroundEmptyOpacity,
    onChatBackgroundSessionOpacity,
    onChatBackgroundScope,
    onDiffPalette,
    onNewThreadBackgroundEffect,
    onUiScale,
    onCollapsedProjectRailMode,
    restoreDefaults,
  };
}

/** Labels and hints for the Focused pane style menu (L-184). */
const ACTIVE_PANE_STYLE_OPTIONS: Record<
  (typeof ACTIVE_PANE_STYLES)[number],
  { label: string; description: string }
> = {
  static: { label: "Static border", description: "An accent outline with a soft glow." },
  status: {
    label: "Status ring",
    description:
      "Shows each chat's state: accent while working (with a moving light on the focused pane), amber when it needs you, red when it failed or was stopped, green when done.",
  },
};

const INACTIVE_PANE_DIM_LABELS: Record<(typeof INACTIVE_PANE_DIMS)[number], string> = {
  off: "Off",
  subtle: "Subtle",
  strong: "Strong",
};

function isActivePaneStyle(value: string): value is (typeof ACTIVE_PANE_STYLES)[number] {
  return (ACTIVE_PANE_STYLES as readonly string[]).includes(value);
}

function AppearancePage({ appearance }: { appearance: AppearanceSettings }) {
  const percent = Math.round(appearance.opacity * 100);
  const activePaneStyle = useActivePaneStyle();
  const inactivePaneDim = useInactivePaneDim();
  const glassDisabled = useColorScheme() === "light";
  // Fork (L-463): Single shows the chosen picture or video; Slideshow cycles a folder.
  const slideshowOn = useLookExperiment("wallpaperSlideshow");
  const wallpaperIsVideo = !slideshowOn && isWallpaperVideo(appearance.wallpaperPath);
  const hasWallpaper = slideshowOn || Boolean(appearance.wallpaperPath);
  // The inset workspace takes its colours from the workspace theme and has a
  // fixed tint and blur, so the tint and translucency groups only belong to
  // the classic layout. Its one glass switch lives with the theme instead.
  const inset = appearance.insetLayout;

  return (
    <>
      <Heading title="Typography" first />
      <Row
        label="Interface font"
        description="Font used across navigation, settings, conversations, and other app UI. If a font is not installed, its system fallback is used."
      >
        <SelectMenu
          label="Interface font"
          value={appearance.uiFont}
          options={UI_FONT_OPTIONS}
          onChange={(value) => appearance.onUiFont(value as UiFontId)}
          className="w-40"
          menuWidth={220}
        />
      </Row>
      <Row
        label="Interface font size"
        description="Scale app text without changing the sidebar or panel dimensions."
      >
        <Slider
          label="Interface font size"
          value={appearance.uiFontSize}
          display={`${appearance.uiFontSize}%`}
          min={UI_FONT_SIZE_MIN}
          max={UI_FONT_SIZE_MAX}
          onChange={appearance.onUiFontSize}
        />
      </Row>
      <Row
        label="Terminal font"
        description="Font used by interactive terminal output and shell commands. Code/editor text keeps its existing monospace stack."
      >
        <SelectMenu
          label="Terminal font"
          value={appearance.terminalFont}
          options={TERMINAL_FONT_OPTIONS}
          onChange={(value) =>
            appearance.onTerminalFont(value as TerminalFontId)
          }
          className="w-40"
          menuWidth={220}
        />
      </Row>
      <Row
        label="Terminal font size"
        description="Font size used by existing and newly opened interactive terminals."
      >
        <Slider
          label="Terminal font size"
          value={appearance.terminalFontSize}
          display={`${appearance.terminalFontSize}px`}
          min={TERMINAL_FONT_SIZE_MIN}
          max={TERMINAL_FONT_SIZE_MAX}
          onChange={appearance.onTerminalFontSize}
        />
      </Row>

      <Group
        title="Theme"
        description={
          inset
            ? "Each workspace theme has its own dark and light palette."
            : "Dark and light share the same tint, so the color settings below apply to both."
        }
      >
        <Row
          id="theme"
          label="Theme"
          description="System follows the OS appearance."
        >
          <Segmented
            label="Theme"
            value={appearance.themePreference}
            options={[
              { value: "system", label: "System" },
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
            ]}
            onChange={appearance.onThemePreference}
          />
        </Row>
        {inset ? (
          <Row
            id="workspace-theme"
            label="Workspace theme"
            description="Colors for the inset workspace's shell, card, text and accent. Each theme has a dark and a light palette."
          >
            <div className="w-48">
              <Select
                label="Workspace theme"
                value={appearance.workspaceTheme}
                options={WORKSPACE_THEMES.map((theme) => ({
                  value: theme.id,
                  label: theme.label,
                  icon: (
                    <WorkspaceThemeSwatch
                      palette={glassDisabled ? theme.light : theme.dark}
                    />
                  ),
                }))}
                onChange={(value) => {
                  if (isWorkspaceThemeId(value))
                    appearance.onWorkspaceTheme(value);
                }}
              />
            </div>
          </Row>
        ) : null}
        {inset ? (
          <Row
            id="inset-glass"
            label="Transparent window"
            description={
              IS_LINUX
                ? "The window stays opaque on Linux."
                : glassDisabled
                  ? "Light mode keeps the window opaque. Your dark-mode choice is remembered."
                  : "Show the desktop through the window. Turn off to keep the window opaque."
            }
          >
            <Toggle
              label="Transparent window"
              on={appearance.insetGlass}
              onChange={appearance.onInsetGlass}
              disabled={glassDisabled || IS_LINUX}
            />
          </Row>
        ) : null}
        <Row
          id="accent-color"
          label="Accent color"
          description="Used across the app: the send button, your message bubbles, switches, selected items, Accent hover, badges and links."
        >
          <AccentColorPicker
            value={appearance.accentColor}
            onChange={appearance.onAccentColor}
          />
        </Row>
        <Row
          id="active-pane-style"
          label="Focused pane style"
          description="How the focused chat or file is outlined when panes are split and in Focus mode. It glides to the pane you focus."
        >
          <div className="w-48">
            <Select
              label="Focused pane style"
              value={activePaneStyle}
              options={ACTIVE_PANE_STYLES.map((value) => ({
                value,
                ...ACTIVE_PANE_STYLE_OPTIONS[value],
              }))}
              onChange={(value) => {
                if (isActivePaneStyle(value)) saveActivePaneStyle(value);
              }}
            />
          </div>
        </Row>
        <Row
          id="inactive-pane-dim"
          label="Dim other panes"
          description="Fade the panes you are not working in, so the focused one stands out. Hovering a pane brings it back."
        >
          <Segmented
            label="Dim other panes"
            value={inactivePaneDim}
            options={INACTIVE_PANE_DIMS.map((value) => ({
              value,
              label: INACTIVE_PANE_DIM_LABELS[value],
            }))}
            onChange={saveInactivePaneDim}
          />
        </Row>
        <Row
          id="diff-colors"
          label="Diff colors"
          description="Colors for added and removed lines. Colorblind and High contrast use blue and orange instead of green and red; High contrast adds stronger tints and text."
        >
          <Segmented
            label="Diff colors"
            value={appearance.diffPalette}
            options={[
              { value: "default", label: "Default" },
              { value: "colorblind", label: "Colorblind" },
              { value: "high-contrast", label: "High contrast" },
            ]}
            onChange={appearance.onDiffPalette}
          />
        </Row>
      </Group>

      {inset ? null : (
      <Group
        title="Color"
        description="Hue and saturation tint every surface. Lightness moves the theme you are in; each keeps its own value."
      >
        <Row
          id="hue"
          label="Hue"
          description="Base hue for accents and tinted surfaces."
        >
          <Slider
            label="Hue"
            value={appearance.themeHue}
            display={`${appearance.themeHue}${String.fromCharCode(176)}`}
            min={THEME_HUE_MIN}
            max={THEME_HUE_MAX}
            onChange={(value) =>
              appearance.onTint(value, appearance.themeSaturation)
            }
          />
        </Row>
        <Row
          id="saturation"
          label="Saturation"
          description="How strongly the hue tints the interface. Zero keeps it neutral."
        >
          <Slider
            label="Saturation"
            value={appearance.themeSaturation}
            display={`${appearance.themeSaturation}%`}
            min={THEME_SATURATION_MIN}
            max={THEME_SATURATION_MAX}
            onChange={(value) => appearance.onTint(appearance.themeHue, value)}
          />
        </Row>
        <Row
          id="dark-lightness"
          label={glassDisabled ? "Light-mode lightness" : "Dark-mode lightness"}
          description={
            glassDisabled
              ? "Base brightness of the light theme. Lower values soften the white, so a wallpaper is easier on the eyes. Your dark-mode value is kept."
              : "Base brightness of the dark theme. Lower values are darker; zero is true black."
          }
        >
          {glassDisabled ? (
            <Slider
              label="Light-mode lightness"
              value={appearance.themeLightLightness}
              display={`${appearance.themeLightLightness}%`}
              min={THEME_LIGHT_LIGHTNESS_MIN}
              max={THEME_LIGHT_LIGHTNESS_MAX}
              onChange={appearance.onLightLightness}
            />
          ) : (
            <Slider
              label="Dark-mode lightness"
              value={appearance.themeDarkLightness}
              display={`${appearance.themeDarkLightness}%`}
              min={THEME_DARK_LIGHTNESS_MIN}
              max={THEME_DARK_LIGHTNESS_MAX}
              onChange={appearance.onDarkLightness}
            />
          )}
        </Row>
      </Group>
      )}

      {IS_WINDOWS ? (
      <Group
        title="Wallpaper"
        description="A picture, a live video, or a slideshow from a folder, behind the app glass."
      >
        <Row
          id="wallpaper-mode"
          label="Wallpaper mode"
          description={
            slideshowOn
              ? "Shows the pictures in a folder in turn."
              : "One picture, or a live wallpaper (an MP4, WebM or M4V video that plays muted on a loop)."
          }
        >
          <Segmented
            label="Wallpaper mode"
            value={slideshowOn ? "slideshow" : "single"}
            options={[
              { value: "single", label: "Single" },
              { value: "slideshow", label: "Slideshow" },
            ]}
            onChange={(mode) => saveLookExperiment("wallpaperSlideshow", mode === "slideshow")}
            optionIdPrefix="wallpaper-mode"
          />
        </Row>
        {slideshowOn ? (
          <SlideshowSettingsRows />
        ) : (
        <Row
          id="windows-wallpaper"
          label="Windows wallpaper"
          description={
            wallpaperIsVideo
              ? "A live wallpaper. It pauses while MonoCode is hidden and holds still when Windows asks for less motion."
              : "An image or a video, placed inside MonoCode behind the translucent window surfaces."
          }
        >
          <SecondaryButton
            onClick={() => void appearance.onChooseWallpaper()}
          >
            {appearance.wallpaperPath ? "Change..." : "Choose..."}
          </SecondaryButton>
          {appearance.wallpaperPath ? (
            <SecondaryButton onClick={appearance.onRemoveWallpaper}>
              Remove
            </SecondaryButton>
          ) : null}
        </Row>
        )}
        <Row
          id="wallpaper-opacity"
          label="Wallpaper opacity"
          description="Controls how strongly the custom wallpaper shows behind the app glass."
        >
          <Slider
            label="Wallpaper opacity"
            value={appearance.wallpaperOpacity}
            display={`${appearance.wallpaperOpacity}%`}
            min={WALLPAPER_OPACITY_MIN}
            max={WALLPAPER_OPACITY_MAX}
            onChange={appearance.onWallpaperOpacity}
            disabled={!hasWallpaper}
          />
        </Row>
        <Row
          id="wallpaper-effect"
          label="Wallpaper effect"
          description={
            wallpaperIsVideo
              ? "Effects apply to pictures only; a live wallpaper plays as it is."
              : `${NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTIONS[appearance.wallpaperEffect]} The chat background keeps its own effect setting.`
          }
        >
          <div className="flex flex-col items-end gap-1">
            <Segmented
              label="Wallpaper effect"
              value={appearance.wallpaperEffect}
              options={NEW_THREAD_BACKGROUND_EFFECTS.map((effect) => ({
                value: effect,
                label: NEW_THREAD_BACKGROUND_EFFECT_LABELS[effect],
              }))}
              onChange={(effect) =>
                void appearance.onWallpaperEffect(effect)
              }
              optionIdPrefix="wallpaper-effect"
              disabled={!hasWallpaper || wallpaperIsVideo}
            />
            {appearance.wallpaperEffectBusy ? (
              <span role="status" className="text-[11px] text-content/45">
                Applying effect...
              </span>
            ) : null}
            {appearance.wallpaperEffectError ? (
              <span
                role="alert"
                className="max-w-48 text-right text-[11px] text-red-400"
              >
                {appearance.wallpaperEffectError}
                {appearance.wallpaperEffectError.includes("effect")
                  ? " Showing the original wallpaper."
                  : null}
              </span>
            ) : null}
          </div>
        </Row>
        {lookExperimentsIn("wallpaper")
          .filter((experiment) => experiment.key !== "wallpaperSlideshow")
          .map((experiment) => (
            <LookExperimentRow key={experiment.key} experiment={experiment} />
          ))}
      </Group>
      ) : null}

      <Group
        title="Effects"
        description="Small touches of light and motion around the app."
      >
        {lookExperimentsIn("effects").map((experiment) => (
          <LookExperimentRow key={experiment.key} experiment={experiment} />
        ))}
      </Group>

      <Group
        title="Glass & menus"
        description="The app glass and the translucent surfaces of menus and popovers."
      >
        <Row
          id="glass-strength"
          label="Glass strength"
          description={
            IS_WINDOWS && appearance.wallpaperPath
              ? "Adds app-side tint and blur to the custom wallpaper. It does not change the Windows Acrylic blur kernel."
              : "Adds app-side tint to Windows glass; it does not change the Windows Acrylic blur kernel."
          }
        >
          <Slider
            label="Glass strength"
            value={appearance.windowGlassStrength}
            display={`${appearance.windowGlassStrength}%`}
            min={WINDOW_GLASS_STRENGTH_MIN}
            max={WINDOW_GLASS_STRENGTH_MAX}
            onChange={appearance.onWindowGlassStrength}
          />
        </Row>
        <GlassByArea
          strength={appearance.windowGlassStrength}
          areas={appearance.windowGlassAreas}
          onArea={appearance.onWindowGlassArea}
          onPreset={appearance.onWindowGlassPreset}
          blurs={IS_WINDOWS && Boolean(appearance.wallpaperPath)}
        />
        <Row
          id="menu-surface-tint"
          label="Menu surface tint"
          description="Controls the translucent content-color layer on menus, dropdowns, and popovers. This is independent of window opacity."
        >
          <Slider
            label="Menu surface tint"
            value={appearance.popoverSurfaceOpacity}
            display={`${appearance.popoverSurfaceOpacity}%`}
            min={POPOVER_SURFACE_OPACITY_MIN}
            max={POPOVER_SURFACE_OPACITY_MAX}
            onChange={appearance.onPopoverSurfaceOpacity}
          />
        </Row>
        <Row
          id="menu-item-highlight"
          label="Menu item highlight"
          description="Controls the moving content-color highlight behind menu rows. Values step through 0, 10, 20, and so on up to 100."
        >
          <Slider
            label="Menu item highlight"
            value={appearance.popoverHighlight}
            display={`${appearance.popoverHighlight}%`}
            min={POPOVER_HIGHLIGHT_MIN}
            max={POPOVER_HIGHLIGHT_MAX}
            step={10}
            onChange={appearance.onPopoverHighlight}
          />
        </Row>
        <Row
          id="menu-backdrop-blur"
          label="Menu backdrop blur"
          description="Controls the in-app blur behind menus, dropdowns, and popovers without changing the Windows desktop Acrylic blur."
        >
          <Slider
            label="Menu backdrop blur"
            value={appearance.popoverBlur}
            display={`${appearance.popoverBlur}px`}
            min={POPOVER_BLUR_MIN}
            max={POPOVER_BLUR_MAX}
            onChange={appearance.onPopoverBlur}
          />
        </Row>
      </Group>

      {inset && !IS_WINDOWS ? null : (
      <Group
        title="Translucency"
        description={
          glassDisabled
            ? "Light mode always uses an opaque window, so these are off. Your dark-mode values are preserved."
            : "How much of the desktop shows through MonoCode. Blur costs more to composite the higher it goes."
        }
      >
        <Row
          id="sidebar-opacity"
          label="Sidebar opacity"
          description={
            inset
              ? "How much of the desktop blur shows through the sidebar, tabs and footer."
              : "Applies to the project rail and the other glass panes."
          }
        >
          <Slider
            label="Sidebar opacity"
            value={percent}
            display={`${percent}%`}
            min={Math.round(SIDEBAR_OPACITY_MIN * 100)}
            max={Math.round(SIDEBAR_OPACITY_MAX * 100)}
            onChange={appearance.onOpacity}
            disabled={glassDisabled || (inset && !appearance.insetGlass)}
          />
        </Row>
        {/* Fork (L-131): the inset layout on Windows shows only Sidebar opacity. */}
        {inset ? null : (
        <>
        <Row
          id="blur"
          label="Blur radius"
          description="Background blur behind the window."
        >
          <Slider
            label="Blur radius"
            value={appearance.blur}
            display={String(appearance.blur)}
            min={SIDEBAR_BLUR_MIN}
            max={SIDEBAR_BLUR_MAX}
            onChange={appearance.onBlur}
            disabled={glassDisabled}
          />
        </Row>
        <Row
          id="main-pane-glass"
          label="Main pane glass"
          description="Extend the translucent treatment to the main pane behind sessions and editors."
        >
          <Toggle
            label="Main pane glass"
            on={appearance.bodyGlass}
            onChange={appearance.onBodyGlass}
            disabled={glassDisabled}
          />
        </Row>
        </>
        )}
      </Group>
      )}

      <ChatBackgroundCard appearance={appearance} />

      <Group title="Layout">
        <Row
          id="inset-layout"
          label="New layout"
          description="Use the redesigned sidebar, project switcher, workspace tabs and right panel. Turn off to return to the classic layout."
        >
          <Toggle
            label="New layout"
            on={appearance.insetLayout}
            onChange={appearance.onInsetLayout}
          />
        </Row>
        <Row
          id="collapsed-project-rail"
          label="Collapsed project rail"
          description="Keep project navigation available as a compact icon rail, or hide the rail completely."
        >
          <Segmented
            label="Collapsed project rail"
            value={appearance.collapsedProjectRailMode}
            options={[
              { value: "compact", label: "Icon rail" },
              { value: "hidden", label: "Hidden" },
            ]}
            onChange={appearance.onCollapsedProjectRailMode}
          />
        </Row>
        <SidebarNavRows />
        <Row
          id="interface-scale"
          label="Interface scale"
          description="Zoom the whole interface. You can also use Ctrl+=, Ctrl+-, and Ctrl+0 (Cmd on macOS)."
        >
          <Select
            label="Interface scale"
            value={String(Math.round(appearance.uiScale * 100))}
            options={UI_SCALE_PERCENTS.map((percent) => ({
              value: String(percent),
              label: `${percent}%`,
            }))}
            onChange={(value) => appearance.onUiScale(Number(value))}
          />
        </Row>
        <Row
          id="show-excluded-files"
          label="Show excluded files"
          description="Show files and folders Git excludes, such as build output and dependencies, in the explorer."
        >
          <Toggle
            label="Show excluded files"
            on={appearance.showExcludedFiles}
            onChange={appearance.onShowExcludedFiles}
          />
        </Row>
        <GroupColorsRow />
        <RepoColorsRow />
      </Group>
    </>
  );
}

/** Fork (L-470): how the sidebar's top items show. */
function SidebarNavRows(): ReactNode {
  const layout = useSidebarNavLayout();
  return (
    <>
      <Row
        id="sidebar-nav-layout"
        label="Sidebar views"
        description="Show Inbox, Notes, Activity and the other views at the top of the sidebar as a list, or as a grid of icons that fills the sidebar's width."
      >
        <Segmented
          label="Sidebar views"
          value={layout.grid ? "grid" : "list"}
          options={[
            { value: "list", label: "List" },
            { value: "grid", label: "Grid" },
          ]}
          onChange={(value) => saveSidebarNavLayout({ grid: value === "grid" })}
        />
      </Row>
      <Row
        id="sidebar-nav-collapsed"
        label="Fold sidebar views"
        description="Fold the views into one More row. Point at it, or click it, to open the full list."
      >
        <Toggle
          label="Fold sidebar views"
          on={layout.collapsed}
          onChange={(collapsed) => saveSidebarNavLayout({ collapsed })}
        />
      </Row>
      <Row
        id="sidebar-chats"
        label="Chats in the sidebar"
        description="Show a Chats section, with a + for a new chat, for chats that have no project. It sits under Projects, or under the project's sessions when the project list is closed."
      >
        <Toggle
          label="Chats in the sidebar"
          on={layout.chats}
          onChange={(chats) => saveSidebarNavLayout({ chats })}
        />
      </Row>
    </>
  );
}

/** Fork (L-372): colours for the repositories in a folder that holds several. */
function RepoColorsRow(): ReactNode {
  const mode = useSyncExternalStore(subscribeRepoColorMode, loadRepoColorMode, loadRepoColorMode);
  return (
    <Row
      id="repo-colors"
      label="Repository colours"
      description="When a project folder holds several git repositories, give each one its own colour in the explorer and the Changes switcher."
    >
      <Select
        label="Repository colours"
        value={mode}
        options={[...COLOR_SURFACE_STYLES]}
        onChange={(value) => {
          if (isColorSurfaceStyle(value)) saveRepoColorMode(value);
        }}
      />
    </Row>
  );
}

/** Fork (L-374): how session groups and project groups show their colour. */
function GroupColorsRow(): ReactNode {
  const style = useSyncExternalStore(
    subscribeGroupColorStyle,
    loadGroupColorStyle,
    loadGroupColorStyle,
  );
  return (
    <Row
      id="group-colors"
      label="Group colours"
      description="How a coloured session group or project group shows its colour in the sidebars."
    >
      <Select
        label="Group colours"
        value={style}
        options={[...COLOR_SURFACE_STYLES]}
        onChange={(value) => {
          if (isColorSurfaceStyle(value)) saveGroupColorStyle(value);
        }}
      />
    </Row>
  );
}

function ChatBackgroundCard({
  appearance,
}: {
  appearance: AppearanceSettings;
}) {
  const src = chatBackgroundSrc(appearance.chatBackgroundPath);
  const hasImage = Boolean(appearance.chatBackgroundPath && src);
  const emptyVisibility = Math.round(
    appearance.chatBackgroundEmptyOpacity * 100,
  );
  const sessionVisibility = Math.round(
    appearance.chatBackgroundSessionOpacity * 100,
  );
  const busy = appearance.chatBackgroundBusy;

  return (
    <Group
      id="chat-background"
      title="Chat background"
      description="An image behind your chat panes. It stays on this device."
    >
      <div className="border-b border-content/5 p-4 last:border-b-0">
        <div className="overflow-hidden rounded-lg border border-content/10">
          {hasImage ? (
            <div
              className={`relative h-36 ${appearance.newThreadBackgroundEffect === "gradient-blur" ? "bg-background-base" : ""}`}
            >
              {appearance.newThreadBackgroundEffect === "gradient-blur" ? (
                <GradientBlurBackground
                  className="gradient-blur-preview absolute inset-0"
                  style={{ opacity: appearance.chatBackgroundEmptyOpacity }}
                />
              ) : (
                <div
                  aria-hidden
                  className="chat-background-fade size-full bg-cover bg-center bg-no-repeat"
                  style={{
                    backgroundImage: "var(--chat-background-image)",
                    opacity: appearance.chatBackgroundEmptyOpacity,
                  }}
                />
              )}
              <span className="pointer-events-none absolute bottom-2 left-2 text-[11px] text-content/40">
                Empty chat preview at {emptyVisibility}%
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void appearance.onChooseChatBackground()}
              disabled={busy}
              className="flex h-36 w-full flex-col items-center justify-center gap-2 text-content/40 hover:bg-content/5 hover:text-content/70 disabled:cursor-default disabled:opacity-40"
            >
              {busy ? (
                <Loader className="size-5 animate-spin" aria-hidden />
              ) : (
                <ImagePlus className="size-5" aria-hidden />
              )}
              <span className="text-[12px]">Choose an image</span>
            </button>
          )}
        </div>
        {hasImage ? (
          <div className="mt-3 flex items-center justify-end gap-2">
            <SecondaryButton
              onClick={() => void appearance.onChooseChatBackground()}
              disabled={busy}
            >
              {busy ? (
                <Loader className="size-3.5 animate-spin" aria-hidden />
              ) : null}
              Change
            </SecondaryButton>
            <SecondaryButton
              onClick={() => void appearance.onClearChatBackground()}
              disabled={busy}
              danger
            >
              Remove
            </SecondaryButton>
          </div>
        ) : null}
        {appearance.chatBackgroundError ? (
          <p className="mt-2 text-[12px] text-red-400">
            {appearance.chatBackgroundError}
          </p>
        ) : null}
      </div>
      {hasImage ? (
        <>
          <Row
            label="Background effect"
            description={
              NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTIONS[
                appearance.newThreadBackgroundEffect
              ]
            }
          >
            <Segmented
              label="Background effect"
              value={appearance.newThreadBackgroundEffect}
              options={NEW_THREAD_BACKGROUND_EFFECTS.map((effect) => ({
                value: effect,
                label: NEW_THREAD_BACKGROUND_EFFECT_LABELS[effect],
              }))}
              onChange={appearance.onNewThreadBackgroundEffect}
              optionIdPrefix="new-thread-background-effect"
            />
          </Row>
          <Row
            label="Show on"
            description="Empty sessions only, or every conversation."
          >
            <Segmented
              label="Show background on"
              value={appearance.chatBackgroundScope}
              options={[
                { value: "empty", label: "Empty only" },
                { value: "all", label: "All sessions" },
              ]}
              onChange={appearance.onChatBackgroundScope}
            />
          </Row>
          <Row
            label="Empty chat visibility"
            description="Background strength before a chat has messages."
          >
            <Slider
              label="Empty chat background visibility"
              value={emptyVisibility}
              display={`${emptyVisibility}%`}
              min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
              max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
              onChange={appearance.onChatBackgroundEmptyOpacity}
            />
          </Row>
          <Row
            label="Session visibility"
            description="Background strength once the conversation has messages."
          >
            <Slider
              label="Session background visibility"
              value={sessionVisibility}
              display={`${sessionVisibility}%`}
              min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
              max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
              onChange={appearance.onChatBackgroundSessionOpacity}
            />
          </Row>
        </>
      ) : null}
    </Group>
  );
}

type ShortcutModifier = "metaKey" | "ctrlKey" | "altKey" | "shiftKey";

function shortcutModifier(event: KeyboardEvent): ShortcutModifier | null {
  if (event.key === "Meta" || event.code.startsWith("Meta")) return "metaKey";
  if (event.key === "Control" || event.code.startsWith("Control"))
    return "ctrlKey";
  if (event.key === "Alt" || event.code.startsWith("Alt")) return "altKey";
  if (event.key === "Shift" || event.code.startsWith("Shift"))
    return "shiftKey";
  return null;
}

function ShortcutEditor({
  name,
  display,
  resetVisible,
  onApply,
  onDisable,
  onReset,
  preset,
}: {
  name: string;
  display: string | null;
  resetVisible: boolean;
  onApply: (shortcut: string) => void | Promise<void>;
  onDisable: () => void | Promise<void>;
  onReset: () => void | Promise<void>;
  preset?: { shortcut: string; label: string; title: string };
}) {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState("");
  const held = useRef({
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
  });

  const run = async (action: () => void | Promise<void>) => {
    setRecording(false);
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const beginRecording = () => {
    held.current = {
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
    };
    setPreview("");
    setError(null);
    setRecording(true);
  };

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const bare =
        !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
      // An unmodified Tab leaves the recorder instead of trapping focus.
      if (bare && event.code === "Tab") {
        setRecording(false);
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === "Escape") {
        setRecording(false);
        setError(null);
        return;
      }
      // Delete disables, but only on its own so Cmd+Delete still records.
      if (bare && (event.code === "Backspace" || event.code === "Delete")) {
        void run(onDisable);
        return;
      }
      const modifier = shortcutModifier(event);
      if (modifier) held.current[modifier] = true;
      const modifiers = {
        metaKey: event.metaKey || held.current.metaKey,
        ctrlKey: event.ctrlKey || held.current.ctrlKey,
        altKey: event.altKey || held.current.altKey,
        shiftKey: event.shiftKey || held.current.shiftKey,
      };
      setPreview(
        quickComposerShortcutPreview(
          modifiers,
          modifier ? undefined : event.code,
          event.key,
        ),
      );
      if (modifier) return;
      const next = shortcutFromKeyEvent({ ...modifiers, code: event.code });
      if (next) void run(() => onApply(next));
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const modifier = shortcutModifier(event);
      if (!modifier) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      held.current[modifier] = false;
      const modifiers = {
        metaKey: event.metaKey || held.current.metaKey,
        ctrlKey: event.ctrlKey || held.current.ctrlKey,
        altKey: event.altKey || held.current.altKey,
        shiftKey: event.shiftKey || held.current.shiftKey,
      };
      modifiers[modifier] = false;
      setPreview(quickComposerShortcutPreview(modifiers));
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [onApply, onDisable, recording]);

  return (
    <div className="relative w-40 shrink-0">
      <div className="flex items-center gap-0.5">
        <input
          type="text"
          readOnly
          aria-label={`Change ${name} shortcut`}
          data-shortcut-recorder-active={recording ? "true" : undefined}
          aria-busy={busy || undefined}
          value={
            recording || busy ? preview || "Record…" : (display ?? "Disabled")
          }
          onFocus={beginRecording}
          onClick={beginRecording}
          onBlur={() => setRecording(false)}
          className={`h-6 w-28 shrink-0 truncate rounded-md border bg-transparent px-1.5 py-0 font-mono text-[11px] leading-none outline-none focus:border-accent ${
            busy ? "opacity-50" : ""
          } ${
            display === null
              ? "border-dashed border-content/15 text-content/35"
              : "border-content/15 text-content/80 hover:bg-content/10"
          }`}
        />
        {resetVisible ? (
          <button
            type="button"
            aria-label={`Reset ${name} shortcut`}
            disabled={busy}
            onClick={() => void run(onReset)}
            className="rounded-md px-1 py-1 text-content/35 hover:bg-content/10 hover:text-content disabled:opacity-50"
          >
            <RotateCcw className="size-3.5" />
          </button>
        ) : null}
      </div>
      {preset ? (
        <button
          type="button"
          title={preset.title}
          disabled={busy}
          onClick={() => void run(() => onApply(preset.shortcut))}
          className="mt-1 text-[10px] text-content/55 hover:text-content disabled:opacity-50"
        >
          {preset.label}
        </button>
      ) : null}
      {recording ? (
        <p
          className="pointer-events-none absolute top-1/2 right-full z-40 mr-3 -translate-y-1/2 text-[10px] whitespace-nowrap text-content/50"
          aria-live="polite"
        >
          Del disables · Esc cancels
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="absolute top-full left-0 z-40 mt-1.5 w-max max-w-64 rounded-md border border-content/10 bg-background-base/95 px-2 py-1 text-[11px] whitespace-nowrap text-red-400 shadow-lg"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

function QuickComposerShortcutEditor() {
  const [shortcut, setShortcut] = useState(loadQuickComposerShortcut);
  const [enabled, setEnabled] = useState(loadQuickComposerEnabled);
  const apply = async (next: string) => {
    if (!isGlobalShortcut(next))
      throw new Error(
        IS_WIN
          ? "Quick Composer needs Ctrl, Win or Alt as a global hotkey"
          : "Quick Composer needs ⌘ or Ctrl as a global hotkey",
      );
    // Validate before the native call: a rejected chord must not leave the OS
    // holding a registered global hotkey that settings does not know about.
    validateKeybindingShortcut("App: Quick Composer", next);
    // Recording while the feature is off must not silently switch it back on.
    if (enabled) await setQuickComposerShortcut(true, next);
    saveQuickComposerShortcut(next);
    setShortcut(next);
  };
  const reset = async () => {
    // Reset restores the whole default state, including the enabled flag.
    validateKeybindingShortcut(
      "App: Quick Composer",
      QUICK_COMPOSER_DEFAULT_SHORTCUT,
    );
    await setQuickComposerShortcut(true, QUICK_COMPOSER_DEFAULT_SHORTCUT);
    saveQuickComposerEnabled(true);
    saveQuickComposerShortcut(QUICK_COMPOSER_DEFAULT_SHORTCUT);
    setShortcut(QUICK_COMPOSER_DEFAULT_SHORTCUT);
    setEnabled(true);
  };
  return (
    <ShortcutEditor
      name="quick composer"
      preset={
        IS_WIN
          ? {
              shortcut: "Option+Space",
              label: "Use Alt+Space",
              title:
                "Alt+Space normally opens the Windows window menu. Assign it to Quick Composer while MonoCode is running.",
            }
          : undefined
      }
      display={enabled ? quickComposerShortcutLabel(shortcut) : null}
      resetVisible={
        enabled !== true || shortcut !== QUICK_COMPOSER_DEFAULT_SHORTCUT
      }
      onApply={apply}
      onDisable={async () => {
        await setQuickComposerShortcut(false);
        saveQuickComposerEnabled(false);
        setEnabled(false);
      }}
      onReset={reset}
    />
  );
}

/**
 * Fork (L-320): the floating Share bar's global shortcut. The OS claim comes
 * first so a chord another app holds ("Shortcut taken") is never saved.
 */
function ShareBarShortcutEditor() {
  const [shortcut, setShortcut] = useState(loadShareBarShortcut);
  const [enabled, setEnabled] = useState(loadShareBarEnabled);
  const apply = async (next: string) => {
    if (!isGlobalShortcut(next))
      throw new Error("The Share bar needs Ctrl, Win or Alt as a global hotkey");
    validateKeybindingShortcut(SHARE_BAR_COMMAND, next);
    if (enabled) await setShareBarShortcut(true, next);
    saveShareBarShortcut(next);
    setShortcut(next);
  };
  const reset = async () => {
    validateKeybindingShortcut(SHARE_BAR_COMMAND, SHARE_BAR_DEFAULT_SHORTCUT);
    await setShareBarShortcut(true, SHARE_BAR_DEFAULT_SHORTCUT);
    saveShareBarEnabled(true);
    saveShareBarShortcut(SHARE_BAR_DEFAULT_SHORTCUT);
    setShortcut(SHARE_BAR_DEFAULT_SHORTCUT);
    setEnabled(true);
  };
  return (
    <ShortcutEditor
      name="Share bar"
      display={enabled ? quickComposerShortcutLabel(shortcut) : null}
      resetVisible={!enabled || shortcut !== SHARE_BAR_DEFAULT_SHORTCUT}
      onApply={apply}
      onDisable={async () => {
        await setShareBarShortcut(false);
        saveShareBarEnabled(false);
        setEnabled(false);
      }}
      onReset={reset}
    />
  );
}

/**
 * Fork (L-536): Save to Resources from any app. The chord and its on/off are
 * the Resources settings; the OS claim comes first, like the Share bar.
 */
function ResourcesCaptureShortcutEditor() {
  const { captureEnabled, captureShortcut } = useResourceSettings();
  const claim = async (enabled: boolean, next: string) => {
    const error = await applyCaptureShortcut(enabled, next);
    if (error) throw new Error(error);
  };
  const apply = async (next: string) => {
    if (!isGlobalShortcut(next))
      throw new Error("Save to Resources needs Ctrl, Win or Alt as a global hotkey");
    validateKeybindingShortcut(RESOURCES_CAPTURE_COMMAND, next);
    if (captureEnabled) await claim(true, next);
    updateResourceSettings({ captureShortcut: next });
  };
  const reset = async () => {
    validateKeybindingShortcut(RESOURCES_CAPTURE_COMMAND, DEFAULT_CAPTURE_SHORTCUT);
    await claim(true, DEFAULT_CAPTURE_SHORTCUT);
    updateResourceSettings({
      captureEnabled: true,
      captureShortcut: DEFAULT_CAPTURE_SHORTCUT,
    });
  };
  return (
    <ShortcutEditor
      name="Save to Resources"
      display={captureEnabled ? quickComposerShortcutLabel(captureShortcut) : null}
      resetVisible={!captureEnabled || captureShortcut !== DEFAULT_CAPTURE_SHORTCUT}
      onApply={apply}
      onDisable={async () => {
        await claim(false, captureShortcut);
        updateResourceSettings({ captureEnabled: false });
      }}
      onReset={reset}
    />
  );
}

function KeybindingShortcutEditor({
  command,
  display,
  modified,
  onSave,
}: {
  command: string;
  display: string | null;
  modified: boolean;
  onSave: (
    command: string,
    override: KeybindingOverride,
  ) => void | Promise<void>;
}) {
  return (
    <ShortcutEditor
      name={command}
      display={display}
      resetVisible={modified}
      onApply={(shortcut) => onSave(command, { shortcut })}
      onDisable={() => onSave(command, { disabled: true })}
      onReset={() => onSave(command, {})}
    />
  );
}

function KeybindingsPage() {
  const [query, setQuery] = useState("");
  const [overrides, setOverrides] = useState(loadKeybindingOverrides);
  useEffect(
    () => subscribeKeybindings(() => setOverrides(loadKeybindingOverrides())),
    [],
  );
  const rows = useMemo(
    () => filterKeybindings(currentKeybindings(), query),
    [query, overrides],
  );

  const save = async (command: string, override: KeybindingOverride) => {
    const next = saveKeybindingOverride(command, override);
    if (IS_MAC) await invoke("keybindings_set_overrides", { overrides: next });
  };

  return (
    <Group
      title="Shortcuts"
      description="Click a shortcut to record new keys. Press Delete while recording to disable it."
      action={
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-[12px] text-content/40 tabular-nums">
            {rows.length} {rows.length === 1 ? "binding" : "bindings"}
          </span>
          <label className="flex h-7 w-44 shrink-0 items-center gap-2 rounded-md border border-content/10 px-2 text-content/45 focus-within:border-content/20">
            <Search className="size-3.5 shrink-0" strokeWidth={1.75} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter"
              aria-label="Filter keybindings"
              spellCheck={false}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
            />
          </label>
        </div>
      }
    >
      <div className="flex items-center border-b border-stroke bg-content/5 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-content/40">
        <span className="min-w-0 flex-1">Command</span>
        <span className="w-40 shrink-0">Keybinding</span>
        <span className="w-28 shrink-0">When</span>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-[12px] text-content/45">
          No matching bindings
        </p>
      ) : (
        rows.map((row) => {
          const override = overrides[row.command];
          const disabled = override?.disabled === true;
          return (
            <div
              key={row.command}
              className={`flex ${IS_WIN && row.command === "App: Quick Composer" ? "min-h-11 py-2" : "h-11"} items-center border-b border-content/5 px-4 text-[12px] last:border-b-0`}
            >
              <span
                className={`min-w-0 flex-1 truncate ${disabled ? "text-content/45" : ""}`}
              >
                {row.command}
              </span>
              {row.fixed ? (
                <span className="w-40 shrink-0">
                  <span className="inline-block h-6 w-28 truncate rounded-md border border-content/10 px-1.5 font-mono text-[11px] leading-6 text-content/60">
                    {row.keys}
                  </span>
                </span>
              ) : row.command === "App: Quick Composer" ? (
                <QuickComposerShortcutEditor />
              ) : row.command === SHARE_BAR_COMMAND ? (
                <ShareBarShortcutEditor />
              ) : row.command === RESOURCES_CAPTURE_COMMAND ? (
                <ResourcesCaptureShortcutEditor />
              ) : (
                <KeybindingShortcutEditor
                  command={row.command}
                  display={disabled ? null : row.keys}
                  modified={Boolean(override)}
                  onSave={save}
                />
              )}
              <span className="w-28 shrink-0 font-mono text-[11px] text-content/40">
                {row.when}
              </span>
            </div>
          );
        })
      )}
    </Group>
  );
}

const GLOBAL_PROVIDER_SCOPE = "global";

function binaryInspectionError(
  provider: ConfigurableBinaryProvider,
  inspection: HarnessBinaryInspection,
): string | null {
  if (inspection.error) return inspection.error;
  if (
    provider === "codex" &&
    !/^codex-cli\s+\d+\.\d+\.\d+/.test(inspection.version ?? "")
  ) {
    return "Codex CLI returned an invalid version.";
  }
  if (provider === "opencode") {
    const version = parseOpenCodeVersion(inspection.version ?? "");
    if (!version) return "OpenCode CLI returned an invalid version.";
    if (compareSemver(version, MINIMUM_OPENCODE_VERSION) < 0) {
      return `OpenCode v${version} is too old. Upgrade to v${MINIMUM_OPENCODE_VERSION} or newer.`;
    }
  }
  return null;
}

function ProviderBinaryControl({
  provider,
}: {
  provider: ConfigurableBinaryProvider;
}) {
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const editInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(
    () => loadProviderBinaryPath(provider) ?? "",
  );
  const [overridden, setOverridden] = useState(() =>
    Boolean(loadProviderBinaryPath(provider)),
  );
  const [inspection, setInspection] = useState<
    HarnessBinaryInspection & { overridden: boolean }
  >();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);

  const inspect = useCallback(
    async (binaryPath?: string | null) => {
      setWorking(true);
      setInspection(undefined);
      setError(null);
      setRevealError(null);
      try {
        const next = await inspectHarnessBinary(provider, binaryPath);
        setInspection({
          ...next,
          overridden: Boolean(binaryPath?.trim()),
        });
        setError(binaryInspectionError(provider, next));
        return next;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        setError(message);
        return null;
      } finally {
        setWorking(false);
      }
    },
    [provider],
  );

  useEffect(() => {
    if (editing) editInput.current?.focus();
  }, [editing]);

  const dismiss = (restoreFocus = false) => {
    setOpen(false);
    setEditing(false);
    if (restoreFocus) queueMicrotask(() => trigger.current?.focus());
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;
    const value = draft.trim();
    if (!value) {
      await useAuto();
      return;
    }
    const next = await inspect(value);
    if (!next) return;
    const validationError = binaryInspectionError(provider, next);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!saveProviderBinaryPath(provider, value)) {
      setInspection(undefined);
      setError("Could not save the binary path.");
      return;
    }
    setOverridden(true);
    dismiss(true);
  };

  const useAuto = async () => {
    if (working) return;
    const next = await inspect(null);
    if (!next || binaryInspectionError(provider, next)) return;
    if (!saveProviderBinaryPath(provider, null)) {
      setInspection(undefined);
      setError("Could not save the binary path.");
      return;
    }
    setDraft("");
    setOverridden(false);
    dismiss(true);
  };

  const title = HARNESS_TITLE[provider];
  const restartRequired = providerBinaryPathChangePending(provider);

  return (
    <span ref={root} className="inline-flex align-middle">
      <button
        ref={trigger}
        type="button"
        aria-label={
          restartRequired
            ? `Show ${title} CLI details, restart required`
            : `Show ${title} CLI details`
        }
        aria-expanded={open}
        aria-controls={`${provider}-binary-popover`}
        aria-haspopup="dialog"
        title={`${title} CLI path${restartRequired ? " — restart required" : ""}`}
        onClick={() => {
          if (!open && !inspection && !working && !error) {
            void inspect(loadProviderBinaryPath(provider));
          }
          setOpen((value) => !value);
          setEditing(false);
        }}
        className={`grid size-6 place-items-center rounded hover:bg-content/10 focus-visible:outline-2 focus-visible:outline-accent ${
          restartRequired
            ? "text-amber-300"
            : "text-content/35 hover:text-content"
        }`}
      >
        <FolderOpen className="size-3.5" strokeWidth={1.75} />
      </button>
      {open ? (
        <Popover
          id={`${provider}-binary-popover`}
          role="dialog"
          aria-label={`${title} CLI details`}
          aria-busy={working}
          tabIndex={-1}
          anchor={root}
          side="bottom"
          align="start"
          width={440}
          className="p-3"
          autoFocus
          onKeyDown={(event) => {
            if (event.key !== "Tab") return;
            const focusable = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
              ),
            );
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (!first || !last) return;
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }}
          onDismiss={(reason) => dismiss(reason === "escape")}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] font-medium text-content">
              {title} CLI
            </span>
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] text-content/50">
                Global path
              </span>
              <span className="rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] text-content/50">
                {error
                  ? "Needs attention"
                  : restartRequired
                    ? "Restart required"
                    : overridden
                      ? "Configured"
                      : "Auto-detected"}
              </span>
            </div>
          </div>
          {editing ? (
            <form className="mt-2" onSubmit={submit}>
              <label
                htmlFor={`${provider}-binary-path`}
                className="text-[11px] text-content/50"
              >
                CLI path
              </label>
              <input
                id={`${provider}-binary-path`}
                ref={editInput}
                type="text"
                value={draft}
                placeholder={inspection?.path ?? "Auto-detected path"}
                disabled={working}
                autoFocus
                onChange={(event) => setDraft(event.target.value)}
                className="mt-1.5 h-8 w-full rounded-md border border-content/10 bg-content/[0.04] px-2 font-mono text-[11px] text-content outline-none placeholder:font-sans placeholder:text-content/35 focus:border-accent/45 disabled:opacity-50"
              />
              <p className="mt-1.5 text-[10px] text-content/40">
                Enter the absolute path to the CLI executable. Changes apply
                after restarting MonoCode.
              </p>
              {error ? (
                <span
                  role="alert"
                  className="mt-1.5 block text-[11px] text-red-400"
                >
                  {error}
                </span>
              ) : null}
              <div className="mt-3 flex justify-end gap-2">
                <SecondaryButton
                  disabled={working}
                  onClick={() => {
                    setDraft(loadProviderBinaryPath(provider) ?? "");
                    setEditing(false);
                    queueMicrotask(() => trigger.current?.focus());
                  }}
                >
                  Cancel
                </SecondaryButton>
                {overridden ? (
                  <SecondaryButton
                    disabled={working}
                    onClick={() => void useAuto()}
                  >
                    Use auto-detected path
                  </SecondaryButton>
                ) : null}
                <SecondaryButton type="submit" disabled={working}>
                  Save path
                </SecondaryButton>
              </div>
            </form>
          ) : (
            <>
              <div className="mt-2 rounded-md border border-content/10 bg-content/[0.03] px-2.5 py-2">
                <span className="block max-h-12 overflow-y-auto whitespace-pre-wrap break-all font-mono text-[10px] text-content/65">
                  {inspection?.path ??
                    (error
                      ? "CLI could not be resolved"
                      : "Checking the selected CLI…")}
                </span>
                <span className="mt-1 block max-h-10 overflow-y-auto whitespace-pre-wrap break-words text-[10px] text-content/40">
                  {inspection?.version ??
                    (error ? "Retry to check this CLI" : "Checking version…")}
                </span>
              </div>
              {error ? (
                <span
                  role="alert"
                  title={error}
                  className="mt-1.5 block max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-4 text-red-400"
                >
                  {error}
                </span>
              ) : null}
              {revealError ? (
                <span
                  role="alert"
                  className="mt-1.5 block max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-4 text-red-400"
                >
                  Could not open the CLI location: {revealError}
                </span>
              ) : null}
              <div className="mt-3 flex justify-end gap-2">
                {error ? (
                  <SecondaryButton
                    disabled={working}
                    aria-label={`Retry ${title} ${
                      overridden ? "configured path" : "auto-detect"
                    }`}
                    onClick={() =>
                      void inspect(overridden ? draft.trim() || null : null)
                    }
                  >
                    <RefreshCw className="size-3.5" strokeWidth={1.75} />
                    {overridden ? "Retry configured path" : "Retry auto-detect"}
                  </SecondaryButton>
                ) : null}
                <SecondaryButton
                  aria-label={`Open ${title} CLI location`}
                  disabled={!inspection}
                  onClick={() => {
                    if (inspection) {
                      void revealPath(inspection.path).catch((cause) => {
                        setRevealError(
                          cause instanceof Error
                            ? cause.message
                            : String(cause),
                        );
                      });
                    }
                  }}
                >
                  <ExternalLink className="size-3.5" strokeWidth={1.75} />
                  Open location
                </SecondaryButton>
                <SecondaryButton
                  aria-label={`Edit ${title} CLI path`}
                  disabled={working}
                  onClick={() => setEditing(true)}
                >
                  <Pencil className="size-3.5" strokeWidth={1.75} />
                  Edit path
                </SecondaryButton>
              </div>
            </>
          )}
        </Popover>
      ) : null}
    </span>
  );
}

/** Settings page that owns the initial provider discovery lifecycle. */
export function ProvidersPage({
  cwd,
  recents,
}: {
  cwd?: string;
  recents?: RecentProject[];
}) {
  useSyncExternalStore(subscribeModels, getModelSnapshot, getModelSnapshot);
  useSyncExternalStore(
    subscribeHarnessAvailability,
    getHarnessAvailabilitySnapshot,
    getHarnessAvailabilitySnapshot,
  );
  const providersRevision = useSyncExternalStore(
    subscribeProjectProviders,
    projectProvidersRevision,
    projectProvidersRevision,
  );
  void providersRevision;
  const [choice, setChoice] = useState(loadLastModelChoice);
  const [defaultModels, setDefaultModels] = useState(loadDefaultModels);
  const check = useSyncExternalStore(
    subscribeProviderCheck,
    getProviderCheckSnapshot,
    getProviderCheckSnapshot,
  );
  // Rows show their loading state only until the first run of this app session
  // finishes; a later Refresh all keeps the results on screen.
  const initialLoading =
    check.phase === "checking" && check.completedAt === undefined;
  const [claudeHooks, setClaudeHooks] = useState(loadClaudeHooks);
  const [newChatExecution, setNewChatExecution] = useState(
    loadNewChatExecution,
  );
  const [updateNotices, setUpdateNotices] = useState<CliUpdateNotice[]>([]);
  const notifiedRef = useRef<Set<HarnessId>>(new Set());
  const runUpdateCheck = useCallback(async () => {
    const notices = await checkCliUpdates({
      claude: getCustomBinary("claude") ?? "claude",
      codex: getCustomBinary("codex") ?? "codex",
      pi: getCustomBinary("pi") ?? "pi",
      cline: getCustomBinary("cline") ?? "cline",
    });
    setUpdateNotices((current) => {
      const fresh = notices.filter(
        (entry) => !notifiedRef.current.has(entry.harness),
      );
      for (const entry of fresh) notifiedRef.current.add(entry.harness);
      return fresh.length > 0 ? [...current, ...fresh] : current;
    });
  }, []);
  const [idleAgentLimit, setIdleAgentLimit] =
    useState<IdleAgentLimit>(loadIdleAgentLimit);
  const [scope, setScope] = useState<string>(GLOBAL_PROVIDER_SCOPE);
  const [hiddenGlobally, setHiddenGlobally] = useState(
    loadHiddenPickerProviders,
  );

  const scopeOptions = useMemo(() => {
    const options: { value: string; label: string; icon?: ReactNode }[] = [
      {
        value: GLOBAL_PROVIDER_SCOPE,
        label: "Global",
        icon: (
          <Globe
            className="size-3.5 shrink-0 text-content/60"
            strokeWidth={1.75}
          />
        ),
      },
    ];
    const seen = new Set<string>();
    for (const path of [cwd, ...(recents ?? []).map((entry) => entry.path)]) {
      if (!path || !looksLikeProject(path)) continue;
      const key = pathKey(path);
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        value: path,
        label: projectName(path),
        icon: <ProjectScopeIcon path={path} />,
      });
    }
    return options;
  }, [cwd, recents]);

  const project = scope === GLOBAL_PROVIDER_SCOPE ? null : scope;
  const projectSettings = project ? loadProjectProviderSettings(project) : {};
  // A project without overrides inherits the global default provider, the same
  // way `defaultSessionChoice` resolves it for new conversations.
  const effectiveDefaultHarness = project
    ? firstEnabledHarness(
        project,
        projectSettings.defaultHarness ?? choice?.harness ?? "cursor",
      )
    : (choice?.harness ?? null);

  // Opening this page checks providers only when nothing has been checked in
  // this app run (startup check off or not finished yet); otherwise it shows
  // what the shared check already found.
  useEffect(() => {
    if (getProviderCheckSnapshot().phase === "idle") void runProviderCheck();
  }, []);
  const updateCheckedRef = useRef(false);
  useEffect(() => {
    if (check.phase !== "ready" && check.phase !== "error") return;
    if (updateCheckedRef.current) return;
    updateCheckedRef.current = true;
    void runUpdateCheck();
  }, [check.phase, runUpdateCheck]);
  const onRefreshAll = (): void => {
    void runProviderCheck({ force: true }).then(
      () => runUpdateCheck(),
    );
  };

  useEffect(() => {
    if (!scopeOptions.some((option) => option.value === scope)) {
      setScope(GLOBAL_PROVIDER_SCOPE);
    }
  }, [scope, scopeOptions]);

  const onClaudeHooks = (next: boolean) => {
    saveClaudeHooks(next);
    setClaudeHooks(next);
  };

  const onNewChatExecution = (next: NewChatExecution): void => {
    saveNewChatExecution(next);
    setNewChatExecution(next);
  };

  const onIdleAgentLimit = (next: string) => {
    const limit = Number(next) as IdleAgentLimit;
    saveIdleAgentLimit(limit);
    setIdleAgentLimit(limit);
    // A lower limit takes effect now, not at the next finished turn.
    enforceHarnessIdleLimit();
  };

  const onModelChange = (harness: HarnessId, model: string) => {
    if (project) {
      setProjectDefaultModel(project, harness, model);
      return;
    }
    saveDefaultModel(harness, model);
    setDefaultModels((prev) => ({ ...prev, [harness]: model }));
    if (choice?.harness === harness) {
      saveLastModelChoice(harness, model);
      setChoice({ harness, model });
    }
  };

  const onDefault = (harness: HarnessId, model: string) => {
    if (project) {
      setProjectDefaultProvider(project, harness, model);
      return;
    }
    saveLastModelChoice(harness, model);
    setDefaultModels((prev) => ({ ...prev, [harness]: model }));
    setChoice({ harness, model });
  };

  const onPickerVisible = (harness: HarnessId, visible: boolean) => {
    if (project) {
      setProjectProviderHidden(project, harness, !visible);
      return;
    }
    savePickerProviderVisible(harness, visible);
    setHiddenGlobally((prev) =>
      visible
        ? prev.filter((id) => id !== harness)
        : [...new Set([...prev, harness])],
    );
  };

  return (
    <>
      <PageHeader
        title={settingsSectionLabel("providers")}
        description={settingsSectionDescription("providers")}
        action={
          <div className="flex shrink-0 items-center gap-3">
            <div
              role="status"
              aria-live="polite"
              className={
                check.phase === "ready" || check.phase === "idle"
                  ? "sr-only"
                  : "flex shrink-0 items-center gap-2 text-[12px] text-content/55"
              }
            >
              {check.phase === "checking" ? (
                <>
                  <TerminalSpinner />
                  Checking providers…
                </>
              ) : check.phase === "error" ? (
                "Some provider checks failed."
              ) : (
                "Provider checks complete."
              )}
            </div>
            <SecondaryButton
              onClick={onRefreshAll}
              disabled={check.phase === "checking"}
            >
              <RefreshCw
                aria-hidden
                strokeWidth={1.75}
                className="size-3.5"
              />
              Refresh all
            </SecondaryButton>
          </div>
        }
      />
      <UpdateToasts
        notices={updateNotices}
        onDismiss={(harness) =>
          setUpdateNotices((current) =>
            current.filter((entry) => entry.harness !== harness),
          )
        }
      />
      <ProviderAccountsSettings />

      <UsageDisplaySettings />

      <Group
        id="agent-clis"
        title="Agent CLIs"
        action={
          <Select
            label="Provider defaults scope"
            value={scope}
            options={scopeOptions}
            onChange={setScope}
          />
        }
        description={
          project
            ? `These defaults apply to ${projectName(project)} only. A provider with Show in picker off is also kept out of new conversations started in this project. CLI paths remain global for MonoCode.`
            : "A provider is listed as installed once its CLI is found on your PATH. Uninstalled CLIs stay listed but are left out of the model picker, as are installed ones with Show in picker off. The model beside a provider is what its new conversations start with; Use by default picks the provider itself. CLI paths are global for MonoCode and apply to every project."
        }
      >
        {HARNESSES.map((harness) => {
          const inPicker = project
            ? !(projectSettings.hidden ?? []).includes(harness) &&
              !hiddenGlobally.includes(harness)
            : !hiddenGlobally.includes(harness);
          // A globally hidden provider stays out of every project's picker, so
          // the project toggle is shown locked rather than appearing to work.
          const pickerLocked =
            project != null && hiddenGlobally.includes(harness);
          const selectedModel = project
            ? (projectSettings.models?.[harness] ??
              (projectSettings.defaultHarness === harness
                ? projectSettings.defaultModel
                : undefined) ??
              defaultModels[harness] ??
              (choice?.harness === harness
                ? choice.model
                : defaultModelId(harness)))
            : (defaultModels[harness] ??
              (choice?.harness === harness
                ? choice.model
                : defaultModelId(harness)));
          const isDefault = project
            ? effectiveDefaultHarness === harness
            : choice?.harness === harness;
          return (
            <ProviderRow
              key={harness}
              harness={harness}
              selectedModel={selectedModel}
              isDefault={isDefault}
              inPicker={inPicker}
              pickerLocked={pickerLocked}
              onDefault={onDefault}
              onModelChange={onModelChange}
              initialLoading={initialLoading}
              onCatalogRefreshed={runUpdateCheck}
              onPickerVisible={(visible) => onPickerVisible(harness, visible)}
            />
          );
        })}
      </Group>

      <Group title="Advanced">
        <Row
          id="idle-agents"
          label="Keep idle agents ready"
          description="A finished conversation keeps its agent CLI running for a few minutes, so a follow-up starts instantly. Each one can hold a few hundred MB of memory. Past this many, the one idle longest stops early; it resumes on your next message after a short restart. Choose None on a machine short on memory."
        >
          <Segmented
            label="Keep idle agents ready"
            value={String(idleAgentLimit)}
            options={IDLE_AGENT_LIMITS.map((limit) => ({
              value: String(limit),
              label: limit === 0 ? "None" : String(limit),
            }))}
            onChange={onIdleAgentLimit}
          />
        </Row>
        <Row
          id="claude-hooks"
          label="Claude Code hooks"
          description="Run the hooks configured in your settings.json files — PreToolUse command rewrites, blocks, notifications, and the rest — just as the Claude Code CLI would. Turn this off if a hook is misbehaving and you need the session back. Takes effect on the next turn."
        >
          <Toggle
            label="Claude Code hooks"
            on={claudeHooks}
            onChange={onClaudeHooks}
          />
        </Row>
        <Row
          id="claude-remote-control"
          label="Default location for new chats"
          description="Choose where new chats start. Remote runs Claude here with phone control; Cloud uses supported Claude/Codex cloud execution and may require an environment. Other providers stay local. Each new chat can override this choice; existing conversations keep their settings. Nothing starts until you send."
        >
          <Segmented
            label="Default location for new chats"
            value={newChatExecution}
            options={[
              { value: "local", label: "Local" },
              { value: "remote", label: "Remote" },
              { value: "cloud", label: "Cloud" },
            ]}
            onChange={onNewChatExecution}
          />
        </Row>
      </Group>
    </>
  );
}

function UsageDisplaySettings() {
  const showRemainingUsage = useShowRemainingUsage();
  const maskEmails = useMaskEmails();
  return (
    <Group title="Usage and privacy">
      <Row
        id="show-remaining-usage"
        label="Show remaining usage"
        description="Fill usage meters with what is left in each limit instead of what has been used."
      >
        <Toggle
          label="Show remaining usage"
          on={showRemainingUsage}
          onChange={saveShowRemainingUsage}
        />
      </Row>
      <Row
        id="mask-emails"
        label="Mask account emails"
        description="Blur account emails in Settings and the usage popover until you click one, so they stay out of screenshots."
      >
        <Toggle
          label="Mask account emails"
          on={maskEmails}
          onChange={saveMaskEmails}
        />
      </Row>
    </Group>
  );
}

type AccountEditor = {
  provider: ProviderAccountProvider;
  accountId?: string;
  label: string;
};

function ProviderAccountsSettings() {
  const [version, setVersion] = useState(0);
  const [editor, setEditor] = useState<AccountEditor | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => subscribeProviderAccounts(() => setVersion((value) => value + 1)),
    [],
  );

  const startAdd = (provider: ProviderAccountProvider) => {
    setError(null);
    setEditor({ provider, label: "" });
  };

  const startRename = (account: ProviderAccount) => {
    setError(null);
    setEditor({
      provider: account.provider,
      accountId: account.id,
      label: account.label,
    });
  };

  const submitEditor = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor || !editor.label.trim() || working) return;
    const key = editor.accountId
      ? `rename:${editor.provider}:${editor.accountId}`
      : `add:${editor.provider}`;
    setWorking(key);
    setError(null);
    try {
      if (editor.accountId) {
        renameProviderAccount(editor.provider, editor.accountId, editor.label);
      } else {
        const account = newProviderAccount(editor.provider, editor.label);
        await loginHarness(editor.provider, account.id);
        saveProviderAccount(account);
      }
      setEditor(null);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not save this account",
      );
    } finally {
      setWorking(null);
    }
  };

  const removeAccount = async (account: ProviderAccount) => {
    if (account.isDefault || working) return;
    const confirmed = await ask(
      `Remove “${account.label}”? Its stored credentials will be deleted and any running turns for this account will stop. Existing conversations stay in history, but cannot continue until you switch accounts.`,
      {
        title: `Remove ${HARNESS_TITLE[account.provider]} account`,
        kind: "warning",
        okLabel: "Remove account",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;
    const key = `remove:${account.provider}:${account.id}`;
    setWorking(key);
    setError(null);
    try {
      await removeProviderAccountCredentials(account.provider, account.id);
      removeProviderAccount(account.provider, account.id);
      clearCachedRateLimits(account.provider, account.id);
      if (
        editor?.provider === account.provider &&
        editor.accountId === account.id
      ) {
        setEditor(null);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not remove this account",
      );
    } finally {
      setWorking(null);
    }
  };

  // Fork (L-481): replace an account's sign-in, for example with another email.
  const signInAgain = async (account: ProviderAccount) => {
    if (working) return;
    const cli = HARNESS_TITLE[account.provider];
    const confirmed = await ask(
      account.isDefault
        ? `Sign “${account.label}” in again? This is the ${cli} command's own login, so the account it uses in your terminal changes too. Chats started on the old sign-in may not continue.`
        : `Sign “${account.label}” in again? You can choose a different email in the browser. Chats started on the old sign-in may not continue.`,
      {
        title: `Sign in again to ${cli}`,
        kind: "warning",
        okLabel: "Sign in",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;
    setWorking(`signin:${account.provider}:${account.id}`);
    setError(null);
    try {
      await loginHarness(account.provider, account.id);
      clearCachedRateLimits(account.provider, account.id);
      announceProviderAccountsChange();
      // A new sign-in can bring another plan: re-read the Default's model list.
      if (account.id === preferredProviderAccountId(account.provider))
        void refreshHarnessCatalogs([account.provider], { force: true });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not sign in again",
      );
    } finally {
      setWorking(null);
    }
  };

  const orderKey = PROVIDER_ACCOUNT_PROVIDERS.map((provider) =>
    providerAccountsDefaultFirst(provider)
      .map((account) => account.id)
      .join(","),
  ).join("|");
  const flipRow = useFlipOrder(orderKey);

  const identities = useProviderAccountIdentities(
    PROVIDER_ACCOUNT_PROVIDERS.flatMap(providerAccounts),
    version,
  );
  const usage = useProviderAccountUsage(version);

  return (
    <Group
      id="provider-accounts"
      title="Accounts"
      description="Create isolated sign-ins for providers that support account profiles. Account switching stays available from the usage control in the footer."
      action={<AccountUsageRefresh usage={usage} />}
    >
      {PROVIDER_ACCOUNT_PROVIDERS.map((provider) => {
        const accounts = providerAccountsDefaultFirst(provider);
        const preferred = preferredProviderAccountId(provider);
        const adding = editor?.provider === provider && !editor.accountId;
        return (
          <div
            key={provider}
            className="border-b border-content/5 last:border-b-0"
          >
            <div className="flex items-center gap-4 px-4 py-3.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-content/[0.05] ring-1 ring-inset ring-content/[0.06]">
                  <HarnessIcon harness={provider} className="size-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-content">
                    {HARNESS_TITLE[provider]}
                  </div>
                  <div className="mt-0.5 text-[11px] text-content/40">
                    {accounts.length}{" "}
                    {accounts.length === 1 ? "account" : "accounts"}
                  </div>
                </div>
              </div>
              {supportsAccountProfiles(provider) ? (
                <button
                  type="button"
                  disabled={Boolean(working)}
                  onClick={() => startAdd(provider)}
                  className="flex shrink-0 items-center gap-1.5 rounded-md border border-content/10 px-2.5 py-1 text-[12px] text-content/70 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.97] disabled:cursor-default disabled:opacity-40"
                >
                  <Plus className="size-3.5" strokeWidth={1.75} aria-hidden />
                  Add account
                </button>
              ) : null}
            </div>
            <div className="border-t border-content/5 bg-content/[0.015] pl-10">
              {accounts.map((account) => {
                const editing =
                  editor?.provider === provider &&
                  editor.accountId === account.id;
                const removing = working === `remove:${provider}:${account.id}`;
                const signingIn = working === `signin:${provider}:${account.id}`;
                const chosen = account.id === preferred;
                const identity = identities[identityKey(account)];
                const orgTag = identityOrganizationTag(identity);
                const limits = usage.usage[accountUsageKey(account)];
                return editing ? (
                  <ProviderAccountEditor
                    key={account.id}
                    editor={editor}
                    working={Boolean(working)}
                    onLabel={(label) =>
                      setEditor((current) =>
                        current ? { ...current, label } : current,
                      )
                    }
                    onCancel={() => setEditor(null)}
                    onSubmit={submitEditor}
                  />
                ) : (
                  <div
                    key={account.id}
                    ref={flipRow(`${provider}:${account.id}`)}
                    className="relative flex h-12 items-center gap-3 border-b border-content/5 px-4 py-2 last:border-b-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[12px] text-content/85">
                          {account.label}
                        </span>
                        {orgTag ? (
                          <span className="max-w-[8rem] shrink-0 truncate rounded bg-content/[0.07] px-1 text-[9px] leading-4 text-content/50">
                            {orgTag}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex min-w-0 items-center gap-2.5 text-[10px]">
                        <AccountStatusLabel
                          status={accountStatus(limits, usage.now)}
                          className="shrink-0"
                        />
                        <ProviderAccountSubtitle
                          identity={identity}
                          fallback={
                            account.isDefault
                              ? "Provider CLI profile"
                              : "Isolated profile"
                          }
                          className="truncate text-content/30"
                        />
                      </div>
                    </div>
                    <AccountUsageMeters limits={limits} now={usage.now} />
                    <div className="flex w-36 shrink-0 items-center justify-end gap-1">
                      {chosen ? (
                        <span className="mr-1 text-[10px] font-medium uppercase tracking-wide text-content/30">
                          Default
                        </span>
                      ) : accounts.length > 1 ? (
                        <button
                          type="button"
                          disabled={Boolean(working)}
                          aria-label={`Make ${account.label} the default`}
                          title="Make default: new chats use this account"
                          onClick={() =>
                            setPreferredProviderAccount(provider, account.id)
                          }
                          className="grid size-7 place-items-center rounded-md text-content/40 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.96] disabled:opacity-35"
                        >
                          <Star className="size-3.5" strokeWidth={1.75} />
                        </button>
                      ) : null}
                      {supportsHarnessLogin(provider) ? (
                        <button
                          type="button"
                          disabled={Boolean(working)}
                          aria-label={`Sign in again to ${account.label}`}
                          title="Sign in again (another email, or a fresh login)"
                          onClick={() => void signInAgain(account)}
                          className="grid size-7 place-items-center rounded-md text-content/40 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.96] disabled:opacity-35"
                        >
                          {signingIn ? (
                            <Loader className="size-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="size-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={Boolean(working)}
                        aria-label={`Rename ${account.label}`}
                        title="Rename account"
                        onClick={() => startRename(account)}
                        className="grid size-7 place-items-center rounded-md text-content/40 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.96] disabled:opacity-35"
                      >
                        <Pencil className="size-3.5" strokeWidth={1.75} />
                      </button>
                      {!account.isDefault ? (
                        <button
                          type="button"
                          disabled={Boolean(working)}
                          aria-label={`Remove ${account.label}`}
                          title="Remove account"
                          onClick={() => void removeAccount(account)}
                          className="grid size-7 place-items-center rounded-md text-content/35 transition-transform duration-150 hover:bg-red-400/10 hover:text-red-400 active:scale-[0.96] disabled:opacity-35"
                        >
                          {removing ? (
                            <Loader className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {adding && editor ? (
                <ProviderAccountEditor
                  editor={editor}
                  working={Boolean(working)}
                  onLabel={(label) =>
                    setEditor((current) =>
                      current ? { ...current, label } : current,
                    )
                  }
                  onCancel={() => setEditor(null)}
                  onSubmit={submitEditor}
                />
              ) : null}
            </div>
          </div>
        );
      })}
      {error ? (
        <p
          className="border-t border-content/5 px-4 py-2.5 text-[11px] leading-4 text-red-400"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </Group>
  );
}

function ProviderAccountEditor({
  editor,
  working,
  onLabel,
  onCancel,
  onSubmit,
}: {
  editor: AccountEditor;
  working: boolean;
  onLabel: (label: string) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const adding = !editor.accountId;
  return (
    <form
      className="flex h-12 items-center border-b border-content/5 px-4 py-2 last:border-b-0"
      onSubmit={onSubmit}
    >
      <div
        data-provider-account-editor-field
        className="flex items-center pr-1 h-8 min-w-0 flex-1 overflow-hidden rounded-md border border-content/10 bg-content/[0.04] focus-within:border-accent/45"
      >
        <label className="h-full min-w-0 flex-1">
          <span className="sr-only">Account name</span>
          <input
            autoFocus
            type="text"
            maxLength={48}
            value={editor.label}
            disabled={working}
            placeholder="Work or Personal"
            aria-label={`${adding ? "New" : "Rename"} ${HARNESS_TITLE[editor.provider]} account`}
            onChange={(event) => onLabel(event.target.value)}
            className="h-full w-full bg-transparent px-2.5 text-[12px] text-content outline-none placeholder:text-content/25 disabled:opacity-50"
          />
        </label>
        <button
          type="button"
          disabled={working}
          onClick={onCancel}
          className="flex h-6 shrink-0 items-center rounded-[4.5px] bg-content/[0.05] px-2.5 text-[11px] text-content/45 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.97] disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={working || !editor.label.trim()}
          className="ml-1 flex h-6 shrink-0 items-center gap-1.5 rounded-[4.5px] bg-content px-2.5 text-[11px] font-medium text-background-base transition-transform duration-150 hover:bg-content/85 active:scale-[0.97] disabled:cursor-default disabled:opacity-40"
        >
          {working ? <Loader className="size-3 animate-spin" /> : null}
          {adding
            ? working
              ? "Waiting for browser…"
              : "Sign in and add"
            : "Save"}
        </button>
      </div>
    </form>
  );
}

/** The icon the project rail shows: custom logo, else the project mascot. */
function ProjectScopeIcon({ path }: { path: string }) {
  const logos = useTabGroupLogos();
  const [colors] = useState(loadTabGroupColors);
  const [customColors] = useState(loadTabGroupCustomColors);
  const [mascots] = useState(loadTabGroupMascots);
  const key = projectKey(path);
  const name = projectName(path);
  const logoPath = resolveTabGroupLogo(key, logos);
  if (logoPath) {
    return (
      <ProjectLogoIcon
        path={logoPath}
        className="size-4 rounded-sm"
        imageClassName="size-4"
      />
    );
  }
  return (
    <ProjectMascot
      project={name}
      color={resolveTabGroupColor(key, colors, customColors, name)}
      name={resolveTabGroupMascot(key, mascots)}
      className="size-3.5"
    />
  );
}

function ProviderRow({
  harness,
  selectedModel,
  isDefault,
  initialLoading,
  onDefault,
  onModelChange,
  onCatalogRefreshed,
  inPicker,
  pickerLocked = false,
  onPickerVisible,
}: {
  harness: HarnessId;
  selectedModel: string;
  isDefault: boolean;
  initialLoading?: boolean;
  onDefault: (harness: HarnessId, model: string) => void;
  onModelChange: (harness: HarnessId, model: string) => void;
  onCatalogRefreshed?: () => void;
  inPicker: boolean;
  /** Globally hidden providers cannot be turned on per project. */
  pickerLocked?: boolean;
  onPickerVisible: (visible: boolean) => void;
}): ReactElement {
  const models = modelsFor(harness);
  const available = isHarnessAvailable(harness);
  const cliCatalog = useSyncExternalStore(subscribeCliCatalog, getCliCatalogSnapshot, getCliCatalogSnapshot);
  const current = models.length > 0 ? resolveModel(harness, selectedModel) : null;
  const [rechecking, setRechecking] = useState(false);
  const initialDiscoveryFinished = useRef(false);

  // The page owns the initial discovery. Later availability/model changes
  // refresh this row if a usable catalog is still missing.
  useEffect(() => {
    if (initialLoading) return;
    if (!initialDiscoveryFinished.current) {
      initialDiscoveryFinished.current = true;
      return;
    }
    if (hasLiveCatalog(harness)) return;
    if (!available && hasHarnessEvidence(harness)) return;
    void refreshHarnessCatalogs([harness]);
  }, [initialLoading, available, harness, models.length]);

  const handleRecheck = async () => {
    if (initialLoading || rechecking) return;
    setRechecking(true);
    try {
      await probeHarnessAvailability({ force: true });
      await refreshHarnessCatalogs([harness], { force: true });
      void onCatalogRefreshed?.();
    } finally {
      setRechecking(false);
    }
  };

  return (
    <>
      <Row
        label={
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-2">
              <HarnessIcon harness={harness} className="size-4 shrink-0" />
              {HARNESS_TITLE[harness]}
              <ProviderBinaryControl provider={harness} />
              {isDefault ? (
                <span className="rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-content/60">
                  Default
                </span>
              ) : null}
            </span>
          </div>
        }
        description={
          harness === "antigravity-cli" && available
            ? cliCatalog.phase === "error"
              ? `CLI model discovery failed: ${cliCatalog.error}. Sign in with agy in a terminal, then Recheck. The configured CLI model remains available.`
              : cliCatalog.phase === "loading"
                ? "Reading Antigravity models…"
                : "Official agy CLI over ACP: approvals, Plan mode, images and native resume. Sign in with agy in a terminal. Use /usage in chat for quotas."
            : available
              ? models.length + (models.length === 1 ? " model" : " models") + " available."
              : !hasHarnessEvidence(harness)
                ? "Not checked yet — checking now, or click Recheck."
                : harnessUnavailableHint(harness)
        }
      >
        <SecondaryButton
          onClick={() => void handleRecheck()}
          disabled={initialLoading || rechecking}
          title={
            "Re-probe " + HARNESS_TITLE[harness] + " and refresh its model list"
          }
        >
          {initialLoading || rechecking ? (
            <>
              <TerminalSpinner />
              Checking…
            </>
          ) : (
            "Recheck"
          )}
        </SecondaryButton>
        {current ? (
          <SelectMenu
            label={HARNESS_TITLE[harness] + " model"}
            value={current.id}
            onChange={(next) => onModelChange(harness, next)}
            onOpen={() => {
              // Opening the dropdown is an explicit refresh: fallbacks keep
              // `models` non-empty, and routine refreshes skip once a live
              // catalog exists, so force this one past that skip.
              if (available) {
                void refreshHarnessCatalogs([harness], { force: true });
              }
            }}
            options={models.map((item) => {
              const { icon, ...marks } = modelOptionMarks(item);
              return {
                value: item.id,
                label: item.name,
                ...marks,
                ...(icon ? { trailing: icon } : {}),
              };
            })}
            className="w-52"
            menuWidth={280}
            maxHeight={420}
          />
        ) : null}
        <SecondaryButton
          onClick={() => current && onDefault(harness, current.id)}
          disabled={isDefault || !current}
        >
          {isDefault ? "Default" : "Use by default"}
        </SecondaryButton>
        {available ? (
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-content/50">
              {pickerLocked ? "Hidden globally" : "Show in picker"}
            </span>
            <Toggle
              label={"Show " + HARNESS_TITLE[harness] + " in the model picker"}
              on={inPicker}
              onChange={onPickerVisible}
              disabled={pickerLocked}
            />
          </div>
        ) : null}
      </Row>
    </>
  );
}

function useArchivedProjects(): ArchivedProject[] {
  const [items, setItems] = useState(loadArchivedProjects);
  useEffect(
    () => subscribeArchivedProjects(() => setItems(loadArchivedProjects())),
    [],
  );
  return items;
}

function archivedProjectLabel(path: string): string {
  return resolveTabGroupLabel(
    projectKey(path),
    loadTabGroupLabels(),
    projectName(path),
  );
}

function ArchivePage({
  cwd,
  sessions,
  onOpenSession,
  onArchiveSession,
  onDeleteSession,
  onRestoreProject,
  onDeleteProject,
}: {
  cwd: string;
  sessions: SessionSummary[];
  onOpenSession: (sessionId: string) => void;
  onArchiveSession: (sessionId: string, archived: boolean) => void;
  onDeleteSession: (sessionId: string) => void;
  onRestoreProject?: (path: string) => void;
  onDeleteProject?: (path: string) => void;
}) {
  const [filters, setFilters] = useState(loadSessionSidebarFilters);
  const [deleting, setDeleting] = useState<ArchivedProject | null>(null);
  const archivedProjects = useArchivedProjects();
  const archived = useMemo(
    () =>
      sessions
        .filter((session) => session.archived)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [sessions],
  );

  const onShowArchived = (showArchived: boolean) => {
    const next = { ...filters, showArchived };
    saveSessionSidebarFilters(next);
    setFilters(next);
  };

  return (
    <>
      <Group
        title="Archived projects"
        description="Archive a project from the rail to keep its chats without listing it in the sidebar."
      >
        {archivedProjects.length === 0 ? (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            No archived projects.
          </p>
        ) : (
          archivedProjects.map((project) => (
            <div
              key={project.path}
              className="flex items-center gap-3 border-b border-content/5 px-4 py-2.5 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px]">
                  {archivedProjectLabel(project.path)}
                </div>
                <div className="truncate text-[11px] text-content/40">
                  {prettyCwd(project.path)}
                </div>
              </div>
              {onRestoreProject ? (
                <SecondaryButton onClick={() => onRestoreProject(project.path)}>
                  Restore
                </SecondaryButton>
              ) : null}
              {onDeleteProject ? (
                <SecondaryButton danger onClick={() => setDeleting(project)}>
                  Delete
                </SecondaryButton>
              ) : null}
            </div>
          ))
        )}
      </Group>

      <Group
        title={
          looksLikeProject(cwd)
            ? `Archived in ${projectName(cwd)}`
            : "Archived conversations"
        }
      >
        <Row
          id="show-archived"
          label="Show archived in the sidebar"
          description="Keep archived conversations listed alongside the active ones."
        >
          <Toggle
            label="Show archived in the sidebar"
            on={filters.showArchived}
            onChange={onShowArchived}
          />
        </Row>
        {!looksLikeProject(cwd) ? (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            Open a project to see its archived conversations.
          </p>
        ) : archived.length === 0 ? (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            No archived conversations in this project.
          </p>
        ) : (
          archived.map((session) => (
            <div
              key={session.id}
              className="flex items-center gap-3 border-b border-content/5 px-4 py-2.5 last:border-b-0"
            >
              <HarnessIcon
                harness={session.harness}
                className="size-3.5 shrink-0"
              />
              <button
                type="button"
                onClick={() => onOpenSession(session.id)}
                className="min-w-0 flex-1 truncate text-left text-[13px] hover:text-content"
              >
                {sessionDisplayTitle(session.title, session.harness)}
              </button>
              <span className="shrink-0 text-[11px] text-content/35 tabular-nums">
                {formatDate(session.updatedAt)}
              </span>
              <SecondaryButton
                onClick={() => onArchiveSession(session.id, false)}
              >
                Unarchive
              </SecondaryButton>
              <SecondaryButton
                danger
                onClick={() => onDeleteSession(session.id)}
              >
                Delete
              </SecondaryButton>
            </div>
          ))
        )}
      </Group>

      {deleting ? (
        <RemoveProjectDialog
          name={archivedProjectLabel(deleting.path)}
          path={deleting.path}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            onDeleteProject?.(deleting.path);
            setDeleting(null);
          }}
        />
      ) : null}
    </>
  );
}

function formatDate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(new Date(value));
  } catch {
    return "";
  }
}

/** Monos on or off, and each Mono the user has. */
function MonosPage() {
  const enabled = useSyncExternalStore(
    subscribeMonosEnabled,
    loadMonosEnabled,
    () => true,
  );
  const menuBarIcon = useSyncExternalStore(
    subscribeMonoMenuBarIcon,
    loadMonoMenuBarIcon,
    () => true,
  );
  const railPinned = useRailMonosPinned();
  const snapshot = useSyncExternalStore(subscribeMonos, monosSnapshot);
  const monos = useMemo(() => listMonos(), [snapshot]);

  return (
    <>
      <Group title="Monos">
        <Row
          id="monos-enabled"
          label="Show monos"
          description="Agents of your own on the project rail. Each works on the projects you give it, remembers what matters and picks up habits it runs on its own. Turn this off to hide them."
        >
          <Toggle label="Show monos" on={enabled} onChange={saveMonosEnabled} />
        </Row>
        <Row
          id="rail-monos-pinned"
          label="Pin monos to the icon rail"
          description="When the project rail is collapsed to icons, show each Mono at the top of the rail, above a divider, instead of inside the project picker."
        >
          <Toggle
            label="Pin monos to the icon rail"
            on={railPinned}
            onChange={saveRailMonosPinned}
            disabled={!enabled}
          />
        </Row>
        {IS_MAC && (
          <Row
            id="mono-menu-bar-icon"
            label="Menu bar icon"
            description="Chat with a Mono or open the quick composer from the macOS menu bar. Turn this off to hide the icon."
          >
            <Toggle
              label="Menu bar icon"
              on={menuBarIcon}
              onChange={saveMonoMenuBarIcon}
            />
          </Row>
        )}
      </Group>
      <Group
        id="mono-list"
        title="Your monos"
        description="Choose whether new sessions started by each Mono appear in the sidebar. Hidden sessions remain saved and can be opened from the Mono's chat. Add a Mono with the plus on the rail and choose its projects from its details."
      >
        {monos.length ? (
          monos.map((mono) => <MonoRow key={mono.id} mono={mono} />)
        ) : (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            No monos yet.
          </p>
        )}
      </Group>
    </>
  );
}

function MonoRow({ mono }: { mono: Mono }) {
  const look = monoLook(mono);
  return (
    <Row
      label={
        <span className="flex min-w-0 items-center gap-2">
          <PixelMascot
            name={look.mascot}
            color={look.color}
            still
            className="size-4 shrink-0"
          />
          <span className="truncate">{look.name}</span>
        </span>
      }
      description={
        look.projects.length
          ? `Works on ${monoProjectsPhrase(look.projects)}`
          : "No projects yet"
      }
    >
      <span className="text-[12px] leading-5 text-content/50">
        Show Mono spawned session on the sidebar
      </span>
      <Toggle
        label={`Show sessions started by ${look.name} in sidebar`}
        on={mono.showStartedSessionsInSidebar === true}
        onChange={(on) =>
          updateMono(mono.id, (entry) => ({
            ...entry,
            showStartedSessionsInSidebar: on,
          }))
        }
      />
      <ConfirmReset
        label="Reset Mono"
        title={`Reset ${look.name} to its defaults?`}
        body={`Its soul goes back to the default and its name to ${defaultMonoName(look.mascot)}. Changes to its soul can't be recovered.`}
        kept="Its conversation, projects, memory and habits will be kept."
        failure="Could not reset the Mono."
        onConfirm={() => resetMonoDefaults(mono.id)}
      >
        {(open, ref) => (
          <button
            ref={ref}
            type="button"
            title="Reset to defaults"
            aria-label={`Reset ${look.name} to defaults`}
            onClick={open}
            className="grid size-7 place-items-center rounded-md text-content/40 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.96]"
          >
            <RotateCcw className="size-3.5" strokeWidth={1.75} />
          </button>
        )}
      </ConfirmReset>
    </Row>
  );
}

function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}): ReactElement {
  return (
    <header className="flex flex-col gap-2 pb-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <h1 className="text-[20px] font-semibold leading-tight text-content">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-content/45">
            {description}
          </p>
        ) : null}
      </div>
      {action}
    </header>
  );
}

/**
 * A titled card of related settings. Everything on a page lives in one, so a
 * page reads as a handful of topics instead of one long list of switches.
 */
export function Group({
  id,
  title,
  description,
  action,
  children,
}: {
  /** Matches a `SETTINGS_INDEX` id when the whole card is the search target. */
  id?: string;
  title: ReactNode;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const revealed = useContext(RevealedSetting);
  const flash = id != null && revealed === id;

  return (
    <section
      id={id ? settingDomId(id) : undefined}
      data-setting-id={id}
      className="pt-8 first:pt-0"
    >
      <div className="flex items-end gap-4 pb-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-semibold text-content">{title}</h2>
          {description ? (
            <p className="mt-1 text-[12px] leading-relaxed text-content/45">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0 pb-0.5">{action}</div> : null}
      </div>
      <div
        className={`overflow-hidden rounded-xl border bg-content/3 transition-colors ${
          flash ? "border-accent/60" : "border-content/10"
        }`}
      >
        {children}
      </div>
    </section>
  );
}

function Heading({
  title,
  first = false,
  id,
}: {
  title: string;
  first?: boolean;
  id?: string;
}) {
  return (
    <h2
      id={id}
      className={`pb-1 text-[15px] font-semibold text-content ${
        first ? "" : "pt-8"
      }`}
    >
      {title}
    </h2>
  );
}

export function Row({
  id,
  label,
  description,
  children,
}: {
  /** Matches a `SETTINGS_INDEX` id so search can scroll here. */
  id?: string;
  label: ReactNode;
  description?: string;
  children?: ReactNode;
}) {
  const revealed = useContext(RevealedSetting);
  const flash = id != null && revealed === id;

  return (
    <div
      id={id ? settingDomId(id) : undefined}
      data-setting-id={id}
      className={`settings-row flex items-start gap-6 border-b border-content/5 px-4 py-3.5 transition-colors last:border-b-0 ${
        flash ? "bg-accent/10" : ""
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-content">{label}</div>
        {description ? (
          <p className="mt-1 text-[12px] leading-relaxed text-content/45">
            {description}
          </p>
        ) : null}
      </div>
      <div className="settings-row-control flex min-w-0 max-w-[60%] shrink-0 flex-wrap items-center justify-end gap-2">
        {children}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  hoverSlide,
  optionIdPrefix,
  disabled = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  /** Container width override (default `w-40`, sized for two options). */
  className?: string;
  /** Sliding hover marker over the options (shared hover system). */
  hoverSlide?: boolean;
  optionIdPrefix?: string;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled}
      className={`inline-grid max-w-full shrink-0 gap-0.5 rounded-md border border-content/10 p-0.5 text-[12px] ${
        disabled ? "opacity-50" : ""
      } ${className ?? ""}`}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {hoverSlide ? <SharedHoverHighlight /> : null}
      {options.map((option) => (
        <button
          id={
            optionIdPrefix
              ? `${optionIdPrefix}-${option.value.toLowerCase()}`
              : undefined
          }
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={disabled}
          data-shared-hover-item={hoverSlide ? "" : undefined}
          onClick={() => onChange(option.value)}
          className={`min-w-0 rounded-[5px] px-2.5 py-1 ${
            value === option.value
              ? "bg-selection text-content"
              : "text-content/50 hover:text-content"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}


const GLASS_AREA_ROWS: readonly {
  area: WindowGlassArea;
  label: string;
}[] = [
  { area: "sidebar", label: "Sidebar" },
  { area: "main", label: "Main area" },
  { area: "cards", label: "Cards and panels" },
];

const GLASS_PRESET_OPTIONS: readonly {
  id: WindowGlassPreset | "custom";
  label: string;
}[] = [
  { id: "even", label: "Even" },
  { id: "frosted-sidebar", label: "Frosted sidebar" },
  { id: "frosted-main", label: "Frosted chat" },
];

const GLASS_SCREEN_PRESET_OPTIONS: readonly {
  id: GlassScreenPreset | "custom";
  label: string;
}[] = [
  { id: "even", label: "Even" },
  { id: "frosted-top", label: "Frosted top" },
  { id: "frosted-bottom", label: "Frosted bottom" },
  { id: "frosted-corners", label: "Frosted corners" },
];

const GLASS_MODE_OPTIONS: readonly { id: GlassMode; label: string }[] = [
  { id: "area", label: "By area" },
  { id: "screen", label: "By screen" },
];

/** Re-reads the glass mode and screen points whenever any glass setting changes. */
function useGlassScreenSettings(): { mode: GlassMode; points: GlassPoints } {
  const [value, setValue] = useState(() => ({
    mode: loadGlassMode(),
    points: loadGlassPoints(),
  }));
  useEffect(
    () =>
      subscribeGlassChange(() =>
        setValue({ mode: loadGlassMode(), points: loadGlassPoints() }),
      ),
    [],
  );
  return value;
}

/**
 * Fork (L-483): Glass by area or by screen. Closed, it is one row; open, it
 * shows a By area / By screen switch, one-tap looks, and either a slider per
 * app area or a small screen preview with six points (four corners and the
 * middle of the top and bottom edges). Each area or point follows the main
 * slider until moved, and Reset puts it back in step. Over a custom
 * wallpaper the app shell's glass field blends them smoothly.
 */
function GlassByArea({
  strength,
  areas,
  onArea,
  onPreset,
  blurs,
}: {
  strength: number;
  areas: WindowGlassAreas;
  onArea: (area: WindowGlassArea, value: number | null) => void;
  onPreset: (preset: WindowGlassPreset) => void;
  /** A custom wallpaper: areas and points blur it by their own amount. */
  blurs: boolean;
}) {
  const { mode, points } = useGlassScreenSettings();
  const areaCustom = GLASS_AREA_ROWS.some(({ area }) => areas[area] != null);
  const screenCustom = GLASS_POINTS.some((point) => points[point] != null);
  const custom = mode === "area" ? areaCustom : screenCustom;
  const [open, setOpen] = useState(custom);
  const setMode = (next: GlassMode) => {
    saveGlassMode(next);
    // Surfaces take their area tints only in By area.
    applyWindowGlassStrength(loadWindowGlassStrength());
  };
  return (
    <>
      <Row
        id="glass-by-area"
        label="Glass by area"
        description={
          (custom
            ? mode === "area"
              ? "Some areas have their own glass strength."
              : "Parts of the screen have their own glass strength."
            : "Glass strength is even across the window.") +
          (blurs
            ? " Each sets its own blur and tint, fading smoothly into the next."
            : mode === "area"
              ? " Without a custom wallpaper the blur is Windows' own, so areas change only their tint."
              : " By screen needs a custom wallpaper.")
        }
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls="glass-by-area-panel"
          onClick={() => setOpen((value) => !value)}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-content/70 hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-accent"
        >
          {open ? "Hide" : "Adjust"}
          <ChevronDown
            aria-hidden
            className={`size-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          />
        </button>
      </Row>
      {open ? (
        <div id="glass-by-area-panel" data-glass-by-area>
          <Row label="Vary by" description="App areas, or points around the screen's edge.">
            <SegmentedSwitch
              ariaLabel="Vary glass by"
              options={GLASS_MODE_OPTIONS}
              value={mode}
              onChange={setMode}
            />
          </Row>
          {mode === "area" ? (
            <>
              <Row label="Look" description="Ready-made mixes. Even follows Glass strength everywhere.">
                <SegmentedSwitch
                  ariaLabel="Glass look"
                  options={GLASS_PRESET_OPTIONS}
                  value={matchWindowGlassPreset(areas) ?? "custom"}
                  onChange={(id) => {
                    if (id !== "custom") onPreset(id);
                  }}
                />
              </Row>
              {GLASS_AREA_ROWS.map(({ area, label }) => {
                const own = areas[area];
                const value = own ?? strength;
                return (
                  <Row
                    key={area}
                    label={label}
                    description={own == null ? "Follows Glass strength." : "Own strength."}
                  >
                    {own != null ? (
                      <button
                        type="button"
                        aria-label={`Reset ${label} to follow Glass strength`}
                        onClick={() => onArea(area, null)}
                        className="rounded-md px-2 py-1 text-[12px] text-content/55 hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        Reset
                      </button>
                    ) : null}
                    <Slider
                      label={`${label} glass strength`}
                      value={value}
                      display={`${value}%`}
                      min={WINDOW_GLASS_STRENGTH_MIN}
                      max={WINDOW_GLASS_STRENGTH_MAX}
                      onChange={(next) => onArea(area, next)}
                    />
                  </Row>
                );
              })}
            </>
          ) : (
            <GlassByScreen strength={strength} points={points} />
          )}
        </div>
      ) : null}
    </>
  );
}

const PREVIEW_COLS = 32;
const PREVIEW_ROWS = 20;

/** The screen preview: the strength map as shading, six dots, one slider. */
function GlassByScreen({
  strength,
  points,
}: {
  strength: number;
  points: GlassPoints;
}) {
  const [selected, setSelected] = useState<GlassPoint>("topLeft");
  const values = {} as Record<GlassPoint, number>;
  for (const point of GLASS_POINTS) values[point] = points[point] ?? strength;
  const key = GLASS_POINTS.map((point) => values[point]).join(",");
  const shade = useMemo(() => {
    const field = screenField(values, PREVIEW_COLS, PREVIEW_ROWS);
    return glassMaskUrl(
      field.values.map((value) => value / 100),
      PREVIEW_COLS,
      PREVIEW_ROWS,
    );
    // `key` stands for the six values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const setPoint = (point: GlassPoint, value: number | null) =>
    saveGlassPoints({ ...loadGlassPoints(), [point]: value });
  const own = points[selected];
  const label = GLASS_POINT_LABELS[selected];
  return (
    <>
      <Row label="Look" description="Ready-made mixes. Even follows Glass strength everywhere.">
        <SegmentedSwitch
          ariaLabel="Glass look by screen"
          options={GLASS_SCREEN_PRESET_OPTIONS}
          value={matchGlassScreenPreset(points) ?? "custom"}
          onChange={(id) => {
            if (id !== "custom") saveGlassPoints(GLASS_SCREEN_PRESETS[id]);
          }}
        />
      </Row>
      <Row
        label={label}
        description="Pick a point, then set its glass. Points blend smoothly across the window and follow Glass strength until moved."
      >
        <div className="flex flex-col items-end gap-2">
          <div
            data-glass-preview
            className="relative h-[120px] w-[192px] overflow-hidden rounded-lg border border-content/10 bg-content/[0.03]"
          >
            <div
              aria-hidden
              className="absolute inset-0 bg-content/45"
              style={{ maskImage: shade, WebkitMaskImage: shade, maskSize: "100% 100%", WebkitMaskSize: "100% 100%" }}
            />
            {GLASS_POINTS.map((point) => {
              const [x, y] = GLASS_POINT_POSITIONS[point];
              const active = point === selected;
              return (
                <button
                  key={point}
                  type="button"
                  aria-label={`${GLASS_POINT_LABELS[point]}: ${values[point]}%`}
                  aria-pressed={active}
                  onClick={() => setSelected(point)}
                  className={`absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border text-[9px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                    active
                      ? "border-accent bg-accent text-white"
                      : points[point] != null
                        ? "border-content/40 bg-background-base/80 text-content"
                        : "border-content/20 bg-background-base/60 text-content/55"
                  }`}
                  style={{ left: `calc(${x * 100}% + ${(0.5 - x) * 28}px)`, top: `calc(${y * 100}% + ${(0.5 - y) * 28}px)` }}
                >
                  {values[point]}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            {own != null ? (
              <button
                type="button"
                aria-label={`Reset ${label} to follow Glass strength`}
                onClick={() => setPoint(selected, null)}
                className="rounded-md px-2 py-1 text-[12px] text-content/55 hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-accent"
              >
                Reset
              </button>
            ) : null}
            <Slider
              label={`${label} glass strength`}
              value={values[selected]}
              display={`${values[selected]}%`}
              min={WINDOW_GLASS_STRENGTH_MIN}
              max={WINDOW_GLASS_STRENGTH_MAX}
              onChange={(next) => setPoint(selected, next)}
            />
          </div>
        </div>
      </Row>
    </>
  );
}

function Slider({
  label,
  value,
  display,
  min,
  max,
  step = 1,

  onChange,
  disabled = false,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step?: number;

  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <div
      className={`flex w-56 max-w-full items-center gap-3 ${disabled ? "opacity-40" : ""}`}
    >
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-label={label}
        disabled={disabled}
        className="sidebar-opacity-slider min-w-0 flex-1 disabled:cursor-not-allowed disabled:opacity-35"
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span
        className={`w-10 shrink-0 text-right text-[12px] tabular-nums ${
          disabled ? "text-content/35" : "text-content"
        }`}
      >
        {display}
      </span>
    </div>
  );
}

/** The shell, the card inside it and the accent, at the size of a menu icon. */
function WorkspaceThemeSwatch({ palette }: { palette: WorkspacePalette }) {
  return (
    <span
      aria-hidden
      className="relative block size-4 overflow-hidden rounded-[4px] border border-content/15"
      style={{ background: palette.surface }}
    >
      <span
        className="absolute inset-y-[3px] right-0 left-[5px] rounded-l-[2px]"
        style={{ background: palette.panelSolid }}
      />
      <span
        className="absolute top-[6px] left-[8px] size-[5px] rounded-full"
        style={{ background: palette.accent }}
      />
    </span>
  );
}

const ACCENT_COLOR_PRESETS = [
  "#4da3f5",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#f59e0b",
  "#10b981",
] as const;

function AccentColorPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const colorIndex = value
    ? ACCENT_COLOR_PRESETS.indexOf(
        value as (typeof ACCENT_COLOR_PRESETS)[number],
      )
    : -1;
  const presetIndex = value == null ? 0 : colorIndex >= 0 ? colorIndex + 1 : -1;

  return (
    <div ref={root} className="w-48">
      <ColorSwatchRow
        colors={["var(--color-content)", ...ACCENT_COLOR_PRESETS]}
        labels={["Default", "Blue", "Violet", "Pink", "Red", "Orange", "Green"]}
        colorIndex={presetIndex >= 0 ? presetIndex : undefined}
        customColor={presetIndex < 0 ? (value ?? undefined) : undefined}
        customPickerOpen={open}
        onPickIndex={(index) => {
          setOpen(false);
          onChange(
            index === 0
              ? ACCENT_COLOR_DEFAULT
              : (ACCENT_COLOR_PRESETS[index - 1] ?? ACCENT_COLOR_PRESETS[0]),
          );
        }}
        onToggleCustom={() => setOpen((current) => !current)}
      />
      {open ? (
        <Popover
          anchor={root}
          side="bottom"
          align="end"
          width={248}
          onDismiss={() => setOpen(false)}
          className="px-2 pb-2"
        >
          <ColorPickerPopover
            value={value ?? ACCENT_COLOR_PRESETS[0]}
            onChange={onChange}
          />
        </Popover>
      ) : null}
    </div>
  );
}

/** macOS keeps the decision after the first prompt; only System Settings can flip it. Windows toasts are governed by Settings > Notifications. */
function NotificationsBlocked() {
  return (
    <span className="flex items-center gap-2 text-[12px] text-content/45">
      Permission needed
      {IS_MAC || IS_WIN ? (
        <button
          type="button"
          onClick={() => {
            void openNotificationSettings().catch(() => {});
          }}
          className="rounded-md border border-content/10 px-2 py-1 text-content/70 hover:bg-content/10 hover:text-content"
        >
          Open System Settings
        </button>
      ) : null}
    </span>
  );
}

export function SecondaryButton({
  danger = false,
  type = "button",
  children,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
  danger?: boolean;
}) {
  return (
    <button
      {...props}
      type={type}
      className={`flex shrink-0 items-center gap-1.5 rounded-md border border-content/10 px-2.5 py-1 text-[12px] ${
        danger
          ? "text-red-400 hover:border-red-400/40 hover:bg-red-400/10"
          : "text-content/70 hover:bg-content/10 hover:text-content"
      } disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent`}
    >
      {children}
    </button>
  );
}

/** Theme-aware dropdown for a Settings row: a trigger button opening a Popover listbox. Used instead of a native select, whose option popup is OS-rendered and unreadable in dark mode on Windows/Linux. */
export function Select({
  label,
  value,
  options,
  onChange,
  onOpenChange,
  onOpen,
}: {
  label: string;
  value: string;
  options: {
    value: string;
    label: string;
    icon?: ReactNode;
    disabled?: boolean;
    title?: string;
    description?: string;
  }[];
  onChange: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      options.findIndex((option) => option.value === value),
    ),
  );
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const activeOption = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === value);
  const activeId =
    options[active] != null ? `${listId}-opt-${active}` : undefined;

  useEffect(() => {
    if (!open) return;
    setActive(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    );
  }, [open, value, options]);

  useEffect(() => {
    if (open) onOpen?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const pick = (next: string) => {
    if (options.find((option) => option.value === next)?.disabled) return;
    onChange(next);
    setOpen(false);
    onOpenChange?.(false);
    trigger.current?.focus();
  };

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((current) => {
        for (let index = current + 1; index < options.length; index += 1) {
          if (!options[index]?.disabled) return index;
        }
        return current;
      });
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current) => {
        for (let index = current - 1; index >= 0; index -= 1) {
          if (!options[index]?.disabled) return index;
        }
        return current;
      });
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      const firstEnabled = options.findIndex((option) => !option.disabled);
      if (firstEnabled >= 0) setActive(firstEnabled);
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      let lastEnabled = -1;
      for (let index = options.length - 1; index >= 0; index -= 1) {
        if (!options[index]?.disabled) {
          lastEnabled = index;
          break;
        }
      }
      if (lastEnabled >= 0) setActive(lastEnabled);
      return;
    }
    if (e.key === "Tab") {
      const option = options[active];
      if (option && !option.disabled && option.value !== value) {
        onChange(option.value);
      }
      setOpen(false);
      onOpenChange?.(false);
      trigger.current?.focus();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const option = options[active];
      if (option) pick(option.value);
    }
  };

  return (
    <div ref={root} className="relative max-w-52">
      <button
        type="button"
        ref={trigger}
        aria-label={`${label}: ${selected?.label ?? value}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          setOpen((previous) => !previous);
          onOpenChange?.(!open);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-md border border-content/10 bg-content/5 px-2 py-1 text-left text-[12px] text-content outline-none hover:border-content/20"
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {selected?.icon ? (
            <span className="grid size-4 shrink-0 place-items-center">
              {selected.icon}
            </span>
          ) : null}
          <span className="min-w-0 truncate">
            {selected ? selected.label : value}
          </span>
        </span>
        <ChevronDown
          className={`size-3.5 shrink-0 text-content/50 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      </button>
      {open ? (
        <Popover
          anchor={root}
          side="bottom"
          align="end"
          width={280}
          maxHeight={320}
          autoFocus
          onDismiss={(reason) => {
            setOpen(false);
            onOpenChange?.(false);
            if (reason === "escape") trigger.current?.focus();
          }}
          role="listbox"
          aria-label={label}
          aria-activedescendant={activeId}
          tabIndex={-1}
          onKeyDown={onMenuKey}
          className="overflow-y-auto overscroll-contain p-1"
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            const highlighted = index === active;
            return (
              <button
                key={option.value}
                ref={highlighted ? activeOption : undefined}
                type="button"
                id={`${listId}-opt-${index}`}
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                disabled={option.disabled}
                title={option.title}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => {
                  if (!option.disabled) setActive(index);
                }}
                onClick={() => pick(option.value)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] ${
                  option.disabled
                    ? "cursor-not-allowed text-content/35"
                    : highlighted || isSelected
                      ? "bg-selection text-content"
                      : "text-content hover:bg-content/5"
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{option.label}</span>
                  {option.description ? (
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-content/45">
                      {option.description}
                    </span>
                  ) : null}
                </span>
                {option.icon ? (
                  <span className="grid size-4 shrink-0 place-items-center">
                    {option.icon}
                  </span>
                ) : null}
                {isSelected ? (
                  <Check className="size-3.5 shrink-0" strokeWidth={2.25} />
                ) : null}
              </button>
            );
          })}
        </Popover>
      ) : null}
    </div>
  );
}

/** Fork (L-443): the look switches still on trial; the rest live in Appearance (L-463). */
function LookExperimentRows(): ReactElement {
  return (
    <>
      {lookExperimentsIn("experiment").map((experiment) => (
        <LookExperimentRow key={experiment.key} experiment={experiment} />
      ))}
    </>
  );
}

function LookExperimentRow({
  experiment,
}: {
  experiment: LookExperiment;
}): ReactElement {
  const on = useLookExperiment(experiment.key);
  return (
    <>
      <Row id={`fx-${experiment.key}`} label={experiment.label} description={experiment.description}>
        <Toggle
          label={experiment.label}
          on={on}
          onChange={(next) => saveLookExperiment(experiment.key, next)}
        />
      </Row>
      {experiment.key === "glassGrain" && on ? <GrainStrengthRow /> : null}
    </>
  );
}

/** "15 s", "1 min", "1 h": the slideshow interval choices. */
function slideshowIntervalLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${seconds / 60} min`;
  return `${seconds / 3600} h`;
}

const SLIDESHOW_INTERVAL_OPTIONS = SLIDESHOW_INTERVALS.map((seconds) => ({
  value: String(seconds),
  label: slideshowIntervalLabel(seconds),
}));

/** Fork (L-448): the slideshow's folder, interval presets and shuffle. */
function SlideshowSettingsRows(): ReactElement {
  const [folder, setFolder] = useState(loadSlideshowFolder);
  const [seconds, setSeconds] = useState(loadSlideshowSeconds);
  const [shuffle, setShuffle] = useState(loadSlideshowShuffle);
  const chooseFolder = async (): Promise<void> => {
    try {
      const [picked] = await pickFolders("Choose a wallpaper folder");
      if (!picked) return;
      saveSlideshowSettings({ folder: picked });
      setFolder(picked);
    } catch (error) {
      console.warn("[look] slideshow folder picker failed", error);
    }
  };
  return (
    <>
      <Row
        id="fx-slideshow-folder"
        label="Slideshow folder"
        description={folder || "No folder chosen. Images in the folder (not its subfolders) are shown."}
      >
        <SecondaryButton onClick={() => void chooseFolder()}>Choose folder</SecondaryButton>
      </Row>
      <Row id="fx-slideshow-interval" label="Change picture every">
        <SelectMenu
          label="Change picture every"
          value={String(seconds)}
          options={SLIDESHOW_INTERVAL_OPTIONS}
          onChange={(value) => {
            const next = Number(value);
            saveSlideshowSettings({ seconds: next });
            setSeconds(next);
          }}
          className="w-28"
          menuWidth={140}
        />
      </Row>
      <Row
        id="fx-slideshow-shuffle"
        label="Random order"
        description="Off shows the pictures in name order."
      >
        <Toggle
          label="Random order"
          on={shuffle}
          onChange={(next) => {
            saveSlideshowSettings({ shuffle: next });
            setShuffle(next);
          }}
        />
      </Row>
    </>
  );
}

/** Fork (L-448): how strong the grain texture is. */
function GrainStrengthRow(): ReactElement {
  const [strength, setStrength] = useState(loadGrainStrength);
  return (
    <Row id="fx-grain-strength" label="Grain strength">
      <Slider
        label="Grain strength"
        value={strength}
        display={`${strength}%`}
        min={0}
        max={100}
        onChange={(next) => {
          saveGrainStrength(next);
          setStrength(next);
        }}
      />
    </Row>
  );
}
