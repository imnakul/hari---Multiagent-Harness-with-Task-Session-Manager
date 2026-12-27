import { LOOK_EXPERIMENTS } from "./lookExperimentFlags";
import {
  ALT,
  IS_MAC,
  IS_WIN,
  MOD,
  SHIFT,
} from "../../../platform/tauri/platform";
import {
  canonicalShortcut,
  isGlobalShortcut,
  QUICK_COMPOSER_DEFAULT_SHORTCUT,
  quickComposerShortcutLabel,
  shortcutFromKeyEvent,
  shortcutTokens,
} from "../../quick-composer/model/quickComposerShortcut";
import { readFlag, writeFlag } from "./storageFlags";
import { loadResourceSettings } from "../../resources/model/resourceSettings";
import type { HarnessId } from "../../sessions/model/session";
import { DEFAULT_PROVIDER_ACCOUNT_ID } from "../../providers/model/providerAccounts";

const SECTION_KEY = "monocode.settingsSection";

export type SettingsSectionId =
  | "general"
  | "connections"
  | "appearance"
  | "keybindings"
  | "chat"
  | "providers"
  | "debug-inspector"
  | "mcp"
  | "skills"
  | "prompts"
  | "monos"
  | "inbox"
  | "worktrees"
  | "archive"
  | "storage"
  | "resources"
  | "migration"
  | "experimentation";

/** Rail buckets. Sections list in order under their group label. */
export type SettingsGroupId = "app" | "agents" | "workspace";

export const SETTINGS_GROUPS: { id: SettingsGroupId; label: string }[] = [
  { id: "app", label: "App" },
  { id: "agents", label: "Agents" },
  { id: "workspace", label: "Workspace" },
];

export type SettingsSection = {
  id: SettingsSectionId;
  group: SettingsGroupId;
  label: string;
  description: string;
  /** Extra words search matches the section on, beyond its label. */
  keywords?: string;
};

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: "general",
    group: "app",
    label: "General",
    description:
      "The build you are running, how MonoCode reaches you, and the panels it shows.",
    keywords: "version update sounds notifications notes rail",
  },
  {
    id: "connections",
    group: "app",
    label: "Connections",
    description:
      "Run agents on your other machines, pair your phone with this desktop, and keep both the same online.",
    keywords:
      "ssh remote host machine server environment always on mobile phone iphone qr pair router convex sync cloud",
  },
  {
    id: "appearance",
    group: "app",
    label: "Appearance",
    description:
      "Theme, tint, translucency, workspace layout, and conversation backgrounds.",
    keywords:
      "theme dark light color accent glass blur zoom scale wallpaper rail sidebar",
  },
  {
    id: "keybindings",
    group: "app",
    label: "Keybindings",
    description:
      "Every shortcut the workspace handles, from the app menu and the key handler.",
    keywords: "shortcut hotkey keyboard binding",
  },
  {
    id: "chat",
    group: "agents",
    label: "Chat",
    description:
      "How transcripts read, what the composer does with a follow-up, how files save, and how diffs open.",
    keywords:
      "transcript composer prompt message diff review layout format save editor",
  },
  {
    id: "providers",
    group: "agents",
    label: "Providers",
    description:
      "Provider accounts, agent CLIs MonoCode can drive, and the model new sessions start with.",
    keywords:
      "account sign in login model harness claude codex gemini cli default hooks",
  },
  {
    id: "debug-inspector",
    group: "agents",
    label: "Debug Inspector",
    description: "Read-only execution metadata, local usage evidence and observed account quota.",
    keywords: "debug trace tokens cache usage quota inspector diagnostics",
  },
  {
    id: "mcp",
    group: "agents",
    label: "MCP",
    description:
      "Find MCP servers across providers and manage their connections.",
    keywords:
      "tools servers connections oauth authenticate login claude codex cursor opencode",
  },
  {
    id: "skills",
    group: "agents",
    label: "Skills",
    description:
      "Discover and manage file skills from project, personal, and harness folders.",
    keywords: "skill instructions prompt",
  },
  {
    id: "prompts",
    group: "agents",
    label: "Prompts",
    description:
      "Save keywords, phrases and prompts you reuse. Type ! in any composer to insert one.",
    keywords: "saved prompt snippet template phrase keyword reuse insert",
  },
  {
    id: "monos",
    group: "agents",
    label: "Monos",
    description:
      "The resident agent beside your tabs, and which projects have one.",
    keywords: "mono resident agent mascot claim project title bar",
  },
  {
    id: "inbox",
    group: "workspace",
    label: "Inbox",
    description:
      "Manage Inbox services and notification preferences for each project.",
    keywords:
      "github gitlab linear jira atlassian azure devops connect token integration",
  },
  {
    id: "archive",
    group: "workspace",
    label: "Archive",
    description: "Projects and conversations you have archived.",
    keywords: "archived restore delete hidden",
  },
  {
    // Fork (L-273): the files MonoCode saved for chat attachments.
    id: "storage",
    group: "workspace",
    label: "Storage",
    description:
      "Pasted images and attached files saved for your chats: see them by chat or project, and delete the ones you no longer need.",
    keywords:
      "storage attachments images screenshots pasted files disk space delete clean up gallery",
  },
  {
    // Fork (L-529 to L-531): the Resources library's folder, backup and shortcut.
    id: "resources",
    group: "workspace",
    label: "Resources",
    description:
      "Where your Resources library lives, its backup to a private GitHub repository, and the shortcut that saves the clipboard from any app.",
    keywords:
      "resources library collection bookmarks inspiration github backup sync push git clipboard shortcut folder",
  },
  {
    id: "worktrees",
    group: "workspace",
    label: "Worktrees",
    description: "Manage additional worktrees for each project.",
    keywords: "git branch worktree working copy project create delete",
  },
  {
    id: "migration",
    group: "workspace",
    label: "Migration",
    description:
      "Import past Claude and Codex sessions — resume natively or replay as history.",
  },
  {
    id: "experimentation",
    group: "app",
    label: "Experimentation",
    description: "Preview features that may change or use estimated data.",
  },
];

export function settingsSectionsByGroup(): {
  id: SettingsGroupId;
  label: string;
  sections: SettingsSection[];
}[] {
  return SETTINGS_GROUPS.map((group) => ({
    ...group,
    sections: SETTINGS_SECTIONS.filter((section) => section.group === group.id),
  })).filter((group) => group.sections.length > 0);
}

/**
 * One searchable control. `id` is the row's `data-setting-id` in SettingsView,
 * which is also what Settings scrolls to when it opens on an anchor.
 */
export type SettingsEntry = {
  id: string;
  section: SettingsSectionId;
  label: string;
  keywords?: string;
};

export const SETTINGS_INDEX: SettingsEntry[] = [
  {
    id: "mobile-access",
    section: "connections",
    label: "Your phones",
    keywords: "mobile phone iphone qr pair code router device",
  },
  {
    id: "online-sync",
    section: "connections",
    label: "Online sync",
    keywords:
      "convex cloud online copy backup encrypted recovery code phone qr learn resources sync",
  },
  {
    id: "aside-link",
    section: "connections",
    label: "Aside browser",
    keywords: "aside ask browser side panel hari models port",
  },
  {
    id: "remote-machines",
    section: "connections",
    label: "Your machines",
    keywords: "ssh remote connect host server environment",
  },
  {
    id: "mcp-servers",
    section: "mcp",
    label: "MCP servers",
    keywords: "claude tools connections oauth authenticate login add remove",
  },
  {
    id: "storage-attachments",
    section: "storage",
    label: "Saved attachments",
    keywords:
      "pasted images screenshots files disk space delete clean up gallery claude copies",
  },
  {
    id: "monos-enabled",
    section: "monos",
    label: "Show monos",
    keywords: "mono agent rail hide",
  },
  {
    id: "rail-monos-pinned",
    section: "monos",
    label: "Pin monos to the icon rail",
    keywords: "mono rail compact collapsed icons top divider project picker",
  },
  {
    id: "mono-list",
    section: "monos",
    label: "Your monos",
    keywords:
      "mono reset soul name projects sessions sidebar visibility hidden show",
  },
  {
    id: "project-worktrees",
    section: "worktrees",
    label: "Project worktrees",
    keywords: "git branch working copy create delete manage",
  },
  {
    id: "update",
    section: "general",
    label: "Version",
    keywords: "update upgrade release what's new build changelog",
  },
  {
    id: "sounds",
    section: "general",
    label: "Sounds",
    keywords: "audio cue chime mute volume",
  },
  {
    id: "notifications",
    section: "general",
    label: "Notifications",
    keywords: "notify alert toast permission reminder background",
  },
  {
    id: "notes",
    section: "general",
    label: "Notes",
    keywords: "notebook markdown rail scratchpad",
  },
  {
    id: "learn",
    section: "general",
    label: "Learn",
    keywords: "practice flashcards interview questions design product terminology terms feedback training",
  },
  {
    id: "activity-tracker",
    section: "general",
    label: "Activity tracker",
    keywords: "time tracking log prompts meetings apps browser sites activitywatch productivity",
  },
  {
    id: "activity-notes",
    section: "general",
    label: "Activity notes (Antigravity)",
    keywords: "agy antigravity ai notes summary work log",
  },
  {
    id: "session-labels",
    section: "general",
    label: "Show label where available",
    keywords: "session metadata chat label title rename accent cards tabs",
  },
  {
    id: "session-metadata-hover",
    section: "general",
    label: "Show metadata on hover",
    keywords: "session overview metadata label summary left off hover tooltip preview cards tabs",
  },
  {
    id: "session-overview-return",
    section: "general",
    label: "Open Session overview when you come back",
    keywords: "session overview summary notes away return idle panel open",
  },
  ...(IS_MAC || IS_WIN
    ? [
        {
          id: "quick-composer",
          section: "general" as const,
          label: "Quick composer",
          keywords: "spotlight global shortcut hotkey floating prompt anywhere",
        },
      ]
    : []),
  {
    id: "working-agents",
    section: "general",
    label: "Working agents",
    keywords: "live running sessions rail card",
  },
  {
    id: "session-manager-sidebar",
    section: "general",
    label: "Session Manager in sidebar",
    keywords: "kanban board drafts sidebar rail show hide",
  },
  {
    id: "file-tabs",
    section: "general",
    label: "File tabs",
    keywords: "editor open top workspace normal session pane beside chat",
  },
  {
    id: "file-opening-behavior",
    section: "general",
    label: "File behaviour",
    keywords: "open new current both tab reuse current alt click unsaved file",
  },
  {
    id: "session-opening-behavior",
    section: "general",
    label: "Session behaviour",
    keywords: "open new current both tab reuse current alt click session chat",
  },
  {
    id: "tab-animations",
    section: "general",
    label: "Tab animations",
    keywords: "motion open close resize transition",
  },
  {
    id: "check-providers-on-startup",
    section: "general",
    label: "Check providers when MonoCode opens",
    keywords: "startup launch background provider models ready check refresh",
  },
  ...(IS_WIN
    ? [
        {
          id: "close-to-tray",
          section: "general" as const,
          label: "Close to tray",
          keywords: "minimize background quit exit window taskbar windows",
        },
        // Fork (Hari, L-314).
        {
          id: "launch-on-startup",
          section: "general" as const,
          label: "Launch on startup",
          keywords: "startup login sign in boot autostart open automatically tray windows",
        },
        // Fork (Hari, L-292, L-468).
        {
          id: "auto-hibernate",
          section: "general" as const,
          label: "Auto-hibernate",
          keywords: "hibernate sleep idle power off away countdown keyboard mouse windows",
        },
      ]
    : []),
  {
    id: "theme",
    section: "appearance",
    label: "Theme",
    keywords: "dark light system appearance mode",
  },
  {
    id: "workspace-theme",
    section: "appearance",
    label: "Workspace theme",
    keywords:
      "color colour palette scheme preset inset harbor moss ember orchid",
  },
  {
    id: "accent-color",
    section: "appearance",
    label: "Accent color",
    keywords: "highlight bubble send button tint",
  },
  {
    id: "active-pane-style",
    section: "appearance",
    label: "Focused pane style",
    keywords:
      "active session pane split focus border outline ring gradient status glow highlight",
  },
  {
    id: "inactive-pane-dim",
    section: "appearance",
    label: "Dim other panes",
    keywords: "inactive unfocused fade spotlight split focus mode dim",
  },
  {
    id: "diff-colors",
    section: "appearance",
    label: "Diff colors",
    keywords:
      "colorblind color blind accessibility added removed red green blue orange high contrast changes",
  },
  {
    id: "hue",
    section: "appearance",
    label: "Hue",
    keywords: "tint color chrome",
  },
  {
    id: "saturation",
    section: "appearance",
    label: "Saturation",
    keywords: "tint color neutral grey gray",
  },
  {
    id: "dark-lightness",
    section: "appearance",
    label: "Dark-mode lightness",
    keywords:
      "black brightness contrast background light-mode lightness white overlay",
  },
  {
    id: "inset-glass",
    section: "appearance",
    label: "Transparent window",
    keywords: "glass inset translucent transparency opaque desktop blur layout",
  },
  {
    id: "sidebar-opacity",
    section: "appearance",
    label: "Sidebar opacity",
    keywords: "glass translucent transparency vibrancy",
  },
  {
    id: "blur",
    section: "appearance",
    label: "Blur radius",
    keywords: "glass translucent vibrancy backdrop",
  },
  {
    id: "main-pane-glass",
    section: "appearance",
    label: "Main pane glass",
    keywords: "translucent transparency body window",
  },
  {
    id: "inset-layout",
    section: "appearance",
    label: "New layout",
    keywords:
      "classic preview sidebar navigation tabs inset workspace card rounded floating linear frame",
  },
  {
    id: "interface-scale",
    section: "appearance",
    label: "Interface scale",
    keywords: "zoom font size bigger smaller ui",
  },
  {
    id: "collapsed-project-rail",
    section: "appearance",
    label: "Collapsed project rail",
    keywords: "sidebar compact icons hidden navigation layout",
  },
  {
    id: "sidebar-nav-layout",
    section: "appearance",
    label: "Sidebar views",
    keywords: "sidebar top items inbox notes activity tasks automations whiteboard browser grid list icons",
  },
  {
    id: "sidebar-nav-collapsed",
    section: "appearance",
    label: "Fold sidebar views",
    keywords: "sidebar top items collapse fold single row hover expand inbox notes activity",
  },
  {
    id: "sidebar-chats",
    section: "appearance",
    label: "Chats in the sidebar",
    keywords: "chats new chat no project scratch sidebar section list",
  },
  {
    id: "show-excluded-files",
    section: "appearance",
    label: "Show excluded files",
    keywords: "explorer gitignore ignored hidden files tree",
  },
  {
    id: "group-colors",
    section: "appearance",
    label: "Group colours",
    keywords: "session project group folder colour color tint background border bar fade style",
  },
  {
    id: "repo-colors",
    section: "appearance",
    label: "Repository colours",
    keywords: "git repo repositories colour color tint bar explorer multi nested",
  },
  {
    id: "chat-background",
    section: "appearance",
    label: "Chat background",
    keywords: "wallpaper image picture opacity backdrop",
  },
  {
    id: "glass-strength",
    section: "appearance",
    label: "Glass strength",
    keywords: "glass tint blur wallpaper acrylic strength",
  },
  {
    id: "glass-by-area",
    section: "appearance",
    label: "Glass by area",
    keywords: "glass tint sidebar main chat cards panels frosted area preset",
  },
  {
    id: "windows-wallpaper",
    section: "appearance",
    label: "Windows wallpaper",
    keywords: "wallpaper image background picture desktop video live mp4 webm",
  },
  {
    id: "wallpaper-opacity",
    section: "appearance",
    label: "Wallpaper opacity",
    keywords: "wallpaper opacity strength image",
  },
  {
    id: "wallpaper-effect",
    section: "appearance",
    label: "Wallpaper effect",
    keywords: "wallpaper effect dither ascii halftone scanlines print dots",
  },
  {
    id: "menu-surface-tint",
    section: "appearance",
    label: "Menu surface tint",
    keywords: "menu popover dropdown tint translucent",
  },
    {
    id: "menu-item-highlight",
    section: "appearance",
    label: "Menu item highlight",
    keywords: "menu hover highlight marker",
  },
  {
    id: "menu-backdrop-blur",
    section: "appearance",
    label: "Menu backdrop blur",
    keywords: "menu popover blur backdrop",
  },
  {
    id: "transcript-layout",
    section: "chat",
    label: "Transcript layout",
    keywords: "full width chat bubble message",
  },
  {
    id: "anchor-prompts",
    section: "chat",
    label: "Anchor prompts to top",
    keywords: "scroll position sticky message",
  },
  {
    id: "paced-reveal",
    section: "chat",
    label: "Smooth text reveal",
    keywords: "streaming pacing immediate latency performance animation",
  },
  {
    id: "code-wrap",
    section: "chat",
    label: "Wrap code",
    keywords: "code block long lines wrap horizontal scroll",
  },
  {
    id: "link-previews",
    section: "chat",
    label: "Link previews",
    keywords:
      "url web page card image title description hover always off rich style compact wide large",
  },
  {
    id: "visual-answers",
    section: "chat",
    label: "Visual answers",
    keywords: "visuals cards tables charts openui auto on off new chats default",
  },
  {
    id: "visual-cost",
    section: "chat",
    label: "Visuals cost",
    keywords: "visual answers tokens price spend usage extra percent track over time",
  },
  {
    id: "terminal-links",
    section: "chat",
    label: "Web links",
    keywords: "web links terminal chat notes url localhost open browser default monocode click",
  },
  {
    id: "follow-up",
    section: "chat",
    label: "Follow-up behavior",
    keywords: "queue steer interrupt send while running",
  },
  {
    id: "model-controls",
    section: "chat",
    label: "Model controls",
    keywords:
      "effort thinking reasoning fast service tier model picker composer",
  },
  {
    id: "ai-helper",
    section: "chat",
    label: "AI helper",
    keywords: "title commit pull request pr description helper model fallback",
  },
  {
    id: "session-metadata-ai-model",
    section: "chat",
    label: "Session overview model",
    keywords: "session overview summary metadata notes label ai helper model antigravity",
  },
  {
    id: "session-metadata-ai-effort",
    section: "chat",
    label: "Session overview effort",
    keywords: "session overview summary label ai helper effort reasoning thinking low medium high",
  },
  {
    id: "session-metadata-auto-notes",
    section: "chat",
    label: "Auto summary for new chats",
    keywords: "session overview summary metadata notes automatic auto ai left off label",
  },
  {
    id: "session-metadata-instructions",
    section: "chat",
    label: "Notes instructions",
    keywords: "session overview summary metadata notes instructions prompt style ai reset default",
  },
  {
    id: "prompt-improve-enabled",
    section: "chat",
    label: "Improve prompt",
    keywords: "improve prompt rewrite sparkle composer draft ai helper clarify",
  },
  {
    id: "prompt-improve-model",
    section: "chat",
    label: "Improve prompt model",
    keywords: "improve prompt rewrite ai helper model",
  },
  {
    id: "prompt-improve-effort",
    section: "chat",
    label: "Improve prompt effort",
    keywords:
      "improve prompt rewrite ai helper effort reasoning thinking low medium high",
  },
  {
    id: "prompt-improve-instructions",
    section: "chat",
    label: "Improve prompt instructions",
    keywords: "improve prompt rewrite instructions style reset default",
  },
  {
    id: "resources-folder",
    section: "resources",
    label: "Resources folder",
    keywords: "resources library folder location path",
  },
  {
    id: "resources-sync",
    section: "resources",
    label: "Backup to GitHub",
    keywords: "resources github git backup sync push repository private",
  },
  {
    id: "resources-repo",
    section: "resources",
    label: "GitHub repository for Resources",
    keywords: "resources github repository remote url private backup",
  },
  {
    id: "resources-push-times",
    section: "resources",
    label: "Push times",
    keywords: "resources push schedule times daily sync",
  },
  {
    id: "resources-capture",
    section: "resources",
    label: "Save from any app",
    keywords: "resources clipboard shortcut hotkey ctrl alt l capture save",
  },
  {
    id: "resources-extension",
    section: "resources",
    label: "Chrome extension",
    keywords: "resources chrome browser extension save to hari right click pair code load unpacked",
  },
  {
    id: "resources-videos",
    section: "resources",
    label: "Save videos",
    keywords: "resources video download youtube vimeo instagram tiktok yt-dlp ffmpeg quality transcript offline",
  },
  {
    id: "resources-analysis",
    section: "resources",
    label: "AI analysis",
    keywords: "resources ai analysis analyse summary index indexing schedule idle model provider",
  },
  {
    id: "resources-analysis-when",
    section: "resources",
    label: "When AI analysis runs",
    keywords: "resources analysis schedule times idle quiet automatic background",
  },
  {
    id: "resources-analysis-new",
    section: "resources",
    label: "Analyse new items",
    keywords: "resources analysis new items automatic save",
  },
  {
    id: "resources-analysis-provider",
    section: "resources",
    label: "AI analysis provider and model",
    keywords: "resources analysis provider model harness claude codex",
  },
  {
    id: "resources-analysis-types",
    section: "resources",
    label: "Item types to analyse",
    keywords: "resources analysis types kinds filter",
  },
  {
    id: "prompt-reframe-instructions",
    section: "chat",
    label: "Reframe instructions",
    keywords: "reframe expert words terms vocabulary pstack instructions reset",
  },
  {
    id: "prompt-sharpen-instructions",
    section: "chat",
    label: "Sharpen instructions",
    keywords: "sharpen deeper professional pstack instructions reset",
  },
  {
    id: "prompt-autocomplete",
    section: "chat",
    label: "Autocomplete",
    keywords: "autocomplete ghost text suggestions tab complete typing history",
  },
  {
    id: "prompt-reply-suggestions",
    section: "chat",
    label: "Suggested replies",
    keywords: "suggested replies auto suggestions next message chips reply options go with your picks",
  },
  {
    id: "prompt-reply-suggestions-model",
    section: "chat",
    label: "Suggested replies model",
    keywords: "suggested replies auto suggestions model ai helper provider",
  },
  {
    id: "prompt-reply-suggestions-effort",
    section: "chat",
    label: "Suggestions effort",
    keywords: "suggested replies suggestions effort reasoning thinking extra high xhigh low",
  },
  {
    id: "prompt-improve-learn",
    section: "chat",
    label: "Learn how I write",
    keywords: "improve prompt memory learn edits profile glossary",
  },
  {
    id: "prompt-improve-rules",
    section: "chat",
    label: "Suggest AGENTS.md rules",
    keywords: "improve prompt rules agents.md repeated standing rules suggest",
  },
  {
    id: "prompt-improve-memory",
    section: "chat",
    label: "How I write",
    keywords:
      "improve prompt memory how i write profile glossary project terms clear forget",
  },
  {
    id: "composer-autocorrect",
    section: "chat",
    label: "Autocorrect",
    keywords: "spelling spell check autocorrect typo macos composer",
  },
  {
    id: "continue-mode",
    section: "chat",
    label: "Continue button (experimental)",
    keywords: "continue handoff new chat context card summary carry experimental",
  },
  {
    id: "composer-mascot",
    section: "chat",
    label: "Composer mascot",
    keywords: "runner animation coin fun",
  },
  {
    id: "format-on-save",
    section: "chat",
    label: "Format on save",
    keywords: "prettier quotes editor save format",
  },
  {
    id: "diff-view",
    section: "chat",
    label: "Diff view",
    keywords: "unified editor review changes working tree",
  },
  {
    id: "empty-session-games",
    section: "chat",
    label: "Empty session games",
    keywords: "pacman snake arcade grid fun",
  },
  {
    id: "agent-clis",
    section: "providers",
    label: "Agent CLIs",
    keywords:
      "codex opencode cursor grok pi omp fx hermes antigravity devin command code cmdc binary path",
  },
  {
    id: "provider-accounts",
    section: "providers",
    label: "Provider accounts",
    keywords:
      "account sign in login rename remove delete credentials profile usage limit quota exhausted",
  },
  {
    id: "show-remaining-usage",
    section: "providers",
    label: "Show remaining usage",
    keywords: "usage limit meter bar left used quota percent",
  },
  {
    id: "mask-emails",
    section: "providers",
    label: "Mask account emails",
    keywords: "email privacy blur hide screenshot account",
  },
  {
    id: "claude-hooks",
    section: "providers",
    label: "Claude Code hooks",
    keywords: "pretooluse settings.json block command notification",
  },
  {
    id: "claude-remote-control",
    section: "providers",
    label: "Default location for new chats",
    keywords: "local remote cloud control phone mobile claude codex new chats default",
  },
  {
    id: "idle-agents",
    section: "providers",
    label: "Keep idle agents ready",
    keywords: "memory ram cpu performance process warm park background",
  },
  {
    id: "project-notifications",
    section: "inbox",
    label: "Project notifications",
    keywords: "mute resume sounds banners reminders categories",
  },
  {
    id: "github",
    section: "inbox",
    label: "GitHub",
    keywords: "gh cli connect pull request sign in",
  },
  {
    id: "gitlab",
    section: "inbox",
    label: "GitLab",
    keywords: "token self-managed merge request connect",
  },
  {
    id: "azuredevops",
    section: "inbox",
    label: "ADO",
    keywords: "azure devops boards repos pull request pat organization connect",
  },
  {
    id: "jira",
    section: "inbox",
    label: "Jira",
    keywords: "atlassian cloud site email api token issues projects connect",
  },
  {
    id: "linear",
    section: "inbox",
    label: "Linear",
    keywords: "api key issues teams connect",
  },
  {
    id: "sidebar-inbox-tab",
    section: "inbox",
    label: "Show Inbox in the side panel",
    keywords: "sidebar tab github pull requests issues",
  },
  {
    id: "show-archived",
    section: "archive",
    label: "Show archived in the sidebar",
    keywords: "hidden conversations list",
  },
  {
    id: "process-monitor",
    section: "experimentation",
    label: "Process monitor",
    keywords: "CPU memory GPU resource manager processes stop idle",
  },
  {
    id: "interactive-idle",
    section: "experimentation",
    label: "Interactive idle shutdown",
    keywords: "Claude terminal parking resume minutes",
  },
  {
    id: "interactive-folder-trust",
    section: "experimentation",
    label: "Trust chat folders for Claude Interactive",
    keywords: "Claude trust folder dialog workspace project permission",
  },
  {
    id: "all-accounts-usage",
    section: "experimentation",
    label: "All accounts usage",
    keywords: "bottom bar footer usage limits every provider account claude codex quota",
  },
  {
    id: "compact-model-labels",
    section: "experimentation",
    label: "Compact model labels",
    keywords: "sidebar thread cards current running provider model",
  },
  {
    id: "gpu-terminal-rendering",
    section: "experimentation",
    label: "GPU terminal rendering",
    keywords: "webgl graphics hardware acceleration performance cpu xterm",
  },
  // Fork (L-443, L-463): look switches, one row each, in the section that shows them.
  // The slideshow switch is the Wallpaper mode row's "Slideshow" option.
  ...LOOK_EXPERIMENTS.filter(({ key }) => key !== "wallpaperSlideshow").map(({ key, label, placement }) => ({
    id: `fx-${key}`,
    section: placement === "experiment" ? ("experimentation" as const) : ("appearance" as const),
    label,
    keywords:
      placement === "wallpaper"
        ? "wallpaper slideshow folder look"
        : placement === "effects"
          ? "effect look light motion"
          : "look experiment",
  })),
  {
    id: "wallpaper-mode",
    section: "appearance",
    label: "Wallpaper mode",
    keywords: "wallpaper single slideshow folder video live",
  },
];

export type SettingsSearchResult = {
  section: SettingsSectionId;
  sectionLabel: string;
  /** Row to scroll to, or `null` when the whole section matched. */
  settingId: string | null;
  label: string;
};

/** Ranks a label/keyword pair against a lowercased needle; `null` means no match. */
function matchScore(
  needle: string,
  label: string,
  keywords?: string,
): number | null {
  const lower = label.toLowerCase();
  if (lower.startsWith(needle)) return 0;
  if (lower.includes(needle)) return 1;
  if (keywords?.toLowerCase().includes(needle)) return 2;
  return null;
}

const NO_HIDDEN_SETTINGS: ReadonlySet<string> = new Set();

/** Appearance rows that only one layout shows: the inset workspace drops the
 * tint and translucency controls, and only it has workspace themes and its
 * own glass switch. Fork (L-131): Windows keeps Sidebar opacity, which sets
 * how much of the Acrylic blur shows through the inset shell. */
export const INSET_LAYOUT_HIDDEN_SETTINGS: ReadonlySet<string> = new Set([
  "hue",
  "saturation",
  "dark-lightness",
  ...(IS_WIN ? [] : ["sidebar-opacity"]),
  "blur",
  "main-pane-glass",
]);
export const CLASSIC_LAYOUT_HIDDEN_SETTINGS: ReadonlySet<string> = new Set([
  "workspace-theme",
  "inset-glass",
]);

/** Individual settings first, then whole sections, so a row wins its own name. */
export function searchSettings(
  query: string,
  limit = 8,
  hidden: ReadonlySet<string> = NO_HIDDEN_SETTINGS,
): SettingsSearchResult[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const scored: { score: number; result: SettingsSearchResult }[] = [];

  for (const entry of SETTINGS_INDEX) {
    if (hidden.has(entry.id)) continue;
    const score = matchScore(needle, entry.label, entry.keywords);
    if (score == null) continue;
    scored.push({
      score,
      result: {
        section: entry.section,
        sectionLabel: settingsSectionLabel(entry.section),
        settingId: entry.id,
        label: entry.label,
      },
    });
  }

  for (const section of SETTINGS_SECTIONS) {
    const score = matchScore(
      needle,
      section.label,
      `${section.description} ${section.keywords ?? ""}`,
    );
    if (score == null) continue;
    scored.push({
      score: score + 0.5,
      result: {
        section: section.id,
        sectionLabel: section.label,
        settingId: null,
        label: section.label,
      },
    });
  }

  return scored
    .sort(
      (a, b) =>
        a.score - b.score || a.result.label.localeCompare(b.result.label),
    )
    .slice(0, limit)
    .map((item) => item.result);
}

export const SETTINGS_SECTION_DEFAULT: SettingsSectionId = "general";

export function isSettingsSectionId(
  value: unknown,
): value is SettingsSectionId {
  return SETTINGS_SECTIONS.some((section) => section.id === value);
}

export function settingsSectionLabel(id: SettingsSectionId): string {
  return (
    SETTINGS_SECTIONS.find((section) => section.id === id)?.label ?? "General"
  );
}

export function settingsSectionDescription(id: SettingsSectionId): string {
  return (
    SETTINGS_SECTIONS.find((section) => section.id === id)?.description ?? ""
  );
}

export function loadSettingsSection(): SettingsSectionId {
  try {
    const raw = localStorage.getItem(SECTION_KEY);
    return isSettingsSectionId(raw) ? raw : SETTINGS_SECTION_DEFAULT;
  } catch {
    return SETTINGS_SECTION_DEFAULT;
  }
}

export function saveSettingsSection(id: SettingsSectionId) {
  try {
    localStorage.setItem(SECTION_KEY, id);
  } catch {
    // private mode / quota
  }
}

const COMPOSER_RUNNER_KEY = "monocode.composerRunner";

const FOLLOW_UP_BEHAVIOR_KEY = "monocode.followUpBehavior";

const COMPOSER_EFFORT_VISIBLE_KEY = "monocode.composerEffortVisible";

const MODEL_CONTROLS_KEY = "monocode.modelControls";

const FILE_TAB_MODE_KEY = "monocode.fileTabMode";

const TAB_ANIMATIONS_ENABLED_KEY = "monocode.tabAnimationsEnabled";

const COLLAPSED_PROJECT_RAIL_MODE_KEY = "monocode.collapsedProjectRailMode";

export type FollowUpBehavior = "steer" | "queue";

export const FOLLOW_UP_BEHAVIOR_DEFAULT: FollowUpBehavior = "steer";

/** Fired on `window` when the follow-up behavior setting flips. */
export const FOLLOW_UP_BEHAVIOR_CHANGE_EVENT =
  "monocode:follow-up-behavior-change";

export function loadFollowUpBehavior(): FollowUpBehavior {
  try {
    const raw = localStorage.getItem(FOLLOW_UP_BEHAVIOR_KEY);
    return raw === "queue" || raw === "steer"
      ? raw
      : FOLLOW_UP_BEHAVIOR_DEFAULT;
  } catch {
    return FOLLOW_UP_BEHAVIOR_DEFAULT;
  }
}

export function saveFollowUpBehavior(value: FollowUpBehavior) {
  try {
    localStorage.setItem(FOLLOW_UP_BEHAVIOR_KEY, value);
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<FollowUpBehavior>(FOLLOW_UP_BEHAVIOR_CHANGE_EVENT, {
      detail: value,
    }),
  );
}

export function subscribeFollowUpBehavior(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(FOLLOW_UP_BEHAVIOR_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(FOLLOW_UP_BEHAVIOR_CHANGE_EVENT, onStoreChange);
}

export type FileTabMode = "pane" | "workspace";

export const FILE_TAB_MODE_DEFAULT: FileTabMode = "pane";

/** Choose whether an ordinary file joins the active pane or gets a top tab. */
export function loadFileTabMode(): FileTabMode {
  try {
    const raw = localStorage.getItem(FILE_TAB_MODE_KEY);
    return raw === "pane" || raw === "workspace" ? raw : FILE_TAB_MODE_DEFAULT;
  } catch {
    return FILE_TAB_MODE_DEFAULT;
  }
}

export function saveFileTabMode(value: FileTabMode) {
  try {
    localStorage.setItem(FILE_TAB_MODE_KEY, value);
  } catch {
    // private mode / quota
  }
}

export const TAB_ANIMATIONS_ENABLED_DEFAULT = false;

export function loadTabAnimationsEnabled(): boolean {
  return readFlag(TAB_ANIMATIONS_ENABLED_KEY) ?? TAB_ANIMATIONS_ENABLED_DEFAULT;
}

export function saveTabAnimationsEnabled(value: boolean) {
  writeFlag(TAB_ANIMATIONS_ENABLED_KEY, value);
}

export type CollapsedProjectRailMode = "compact" | "hidden";

export const COLLAPSED_PROJECT_RAIL_MODE_DEFAULT: CollapsedProjectRailMode =
  "compact";

export const COLLAPSED_PROJECT_RAIL_MODE_CHANGE_EVENT =
  "monocode:collapsed-project-rail-mode-change";

export function loadCollapsedProjectRailMode(): CollapsedProjectRailMode {
  try {
    const raw = localStorage.getItem(COLLAPSED_PROJECT_RAIL_MODE_KEY);
    return raw === "compact" || raw === "hidden"
      ? raw
      : COLLAPSED_PROJECT_RAIL_MODE_DEFAULT;
  } catch {
    return COLLAPSED_PROJECT_RAIL_MODE_DEFAULT;
  }
}

export function saveCollapsedProjectRailMode(value: CollapsedProjectRailMode) {
  try {
    localStorage.setItem(COLLAPSED_PROJECT_RAIL_MODE_KEY, value);
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<CollapsedProjectRailMode>(
      COLLAPSED_PROJECT_RAIL_MODE_CHANGE_EVENT,
      { detail: value },
    ),
  );
}

export function subscribeCollapsedProjectRailMode(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(
    COLLAPSED_PROJECT_RAIL_MODE_CHANGE_EVENT,
    onStoreChange,
  );
  return () =>
    window.removeEventListener(
      COLLAPSED_PROJECT_RAIL_MODE_CHANGE_EVENT,
      onStoreChange,
    );
}

export type ModelControls = "menu" | "beside";

export const MODEL_CONTROLS_DEFAULT: ModelControls = "menu";

/** Fired on `window` when the composer model controls setting flips. */
export const MODEL_CONTROLS_CHANGE_EVENT = "monocode:model-controls-change";

export function loadModelControls(): ModelControls {
  try {
    const raw = localStorage.getItem(MODEL_CONTROLS_KEY);
    if (raw === "menu" || raw === "beside") return raw;
    if (raw == null) {
      // Migrate the previous effort-control toggle: on means beside the picker.
      const legacy = localStorage.getItem(COMPOSER_EFFORT_VISIBLE_KEY);
      if (legacy === "1" || legacy === "true") return "beside";
    }
  } catch {
    // private mode / quota
  }
  return MODEL_CONTROLS_DEFAULT;
}

export function saveModelControls(value: ModelControls) {
  try {
    localStorage.setItem(MODEL_CONTROLS_KEY, value);
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<ModelControls>(MODEL_CONTROLS_CHANGE_EVENT, {
      detail: value,
    }),
  );
}

export function subscribeModelControls(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(MODEL_CONTROLS_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(MODEL_CONTROLS_CHANGE_EVENT, onStoreChange);
}

export const AI_HELPER_PROVIDERS = [
  "claude",
  "codex",
  "opencode",
  "antigravity-cli",
  "command-code",
] as const satisfies readonly HarnessId[];

export type AiHelperProvider = (typeof AI_HELPER_PROVIDERS)[number];

export type AiHelperTarget = {
  provider: AiHelperProvider;
  accountId?: string;
  model?: string;
};

export type AiHelperSettings =
  | { mode: "automatic" }
  | {
      mode: "custom";
      primary: AiHelperTarget;
      fallback: AiHelperTarget | null;
    };

const AI_HELPER_KEY = "monocode.aiHelper";

export const AI_HELPER_CHANGE_EVENT = "monocode:ai-helper-change";

const AUTOMATIC_AI_HELPER: AiHelperSettings = { mode: "automatic" };

function isAiHelperRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isAiHelperProvider(value: unknown): value is AiHelperProvider {
  return (
    typeof value === "string" &&
    AI_HELPER_PROVIDERS.some((candidate) => candidate === value)
  );
}

export function parseAiHelperTarget(value: unknown): AiHelperTarget | null {
  if (!isAiHelperRecord(value)) return null;
  const provider = value.provider;
  if (!isAiHelperProvider(provider)) return null;

  let accountId: string | undefined;
  if (Object.prototype.hasOwnProperty.call(value, "accountId")) {
    if (
      typeof value.accountId !== "string" ||
      value.accountId.trim().length === 0 ||
      value.accountId.length > 200 ||
      (provider !== "claude" && provider !== "codex")
    ) {
      return null;
    }
    accountId = value.accountId;
  }

  let model: string | undefined;
  if (Object.prototype.hasOwnProperty.call(value, "model")) {
    if (typeof value.model !== "string") return null;
    model = value.model.trim();
    if (!model || model.length > 200) return null;
  }

  return {
    provider,
    ...(accountId === undefined ? {} : { accountId }),
    ...(model === undefined ? {} : { model }),
  };
}

function sameAiHelperTarget(
  left: AiHelperTarget,
  right: AiHelperTarget,
): boolean {
  return (
    left.provider === right.provider &&
    (left.accountId ?? DEFAULT_PROVIDER_ACCOUNT_ID) ===
      (right.accountId ?? DEFAULT_PROVIDER_ACCOUNT_ID) &&
    left.model === right.model
  );
}

/** Validate the persisted helper preference before any provider is invoked. */
export function parseAiHelperSettings(raw: unknown): AiHelperSettings {
  if (!isAiHelperRecord(raw)) return AUTOMATIC_AI_HELPER;
  if (raw.mode === "automatic") return AUTOMATIC_AI_HELPER;
  if (raw.mode !== "custom") return AUTOMATIC_AI_HELPER;

  const primary = parseAiHelperTarget(raw.primary);
  if (!primary) return AUTOMATIC_AI_HELPER;

  const fallback = parseAiHelperTarget(raw.fallback);
  return {
    mode: "custom",
    primary,
    fallback:
      fallback && !sameAiHelperTarget(primary, fallback) ? fallback : null,
  };
}

export function loadAiHelperSettings(): AiHelperSettings {
  try {
    const raw = localStorage.getItem(AI_HELPER_KEY);
    if (raw == null) return AUTOMATIC_AI_HELPER;
    return parseAiHelperSettings(JSON.parse(raw));
  } catch {
    return AUTOMATIC_AI_HELPER;
  }
}

export function saveAiHelperSettings(next: AiHelperSettings): void {
  try {
    localStorage.setItem(AI_HELPER_KEY, JSON.stringify(next));
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<AiHelperSettings>(AI_HELPER_CHANGE_EVENT, { detail: next }),
  );
}

export function subscribeAiHelperSettings(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(AI_HELPER_CHANGE_EVENT, onStoreChange);
  return () => window.removeEventListener(AI_HELPER_CHANGE_EVENT, onStoreChange);
}

export const COMPOSER_RUNNER_DEFAULT = true;

/** Fired on `window` when the composer mascot setting flips. */
export const COMPOSER_RUNNER_CHANGE_EVENT = "monocode:composer-runner-change";

export function loadComposerRunner(): boolean {
  return readFlag(COMPOSER_RUNNER_KEY) ?? COMPOSER_RUNNER_DEFAULT;
}

export function saveComposerRunner(value: boolean) {
  writeFlag(COMPOSER_RUNNER_KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(COMPOSER_RUNNER_CHANGE_EVENT, { detail: value }),
  );
}

const NOTES_ENABLED_KEY = "monocode.notesEnabled";

export const NOTES_ENABLED_DEFAULT = true;

/** Fired on `window` when the Notes UI setting flips. */
export const NOTES_ENABLED_CHANGE_EVENT = "monocode:notes-enabled-change";

export function loadNotesEnabled(): boolean {
  return readFlag(NOTES_ENABLED_KEY) ?? NOTES_ENABLED_DEFAULT;
}

export function saveNotesEnabled(value: boolean) {
  writeFlag(NOTES_ENABLED_KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(NOTES_ENABLED_CHANGE_EVENT, { detail: value }),
  );
}

export function subscribeNotesEnabled(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(NOTES_ENABLED_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(NOTES_ENABLED_CHANGE_EVENT, onStoreChange);
}

const LEARN_ENABLED_KEY = "monocode.learnEnabled";

/** Fork (L-565): Learn is off until someone turns it on. */
export const LEARN_ENABLED_DEFAULT = false;

/** Fired on `window` when the Learn setting flips. */
export const LEARN_ENABLED_CHANGE_EVENT = "monocode:learn-enabled-change";

export function loadLearnEnabled(): boolean {
  return readFlag(LEARN_ENABLED_KEY) ?? LEARN_ENABLED_DEFAULT;
}

export function saveLearnEnabled(value: boolean): void {
  writeFlag(LEARN_ENABLED_KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(LEARN_ENABLED_CHANGE_EVENT, { detail: value }),
  );
}

export function subscribeLearnEnabled(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(LEARN_ENABLED_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(LEARN_ENABLED_CHANGE_EVENT, onStoreChange);
}

const MONOS_ENABLED_KEY = "monocode.monosEnabled";

export const MONOS_ENABLED_DEFAULT = true;

/** Fired on `window` when monos are shown or hidden. */
export const MONOS_ENABLED_CHANGE_EVENT = "monocode:monos-enabled-change";

/** Whether monos show in the title bar at all, across every project. */
export function loadMonosEnabled(): boolean {
  return readFlag(MONOS_ENABLED_KEY) ?? MONOS_ENABLED_DEFAULT;
}

export function saveMonosEnabled(value: boolean) {
  writeFlag(MONOS_ENABLED_KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(MONOS_ENABLED_CHANGE_EVENT, { detail: value }),
  );
}

export function subscribeMonosEnabled(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(MONOS_ENABLED_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(MONOS_ENABLED_CHANGE_EVENT, onStoreChange);
}

const MONO_MENU_BAR_KEY = "monocode.monoMenuBarIcon";

/** Fired on `window` when the menu bar icon is shown or hidden. */
export const MONO_MENU_BAR_CHANGE_EVENT = "monocode:mono-menu-bar-change";

export function loadMonoMenuBarIcon(): boolean {
  return readFlag(MONO_MENU_BAR_KEY) ?? true;
}

export function saveMonoMenuBarIcon(value: boolean) {
  writeFlag(MONO_MENU_BAR_KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MONO_MENU_BAR_CHANGE_EVENT));
}

export function subscribeMonoMenuBarIcon(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(MONO_MENU_BAR_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(MONO_MENU_BAR_CHANGE_EVENT, onStoreChange);
}

const QUICK_COMPOSER_ENABLED_KEY = "monocode.quickComposerEnabled";
const QUICK_COMPOSER_SHORTCUT_KEY = "monocode.quickComposerShortcut";

export const QUICK_COMPOSER_ENABLED_DEFAULT = true;

export function loadQuickComposerEnabled(): boolean {
  return readFlag(QUICK_COMPOSER_ENABLED_KEY) ?? QUICK_COMPOSER_ENABLED_DEFAULT;
}

export function saveQuickComposerEnabled(value: boolean) {
  writeFlag(QUICK_COMPOSER_ENABLED_KEY, value);
}

export function loadQuickComposerShortcut(): string {
  try {
    const value = localStorage.getItem(QUICK_COMPOSER_SHORTCUT_KEY);
    return value && isGlobalShortcut(value)
      ? value
      : QUICK_COMPOSER_DEFAULT_SHORTCUT;
  } catch {
    return QUICK_COMPOSER_DEFAULT_SHORTCUT;
  }
}

export function saveQuickComposerShortcut(value: string) {
  if (!isGlobalShortcut(value)) return;
  // Same conflict rules as every other row, so the separately stored Quick
  // Composer chord cannot claim a combination another command already owns.
  const shortcut = validateKeybindingShortcut(QUICK_COMPOSER_COMMAND, value);
  try {
    localStorage.setItem(QUICK_COMPOSER_SHORTCUT_KEY, shortcut);
  } catch {
    // private mode / quota
  }
}

const SHARE_BAR_ENABLED_KEY = "monocode.shareBarEnabled";
const SHARE_BAR_SHORTCUT_KEY = "monocode.shareBarShortcut";
/** Fork (L-320): the Share bar's row in Shortcuts. */
export const SHARE_BAR_COMMAND = "App: Share Bar";
/** Ctrl+Alt+H, in the spelling tauri-plugin-global-shortcut accepts. */
export const SHARE_BAR_DEFAULT_SHORTCUT = "Control+Option+KeyH";

export function loadShareBarEnabled(): boolean {
  return readFlag(SHARE_BAR_ENABLED_KEY) ?? true;
}

export function saveShareBarEnabled(value: boolean): void {
  writeFlag(SHARE_BAR_ENABLED_KEY, value);
}

export function loadShareBarShortcut(): string {
  try {
    const value = localStorage.getItem(SHARE_BAR_SHORTCUT_KEY);
    return value && isGlobalShortcut(value) ? value : SHARE_BAR_DEFAULT_SHORTCUT;
  } catch {
    return SHARE_BAR_DEFAULT_SHORTCUT;
  }
}

/** @throws when another command already owns the chord. */
export function saveShareBarShortcut(value: string): void {
  if (!isGlobalShortcut(value)) return;
  const shortcut = validateKeybindingShortcut(SHARE_BAR_COMMAND, value);
  try {
    localStorage.setItem(SHARE_BAR_SHORTCUT_KEY, shortcut);
  } catch {
    // private mode / quota
  }
}

/**
 * Fork (L-536): Save to Resources from any app. Its chord and on/off live in
 * the Resources settings; Keybindings shows and edits them.
 */
export const RESOURCES_CAPTURE_COMMAND = "App: Save to Resources";
/** Fork (L-536): opens the Resources picker in the focused composer. */
export const RESOURCES_ATTACH_COMMAND = "Composer: Attach Resource";

const LIVE_AGENTS_ENABLED_KEY = "monocode.liveAgentsEnabled";

export const LIVE_AGENTS_ENABLED_DEFAULT = true;

/** Fired on `window` when the working-agents rail card setting flips. */
export const LIVE_AGENTS_ENABLED_CHANGE_EVENT =
  "monocode:live-agents-enabled-change";

export function loadLiveAgentsEnabled(): boolean {
  return readFlag(LIVE_AGENTS_ENABLED_KEY) ?? LIVE_AGENTS_ENABLED_DEFAULT;
}

export function saveLiveAgentsEnabled(value: boolean) {
  writeFlag(LIVE_AGENTS_ENABLED_KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(LIVE_AGENTS_ENABLED_CHANGE_EVENT, {
      detail: value,
    }),
  );
}

export function subscribeLiveAgentsEnabled(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(LIVE_AGENTS_ENABLED_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(LIVE_AGENTS_ENABLED_CHANGE_EVENT, onStoreChange);
}

// Session Manager is off the sidebar by default; the View menu keeps it
// (fork, L-193).
const SESSION_MANAGER_SIDEBAR_KEY = "monocode.sessionManagerInSidebar";

export const SESSION_MANAGER_SIDEBAR_DEFAULT = false;

const SESSION_MANAGER_SIDEBAR_CHANGE_EVENT =
  "monocode:session-manager-sidebar-change";

export function loadSessionManagerInSidebar(): boolean {
  return readFlag(SESSION_MANAGER_SIDEBAR_KEY) ?? SESSION_MANAGER_SIDEBAR_DEFAULT;
}

export function saveSessionManagerInSidebar(value: boolean) {
  writeFlag(SESSION_MANAGER_SIDEBAR_KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SESSION_MANAGER_SIDEBAR_CHANGE_EVENT));
}

export function subscribeSessionManagerInSidebar(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(SESSION_MANAGER_SIDEBAR_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(SESSION_MANAGER_SIDEBAR_CHANGE_EVENT, onStoreChange);
}

const CLOSE_TO_TRAY_KEY = "monocode.closeToTray";

export const CLOSE_TO_TRAY_DEFAULT = true;

export function loadCloseToTray(): boolean {
  // Close to tray is Windows-only: nowhere else installs a tray icon.
  if (!IS_WIN) return false;
  return readFlag(CLOSE_TO_TRAY_KEY) ?? CLOSE_TO_TRAY_DEFAULT;
}

export function saveCloseToTray(value: boolean) {
  writeFlag(CLOSE_TO_TRAY_KEY, value);
}

const CHECK_PROVIDERS_ON_STARTUP_KEY = "monocode.checkProvidersOnStartup";

export const CHECK_PROVIDERS_ON_STARTUP_DEFAULT = true;

export function loadCheckProvidersOnStartup(): boolean {
  return readFlag(CHECK_PROVIDERS_ON_STARTUP_KEY) ?? CHECK_PROVIDERS_ON_STARTUP_DEFAULT;
}

export function saveCheckProvidersOnStartup(value: boolean) {
  writeFlag(CHECK_PROVIDERS_ON_STARTUP_KEY, value);
}

const GRID_ARCADE_ENABLED_KEY = "monocode.gridArcadeEnabled";

export const GRID_ARCADE_ENABLED_DEFAULT = true;

/** Fired on `window` when the empty-session games setting flips. */
export const GRID_ARCADE_ENABLED_CHANGE_EVENT =
  "monocode:grid-arcade-enabled-change";

export function loadGridArcadeEnabled(): boolean {
  return readFlag(GRID_ARCADE_ENABLED_KEY) ?? GRID_ARCADE_ENABLED_DEFAULT;
}

export function saveGridArcadeEnabled(value: boolean) {
  writeFlag(GRID_ARCADE_ENABLED_KEY, value);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(GRID_ARCADE_ENABLED_CHANGE_EVENT, {
      detail: value,
    }),
  );
}

export function subscribeGridArcadeEnabled(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(GRID_ARCADE_ENABLED_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(GRID_ARCADE_ENABLED_CHANGE_EVENT, onStoreChange);
}

const DIFF_VIEWER_KEY = "monocode.diffViewer";

export type DiffViewer = "editor" | "unified";

export const DIFF_VIEWER_DEFAULT: DiffViewer = "editor";

/** Fired on `window` when the working-tree diff layout flips. */
export const DIFF_VIEWER_CHANGE_EVENT = "monocode:diff-viewer-change";

function isDiffViewer(value: unknown): value is DiffViewer {
  return value === "editor" || value === "unified";
}

export function loadDiffViewer(): DiffViewer {
  try {
    const raw = localStorage.getItem(DIFF_VIEWER_KEY);
    return isDiffViewer(raw) ? raw : DIFF_VIEWER_DEFAULT;
  } catch {
    return DIFF_VIEWER_DEFAULT;
  }
}

export function saveDiffViewer(value: DiffViewer) {
  const next = isDiffViewer(value) ? value : DIFF_VIEWER_DEFAULT;
  try {
    localStorage.setItem(DIFF_VIEWER_KEY, next);
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<DiffViewer>(DIFF_VIEWER_CHANGE_EVENT, { detail: next }),
  );
}

export function subscribeDiffViewer(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(DIFF_VIEWER_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(DIFF_VIEWER_CHANGE_EVENT, onStoreChange);
}

const FORMAT_ON_SAVE_KEY = "monocode.formatOnSave";

export const FORMAT_ON_SAVE_DEFAULT = true;

export function loadFormatOnSave(): boolean {
  return readFlag(FORMAT_ON_SAVE_KEY) ?? FORMAT_ON_SAVE_DEFAULT;
}

export function saveFormatOnSave(value: boolean) {
  writeFlag(FORMAT_ON_SAVE_KEY, value);
}

const AUTOSAVE_KEY = "monocode.autosave";
const AUTOSAVE_CHANGE_EVENT = "monocode:autosave-change";

export const AUTOSAVE_DEFAULT = false;

export function loadAutosave(): boolean {
  return readFlag(AUTOSAVE_KEY) ?? AUTOSAVE_DEFAULT;
}

export function saveAutosave(value: boolean): boolean {
  writeFlag(AUTOSAVE_KEY, value);
  const saved = loadAutosave();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AUTOSAVE_CHANGE_EVENT));
  }
  return saved;
}

export function subscribeAutosave(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === AUTOSAVE_KEY) onStoreChange();
  };
  window.addEventListener(AUTOSAVE_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(AUTOSAVE_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

const CLAUDE_HOOKS_KEY = "monocode.claudeHooks";

export const CLAUDE_HOOKS_DEFAULT = true;

export function loadClaudeHooks(): boolean {
  return readFlag(CLAUDE_HOOKS_KEY) ?? CLAUDE_HOOKS_DEFAULT;
}

export function saveClaudeHooks(value: boolean) {
  writeFlag(CLAUDE_HOOKS_KEY, value);
}

const CLAUDE_REMOTE_CONTROL_DEFAULT_KEY =
  "monocode.claudeRemoteControlDefault";
const CLAUDE_REMOTE_CONTROL_SESSIONS_KEY =
  "monocode.claudeRemoteControlSessions";

export type NewChatExecution = "local" | "remote" | "cloud";
const NEW_CHAT_EXECUTION_KEY = "monocode.newChatExecution";

export function loadNewChatExecution(): NewChatExecution {
  try {
    const value = localStorage.getItem(NEW_CHAT_EXECUTION_KEY);
    if (value === "local" || value === "remote" || value === "cloud") return value;
  } catch {
    // Fall back to the previous preference when storage is unavailable.
  }
  return readFlag(CLAUDE_REMOTE_CONTROL_DEFAULT_KEY) ? "remote" : "local";
}

export function saveNewChatExecution(value: NewChatExecution): void {
  try {
    localStorage.setItem(NEW_CHAT_EXECUTION_KEY, value);
  } catch {
    // Private mode / quota.
  }
}

/** Remote is available only for Claude; Cloud only for eligible provider chats. */
export function newChatExecutionFor(harness: HarnessId): NewChatExecution {
  const value = loadNewChatExecution();
  if (value === "remote" && harness !== "claude") return "local";
  if (value === "cloud" && harness !== "claude" && harness !== "codex") return "local";
  return value;
}

export function loadClaudeRemoteControlDefault(): boolean {
  return loadNewChatExecution() === "remote";
}

export function saveClaudeRemoteControlDefault(value: boolean): void {
  writeFlag(CLAUDE_REMOTE_CONTROL_DEFAULT_KEY, value);
  saveNewChatExecution(value ? "remote" : "local");
}

const REMOTE_CONTROL_CHOICES_KEY = "monocode.claudeRemoteControlChoices";

export function loadRemoteControlChoices(): Set<string> {
  return new Set([...loadRemoteControlIds(REMOTE_CONTROL_CHOICES_KEY), ...loadRemoteControlSessions()]);
}

export function saveRemoteControlChoices(ids: Iterable<string>): void {
  saveRemoteControlIds(ids, REMOTE_CONTROL_CHOICES_KEY);
}

export function loadRemoteControlSessions(): Set<string> {
  return loadRemoteControlIds(CLAUDE_REMOTE_CONTROL_SESSIONS_KEY);
}

function loadRemoteControlIds(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter(
        (value): value is string =>
          typeof value === "string" && value.trim().length > 0,
      ).map((value) => value.trim()),
    );
  } catch {
    return new Set();
  }
}

export function saveRemoteControlSessions(ids: Iterable<string>): void {
  saveRemoteControlIds(ids, CLAUDE_REMOTE_CONTROL_SESSIONS_KEY);
}

function saveRemoteControlIds(ids: Iterable<string>, key: string): void {
  try {
    const normalized = [...new Set(
      [...ids].map((id) => id.trim()).filter(Boolean),
    )].sort();
    localStorage.setItem(
      key,
      JSON.stringify(normalized),
    );
  } catch {
    // Keep the live setting usable if local storage is unavailable.
  }
}

const DETAILED_CONTEXT_KEY = "monocode.detailedContext";

export const DETAILED_CONTEXT_DEFAULT = false;

/** Fired on `window` when the detailed-context setting flips. */
export const DETAILED_CONTEXT_CHANGE_EVENT =
  "monocode:detailed-context-change";

export function loadDetailedContext(): boolean {
  try {
    const raw = localStorage.getItem(DETAILED_CONTEXT_KEY);
    if (raw == null) return DETAILED_CONTEXT_DEFAULT;
    return raw === "1" || raw === "true";
  } catch {
    return DETAILED_CONTEXT_DEFAULT;
  }
}

export function saveDetailedContext(value: boolean): void {
  try {
    localStorage.setItem(DETAILED_CONTEXT_KEY, value ? "1" : "0");
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(DETAILED_CONTEXT_CHANGE_EVENT, { detail: value }),
  );
}

export function subscribeDetailedContext(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(DETAILED_CONTEXT_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(DETAILED_CONTEXT_CHANGE_EVENT, onStoreChange);
}

const REMAINING_QUOTA_KEY = "monocode.remainingQuota";

export const REMAINING_QUOTA_DEFAULT = false;

/** Fired on `window` when the remaining-quota presentation setting flips. */
export const REMAINING_QUOTA_CHANGE_EVENT =
  "monocode:remaining-quota-change";

export function loadRemainingQuota(): boolean {
  try {
    const raw = localStorage.getItem(REMAINING_QUOTA_KEY);
    if (raw == null) return REMAINING_QUOTA_DEFAULT;
    return raw === "1" || raw === "true";
  } catch {
    return REMAINING_QUOTA_DEFAULT;
  }
}

export function saveRemainingQuota(value: boolean): void {
  try {
    localStorage.setItem(REMAINING_QUOTA_KEY, value ? "1" : "0");
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(REMAINING_QUOTA_CHANGE_EVENT, { detail: value }),
  );
}

export function subscribeRemainingQuota(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(REMAINING_QUOTA_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(REMAINING_QUOTA_CHANGE_EVENT, onStoreChange);
}

const ALL_ACCOUNTS_USAGE_KEY = "monocode.allAccountsUsage";

export const ALL_ACCOUNTS_USAGE_DEFAULT = false;

/** Fired on `window` when the all-accounts usage footer setting flips. */
export const ALL_ACCOUNTS_USAGE_CHANGE_EVENT =
  "monocode:all-accounts-usage-change";

export function loadAllAccountsUsage(): boolean {
  try {
    const raw = localStorage.getItem(ALL_ACCOUNTS_USAGE_KEY);
    if (raw == null) return ALL_ACCOUNTS_USAGE_DEFAULT;
    return raw === "1" || raw === "true";
  } catch {
    return ALL_ACCOUNTS_USAGE_DEFAULT;
  }
}

export function saveAllAccountsUsage(value: boolean): void {
  try {
    localStorage.setItem(ALL_ACCOUNTS_USAGE_KEY, value ? "1" : "0");
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(ALL_ACCOUNTS_USAGE_CHANGE_EVENT, {
      detail: value,
    }),
  );
}

export function subscribeAllAccountsUsage(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(ALL_ACCOUNTS_USAGE_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(ALL_ACCOUNTS_USAGE_CHANGE_EVENT, onStoreChange);
}

const COMPACT_MODEL_LABELS_KEY = "monocode.compactModelLabels";

export const COMPACT_MODEL_LABELS_DEFAULT = false;

export const COMPACT_MODEL_LABELS_CHANGE_EVENT =
  "monocode:compact-model-labels-change";

export function loadCompactModelLabels(): boolean {
  try {
    const raw = localStorage.getItem(COMPACT_MODEL_LABELS_KEY);
    if (raw == null) return COMPACT_MODEL_LABELS_DEFAULT;
    return raw === "1" || raw === "true";
  } catch {
    return COMPACT_MODEL_LABELS_DEFAULT;
  }
}

export function saveCompactModelLabels(value: boolean): void {
  try {
    localStorage.setItem(COMPACT_MODEL_LABELS_KEY, value ? "1" : "0");
  } catch {
    // private mode / quota
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<boolean>(COMPACT_MODEL_LABELS_CHANGE_EVENT, {
      detail: value,
    }),
  );
}

export function subscribeCompactModelLabels(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === COMPACT_MODEL_LABELS_KEY) onStoreChange();
  };
  window.addEventListener(COMPACT_MODEL_LABELS_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(
      COMPACT_MODEL_LABELS_CHANGE_EVENT,
      onStoreChange,
    );
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * A boolean stored as "1"/"0" under `key`, with a same-window change event
 * and cross-window `storage` events, for `useSyncExternalStore`.
 */
function storedToggle(
  key: string,
  fallback: boolean,
  changeEvent: string,
): {
  load: () => boolean;
  save: (value: boolean) => void;
  subscribe: (onStoreChange: () => void) => () => void;
} {
  return {
    load: () => {
      try {
        const raw = localStorage.getItem(key);
        if (raw == null) return fallback;
        return raw === "1" || raw === "true";
      } catch {
        return fallback;
      }
    },
    save: (value) => {
      try {
        localStorage.setItem(key, value ? "1" : "0");
      } catch {
        // private mode / quota
      }
      if (typeof window === "undefined") return;
      window.dispatchEvent(new CustomEvent<boolean>(changeEvent, { detail: value }));
    },
    subscribe: (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      const onStorage = (event: StorageEvent): void => {
        if (event.key === key) onStoreChange();
      };
      window.addEventListener(changeEvent, onStoreChange);
      window.addEventListener("storage", onStorage);
      return () => {
        window.removeEventListener(changeEvent, onStoreChange);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}

/** Like `storedToggle`, for a setting with a fixed list of string choices. */
function storedChoice<T extends string>(
  key: string,
  choices: readonly T[],
  fallback: T,
  changeEvent: string,
): {
  load: () => T;
  save: (value: T) => void;
  subscribe: (onStoreChange: () => void) => () => void;
} {
  const isChoice = (value: string | null): value is T =>
    value !== null && (choices as readonly string[]).includes(value);
  return {
    load: () => {
      try {
        const raw = localStorage.getItem(key);
        return isChoice(raw) ? raw : fallback;
      } catch {
        return fallback;
      }
    },
    save: (value) => {
      try {
        localStorage.setItem(key, value);
      } catch {
        // private mode / quota
      }
      if (typeof window === "undefined") return;
      window.dispatchEvent(new CustomEvent<T>(changeEvent, { detail: value }));
    },
    subscribe: (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      const onStorage = (event: StorageEvent): void => {
        if (event.key === key) onStoreChange();
      };
      window.addEventListener(changeEvent, onStoreChange);
      window.addEventListener("storage", onStorage);
      return () => {
        window.removeEventListener(changeEvent, onStoreChange);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}

/**
 * How the focused pane is outlined in workspace splits and Focus mode (L-184),
 * Settings → Appearance. `static` is the accent border from L-137/L-144;
 * `status` a ring showing the chat's state (working, waiting on you, error,
 * done), with a thin edge on other panes. A stored `gradient` (an option for
 * one build) reads as `static`.
 */
export const ACTIVE_PANE_STYLES = ["static", "status"] as const;
export type ActivePaneStyle = (typeof ACTIVE_PANE_STYLES)[number];

const activePaneStyleSetting = storedChoice<ActivePaneStyle>(
  "monocode.activePaneStyle",
  ACTIVE_PANE_STYLES,
  "static",
  "monocode:active-pane-style-change",
);
export const loadActivePaneStyle = activePaneStyleSetting.load;
export const saveActivePaneStyle = activePaneStyleSetting.save;
export const subscribeActivePaneStyle = activePaneStyleSetting.subscribe;

/**
 * Fades panes other than the focused one (L-184), with any pane style. Off by
 * default; hovering a dimmed pane brings it back to full strength.
 */
export const INACTIVE_PANE_DIMS = ["off", "subtle", "strong"] as const;
export type InactivePaneDim = (typeof INACTIVE_PANE_DIMS)[number];

const inactivePaneDimSetting = storedChoice<InactivePaneDim>(
  "monocode.inactivePaneDim",
  INACTIVE_PANE_DIMS,
  "off",
  "monocode:inactive-pane-dim-change",
);
export const loadInactivePaneDim = inactivePaneDimSetting.load;
export const saveInactivePaneDim = inactivePaneDimSetting.save;
export const subscribeInactivePaneDim = inactivePaneDimSetting.subscribe;

/**
 * Session metadata (L-181), Settings → General: a chat's label replaces its
 * title on cards and tabs. On by default; chats without a label are unchanged.
 */
const sessionLabelsSetting = storedToggle(
  "monocode.sessionLabels",
  true,
  "monocode:session-labels-change",
);
export const loadSessionLabels = sessionLabelsSetting.load;
export const saveSessionLabels = sessionLabelsSetting.save;
export const subscribeSessionLabels = sessionLabelsSetting.subscribe;

/**
 * Session metadata (L-181): hovering a chat card or tab shows its label and
 * notes instead of the usual details. On by default; chats without metadata
 * keep the usual hover.
 */
const sessionMetadataHoverSetting = storedToggle(
  "monocode.sessionMetadataHover",
  true,
  "monocode:session-metadata-hover-change",
);
export const loadSessionMetadataHover = sessionMetadataHoverSetting.load;
export const saveSessionMetadataHover = sessionMetadataHoverSetting.save;
export const subscribeSessionMetadataHover = sessionMetadataHoverSetting.subscribe;

/**
 * Coming back to a chat (fork, L-192; replaces the L-185 idle cover): a chat
 * with a Summary that was off screen for this many minutes opens with the
 * Session overview on Summary.
 */
export const SESSION_OVERVIEW_RETURN_CHOICES = ["off", "2", "5", "10", "15", "30"] as const;
export type SessionOverviewReturnChoice = (typeof SESSION_OVERVIEW_RETURN_CHOICES)[number];

const sessionOverviewReturnSetting = storedChoice<SessionOverviewReturnChoice>(
  "monocode.sessionOverviewReturn",
  SESSION_OVERVIEW_RETURN_CHOICES,
  // Off by default (fork, L-232): the overview opens only when you open it.
  "off",
  "monocode:session-overview-return-change",
);
export const loadSessionOverviewReturn = sessionOverviewReturnSetting.load;
export const saveSessionOverviewReturn = sessionOverviewReturnSetting.save;
export const subscribeSessionOverviewReturn = sessionOverviewReturnSetting.subscribe;

/** The time away in ms for a choice, or null when off. */
export function sessionOverviewReturnMs(choice: SessionOverviewReturnChoice): number | null {
  return choice === "off" ? null : Number(choice) * 60_000;
}

const GPU_TERMINAL_RENDERING_KEY = "monocode.gpuTerminalRendering";
const GPU_TERMINAL_RENDERING_EVENT = "monocode:gpu-terminal-rendering-change";

/** Off by default: WebGL terminals are experimental (fork, L-99). */
export function loadGpuTerminalRendering(): boolean {
  try {
    return localStorage.getItem(GPU_TERMINAL_RENDERING_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveGpuTerminalRendering(value: boolean): void {
  try {
    localStorage.setItem(GPU_TERMINAL_RENDERING_KEY, value ? "1" : "0");
  } catch {
    // private mode / quota
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(GPU_TERMINAL_RENDERING_EVENT));
}

export function subscribeGpuTerminalRendering(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === GPU_TERMINAL_RENDERING_KEY) onStoreChange();
  };
  window.addEventListener(GPU_TERMINAL_RENDERING_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(GPU_TERMINAL_RENDERING_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

const IDLE_AGENT_LIMIT_KEY = "monocode.idleAgentLimit";

/** How many finished conversations keep their agent CLI warm. */
export const IDLE_AGENT_LIMITS = [0, 1, 2, 3, 5] as const;
export type IdleAgentLimit = (typeof IDLE_AGENT_LIMITS)[number];
export const IDLE_AGENT_LIMIT_DEFAULT: IdleAgentLimit = 3;

export function loadIdleAgentLimit(): IdleAgentLimit {
  try {
    const raw = Number(localStorage.getItem(IDLE_AGENT_LIMIT_KEY) ?? NaN);
    return (
      IDLE_AGENT_LIMITS.find((limit) => limit === raw) ??
      IDLE_AGENT_LIMIT_DEFAULT
    );
  } catch {
    return IDLE_AGENT_LIMIT_DEFAULT;
  }
}

export function saveIdleAgentLimit(value: IdleAgentLimit) {
  try {
    localStorage.setItem(IDLE_AGENT_LIMIT_KEY, String(value));
  } catch {
    // private mode / quota
  }
}

const CTRL = IS_MAC ? "⌃" : "Ctrl+";

const PROCESS_MONITOR_KEY = "monocode.processMonitor";
const PROCESS_MONITOR_EVENT = "monocode:process-monitor-change";
export function loadProcessMonitor(): boolean {
  try {
    return localStorage.getItem(PROCESS_MONITOR_KEY) === "1";
  } catch {
    return false;
  }
}
export function saveProcessMonitor(value: boolean): void {
  try {
    localStorage.setItem(PROCESS_MONITOR_KEY, value ? "1" : "0");
  } catch {
    /* unavailable storage */
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(PROCESS_MONITOR_EVENT));
}
export function subscribeProcessMonitor(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const storage = (event: StorageEvent): void => {
    if (event.key === PROCESS_MONITOR_KEY) onChange();
  };
  window.addEventListener(PROCESS_MONITOR_EVENT, onChange);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(PROCESS_MONITOR_EVENT, onChange);
    window.removeEventListener("storage", storage);
  };
}
export {
  loadInteractiveFolderTrust,
  loadInteractiveIdleMinutes,
  saveInteractiveFolderTrust,
  saveInteractiveIdleMinutes,
} from "./interactiveIdleSettings";

/** Shows or hides the in-window menu bar (Windows and Linux only). */
export const MENU_BAR_TOGGLE_COMMAND = "View: Toggle Menu Bar";

/** Shows the FPS and hover-glide diagnostics overlay. */
export const PERF_OVERLAY_COMMAND = "View: Toggle Performance Overlay";

export type KeybindingRow = {
  command: string;
  keys: string;
  when: string;
  fixed?: true;
};

/**
 * Mirrors the bindings we actually handle: the native menu accelerators in
 * `src-tauri/src/menu.rs`, `tabCommand`, the window key handler in App, and
 * focused surface handlers such as the draft composer workspace toggle.
 */
export const KEYBINDINGS: KeybindingRow[] = [
  { command: "App: Settings", keys: `${MOD},`, when: "Always" },
  { command: "App: Search", keys: `${MOD}K`, when: "Always" },
  { command: "App: Go to File", keys: `${MOD}P`, when: "Always" },
  { command: "App: Command Palette", keys: `${MOD}${SHIFT}P`, when: "Always" },
  { command: "App: Find in Files", keys: `${MOD}${SHIFT}F`, when: "Always" },
  { command: "App: Open Project", keys: `${MOD}O`, when: "Always" },
  { command: "App: New Window", keys: `${MOD}${SHIFT}N`, when: "Always" },
  ...(IS_MAC || IS_WIN
    ? [
        {
          command: "App: Quick Composer",
          keys: `${MOD}${SHIFT}Space`,
          when: "Anywhere",
        },
      ]
    : []),
  // Fork (L-320): the floating Share bar (Windows only).
  ...(IS_WIN
    ? [{ command: SHARE_BAR_COMMAND, keys: `${MOD}${ALT}H`, when: "Anywhere" }]
    : []),
  // Fork (L-536): save the clipboard to Resources (Windows and macOS).
  ...(IS_MAC || IS_WIN
    ? [
        {
          command: RESOURCES_CAPTURE_COMMAND,
          keys: `${MOD}${ALT}L`,
          when: "Anywhere",
        },
      ]
    : []),
  { command: "App: Toggle Sidebar", keys: `${MOD}B`, when: "Always" },
  {
    command: "App: Toggle Session Sidebar",
    keys: `${MOD}${SHIFT}B`,
    when: "Always",
  },
  { command: "App: Switch Model", keys: `${MOD}.`, when: "Always" },
  { command: "App: Toggle Focus", keys: `${MOD}${SHIFT}E`, when: "Always" },
  { command: "App: Zen Mode", keys: `${MOD}${ALT}Z`, when: "Always" },
  {
    command: "App: Toggle Session Panel",
    keys: `${MOD}${SHIFT}O`,
    when: "Chat open",
  },
  {
    command: "App: Toggle Browser Panel",
    keys: `${MOD}${SHIFT}U`,
    when: "Chat open",
  },
  { command: "App: Toggle Mono", keys: `${MOD}I`, when: "Project with a mono" },
  {
    command: "Composer: Toggle Workspace",
    keys: `${MOD}${SHIFT}G`,
    when: "Draft session composer",
  },
  // Fork (L-252): ✨ rewrite of the draft by the AI helper.
  {
    command: "Composer: Improve Prompt",
    keys: `${MOD}${ALT}I`,
    when: "Composer",
  },
  // Fork (L-527): Reframe and Sharpen from the ✨ menu.
  {
    command: "Composer: Reframe Prompt",
    keys: `${MOD}${ALT}R`,
    when: "Composer",
  },
  {
    command: "Composer: Sharpen Prompt",
    keys: `${MOD}${ALT}S`,
    when: "Composer",
  },
  // Fork (L-536): the Resources picker, like the paperclip menu's entry.
  {
    command: RESOURCES_ATTACH_COMMAND,
    keys: `${MOD}${ALT}E`,
    when: "Composer",
  },
  { command: "View: Reload", keys: `${MOD}${SHIFT}R`, when: "Always" },
  {
    command: PERF_OVERLAY_COMMAND,
    keys: `${MOD}${ALT}${SHIFT}P`,
    when: "Always",
  },
  ...(IS_MAC
    ? []
    : [{ command: MENU_BAR_TOGGLE_COMMAND, keys: `${ALT}O`, when: "Always" }]),
  { command: "View: Zoom In", keys: `${MOD}+`, when: "Always" },
  { command: "View: Zoom Out", keys: `${MOD}-`, when: "Always" },
  { command: "View: Reset Zoom", keys: `${MOD}0`, when: "Always" },
  { command: "Tab: New", keys: `${MOD}T`, when: "Always" },
  { command: "Tab: Close Others", keys: `${MOD}${ALT}T`, when: "Always" },
  { command: "Tab: Close All", keys: `${MOD}${SHIFT}W`, when: "Always" },
  { command: "Tab: Next", keys: `${MOD}${SHIFT}]`, when: "Always" },
  { command: "Tab: Previous", keys: `${MOD}${SHIFT}[`, when: "Always" },
  { command: "Tab: Cycle Next", keys: `${CTRL}Tab`, when: "Always" },
  {
    command: "Tab: Cycle Previous",
    keys: `${CTRL}${SHIFT}Tab`,
    when: "Always",
  },
  { command: "Tab: Back", keys: `${MOD}[`, when: "Always" },
  { command: "Tab: Forward", keys: `${MOD}]`, when: "Always" },
  { command: "Tab: Activate 1–8", keys: `${MOD}1 … ${MOD}8`, when: "Always" },
  { command: "Tab: Activate Last", keys: `${MOD}9`, when: "Always" },
  {
    command: "Session: Archive",
    keys: `${MOD}${SHIFT}A`,
    when: "sessionFocus && !overlay",
  },
  {
    command: "Session: Stop",
    keys: "Esc",
    when: "sessionBusy && !terminalFocus",
    fixed: true,
  },
  {
    command: "Session: Previous",
    keys: `${MOD}${SHIFT}↑`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Session: Next",
    keys: `${MOD}${SHIFT}↓`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Session: Previous in Current Tab",
    keys: `${MOD}↑`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Session: Next in Current Tab",
    keys: `${MOD}↓`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Project: Previous",
    keys: `${MOD}${SHIFT}←`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  {
    command: "Project: Next",
    keys: `${MOD}${SHIFT}→`,
    when: "!overlay && (!textFocus || emptyComposer)",
  },
  { command: "Pane: Close", keys: `${MOD}W`, when: "Always" },
  { command: "Pane: Split Right", keys: `${MOD}D`, when: "!editorFocus" },
  {
    command: "Pane: Split Down",
    keys: `${MOD}${SHIFT}D`,
    when: "!editorFocus",
  },
  { command: "Pane: Focus Left", keys: `${MOD}${ALT}←`, when: "Always" },
  { command: "Pane: Focus Right", keys: `${MOD}${ALT}→`, when: "Always" },
  { command: "Pane: Focus Up", keys: `${MOD}${ALT}↑`, when: "Always" },
  { command: "Pane: Focus Down", keys: `${MOD}${ALT}↓`, when: "Always" },
  { command: "Terminal: New", keys: `${MOD}\``, when: "Always" },
  { command: "Terminal: New Tab", keys: `${MOD}${SHIFT}\``, when: "Always" },
  { command: "Terminal: Toggle Dock", keys: `${MOD}J`, when: "Always" },
  { command: "Editor: Find", keys: `${MOD}F`, when: "editorFocus" },
  { command: "Editor: Replace", keys: `${MOD}${ALT}F`, when: "editorFocus" },
];

const KEYBINDING_OVERRIDES_KEY = "monocode.keybindingOverrides";
const KEYBINDINGS_CHANGE_EVENT = "monocode:keybindings-change";

export type KeybindingOverride = {
  disabled?: boolean;
  shortcut?: string;
};

export type KeybindingOverrides = Record<string, KeybindingOverride>;

const VALID_COMMANDS = new Set(
  KEYBINDINGS.filter((row) => !row.fixed).map((row) => row.command),
);

const KEY_CODES: Record<string, string> = {
  " ": "Space",
  Enter: "Enter",
  Space: "Space",
  Tab: "Tab",
  "`": "Backquote",
  "[": "BracketLeft",
  "]": "BracketRight",
  ",": "Comma",
  ".": "Period",
  "+": "Equal",
  "-": "Minus",
  "\\": "Backslash",
  "↑": "ArrowUp",
  "↓": "ArrowDown",
  "←": "ArrowLeft",
  "→": "ArrowRight",
};

const DISPLAY_MODIFIERS: [string, string][] = IS_MAC
  ? [
      ["⌘", "Command"],
      ["⌃", "Control"],
      ["⌥", "Option"],
      ["⇧", "Shift"],
    ]
  : [
      ["Ctrl+", "Control"],
      ["Alt+", "Option"],
      ["Shift+", "Shift"],
    ];

const QUICK_COMPOSER_COMMAND = "App: Quick Composer";
const ACTIVATE_RANGE_COMMAND = "Tab: Activate 1–8";

/**
 * Every chord a command owns by default, in stored form. Grouped rows expand
 * to one chord per key so a rebind can never shadow a working shortcut.
 */
function defaultShortcutsFor(command: string): string[] {
  const row = KEYBINDINGS.find((entry) => entry.command === command);
  if (!row) return [];
  let rest = row.keys;
  const modifiers: string[] = [];
  for (const [display, modifier] of DISPLAY_MODIFIERS) {
    if (rest.startsWith(display)) {
      modifiers.push(modifier);
      rest = rest.slice(display.length);
    }
  }
  const chords = (code: string) => {
    const value = canonicalShortcut(
      modifiers.length ? [...modifiers, code].join("+") : code,
    );
    return value ? [value] : [];
  };
  if (row.keys.includes("…")) {
    return [1, 2, 3, 4, 5, 6, 7, 8].flatMap((digit) => chords(`Digit${digit}`));
  }
  if (/^[A-Za-z]$/.test(rest)) return chords(`Key${rest.toUpperCase()}`);
  if (/^[0-9]$/.test(rest)) return chords(`Digit${rest}`);
  if (KEY_CODES[rest]) return chords(KEY_CODES[rest]);
  if (/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(rest)) return chords(rest);
  return [];
}

/** Chord to owning command, covering defaults, live overrides and Quick Composer. */
function shortcutOwners(): Map<string, string> {
  const owners = new Map<string, string>();
  for (const row of KEYBINDINGS) {
    // The Quick Composer chord is stored separately from the table.
    const chords =
      row.command === QUICK_COMPOSER_COMMAND
        ? [loadQuickComposerShortcut()]
        : row.command === SHARE_BAR_COMMAND
          ? [loadShareBarShortcut()]
          : row.command === RESOURCES_CAPTURE_COMMAND
            ? [loadResourceSettings().captureShortcut]
            : defaultShortcutsFor(row.command);
    for (const chord of chords) owners.set(chord, row.command);
  }
  for (const [command, override] of Object.entries(loadKeybindingOverrides())) {
    if (override.shortcut) owners.set(override.shortcut, command);
  }
  return owners;
}

function validateShortcut(command: string, shortcut: string): string {
  const canonical = canonicalShortcut(shortcut);
  if (!canonical) throw new Error("That combination is not a valid shortcut");
  if (command === ACTIVATE_RANGE_COMMAND && !/Digit[1-8]$/.test(canonical)) {
    throw new Error("Tab: Activate 1–8 needs a number key from 1 to 8");
  }
  return canonical;
}

/** Shared by both save paths so no chord can be claimed twice. */
export function validateKeybindingShortcut(
  command: string,
  shortcut: string,
): string {
  const canonical = validateShortcut(command, shortcut);
  const owner = shortcutOwners().get(canonical);
  if (owner && owner !== command) {
    throw new Error(`Already used by ${owner}`);
  }
  return canonical;
}

let cacheStorage: Storage | null = null;
let cacheRaw: string | null = null;
let cacheValue: KeybindingOverrides = {};

function parseKeybindingOverrides(raw: string | null): KeybindingOverrides {
  const value = JSON.parse(raw ?? "{}");
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const next: KeybindingOverrides = {};
  for (const [command, entry] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (!VALID_COMMANDS.has(command) || !entry || typeof entry !== "object")
      continue;
    const override = entry as { disabled?: unknown; shortcut?: unknown };
    const disabled = override.disabled === true;
    const shortcut =
      typeof override.shortcut === "string"
        ? (canonicalShortcut(override.shortcut) ?? undefined)
        : undefined;
    if (shortcut) next[command] = { shortcut };
    else if (disabled) next[command] = { disabled: true };
  }
  return next;
}

/** Cached per raw value: this runs several times on every keydown. Returns a fresh object. */
export function loadKeybindingOverrides(): KeybindingOverrides {
  try {
    const storage = localStorage;
    const raw = storage.getItem(KEYBINDING_OVERRIDES_KEY);
    if (cacheStorage === storage && cacheRaw === raw) return { ...cacheValue };
    const next = parseKeybindingOverrides(raw);
    cacheStorage = storage;
    cacheRaw = raw;
    cacheValue = next;
    return { ...next };
  } catch {
    return {};
  }
}

export function saveKeybindingOverride(
  command: string,
  override: KeybindingOverride,
): KeybindingOverrides {
  const next = loadKeybindingOverrides();
  if (override.disabled) next[command] = { disabled: true };
  else if (override.shortcut) {
    const shortcut = validateKeybindingShortcut(command, override.shortcut);
    next[command] = { shortcut };
  } else delete next[command];
  try {
    if (Object.keys(next).length) {
      localStorage.setItem(KEYBINDING_OVERRIDES_KEY, JSON.stringify(next));
    } else {
      localStorage.removeItem(KEYBINDING_OVERRIDES_KEY);
    }
  } catch {
    throw new Error("Could not save shortcuts");
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(KEYBINDINGS_CHANGE_EVENT));
  }
  return next;
}

export type ShortcutEvent = Pick<KeyboardEvent, "code"> &
  Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;

export function shortcutMatches(
  shortcut: string,
  event: ShortcutEvent,
): boolean {
  // Copy the fields: real keyboard events expose modifiers as prototype
  // accessors, so spreading the event would silently drop all of them.
  return (
    shortcutFromKeyEvent({
      code: event.code,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
    }) === shortcut
  );
}

export function matchCustomKeybinding(event: ShortcutEvent): string | null {
  for (const [command, override] of Object.entries(loadKeybindingOverrides())) {
    if (override.shortcut && shortcutMatches(override.shortcut, event)) {
      return command;
    }
  }
  return null;
}

export function keybindingPressed(
  command: string,
  event: ShortcutEvent,
  defaultMatch: boolean,
): boolean {
  const override = loadKeybindingOverrides()[command];
  if (override?.disabled) return false;
  if (override?.shortcut) return shortcutMatches(override.shortcut, event);
  return defaultMatch;
}

export function keybindingShortcutLabel(
  command: string,
  fallback: string,
): string | null {
  const override = loadKeybindingOverrides()[command];
  if (override?.disabled) return null;
  return override?.shortcut
    ? quickComposerShortcutLabel(override.shortcut)
    : fallback;
}

export function keybindingShortcutTokens(
  command: string,
  fallback: string,
): string | null {
  const override = loadKeybindingOverrides()[command];
  if (override?.disabled) return null;
  return override?.shortcut ? shortcutTokens(override.shortcut) : fallback;
}

export function subscribeKeybindings(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEYBINDING_OVERRIDES_KEY) onStoreChange();
  };
  window.addEventListener(KEYBINDINGS_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(KEYBINDINGS_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function currentKeybindings(): KeybindingRow[] {
  const overrides = loadKeybindingOverrides();
  return KEYBINDINGS.map((row) => {
    if (row.command === "App: Quick Composer") {
      return {
        ...row,
        keys: loadQuickComposerEnabled()
          ? quickComposerShortcutLabel(loadQuickComposerShortcut())
          : "Disabled",
      };
    }
    if (row.command === SHARE_BAR_COMMAND) {
      return {
        ...row,
        keys: loadShareBarEnabled()
          ? quickComposerShortcutLabel(loadShareBarShortcut())
          : "Disabled",
      };
    }
    if (row.command === RESOURCES_CAPTURE_COMMAND) {
      const capture = loadResourceSettings();
      return {
        ...row,
        keys: capture.captureEnabled
          ? quickComposerShortcutLabel(capture.captureShortcut)
          : "Disabled",
      };
    }
    const override = overrides[row.command];
    return {
      ...row,
      keys: override?.disabled
        ? "Disabled"
        : override?.shortcut
          ? quickComposerShortcutLabel(override.shortcut)
          : row.keys,
    };
  });
}

export function filterKeybindings(
  rows: KeybindingRow[],
  query: string,
): KeybindingRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter(
    (row) =>
      row.command.toLowerCase().includes(needle) ||
      row.keys.toLowerCase().includes(needle) ||
      row.when.toLowerCase().includes(needle),
  );
}
