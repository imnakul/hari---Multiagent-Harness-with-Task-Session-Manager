import { projectKey, projectName } from "../../../shared/lib/paths";
import {
  loadTabGroupColors,
  loadTabGroupCustomColors,
  loadTabGroupLabels,
  loadTabGroupMascots,
  resolveTabGroupColor,
  resolveTabGroupLabel,
  resolveTabGroupMascot,
  TAB_GROUP_COLORS,
} from "../../workspace/model/tabGroups";
import {
  hasPendingApproval,
  type Block,
  type Session,
} from "../../sessions/model/session";
import {
  PROJECT_MASCOTS,
  projectMascot,
} from "../../projects/model/projectMascots";
import { removeSakhaBackground } from "./sakhaBackground";

/** The project palette's colors, plus indigo for a Sakha's ninth preset. */
export const SAKHA_COLORS = [
  ...TAB_GROUP_COLORS.slice(1),
  "hsl(245 75% 65%)",
] as const;

/**
 * A Sakha is a long-lived agent of its own: a name, a mascot and a color, one
 * conversation, and the projects it works on. It is not tied to any one of
 * them; it lives on the rail beside the projects and can be given more.
 */
export type Sakha = {
  id: string;
  /** Its conversation; absent until it is first opened. */
  sessionId?: string;
  /** Replaces the mascot's own name. */
  name?: string;
  mascot: string;
  color: string;
  /** Project folders it works on, in the order they were added. */
  projects: string[];
  /** New sessions stay out of the project sidebar unless turned on. */
  showStartedSessionsInSidebar?: boolean;
  /** Files the sessions it starts into a sidebar folder named after it. */
  useSidebarFolders?: boolean;
  /** Superseded by SOUL.md; only read once, to seed it. */
  instructions?: string;
  /**
   * From when each project had its own Sakha: the project whose agent folder
   * it inherits. The folder moves under its id the first time it is read.
   */
  legacyProject?: string;
};

const ROSTER_KEY = "hari:sakha-roster";
const SAKHAS_CHANGED = "hari:sakhas-changed";
export const HANDED_KEY = "hari:sakha-handed";

/** Storage from when each project had one Sakha, keyed by project. */
const LEGACY_AGENTS_KEY = "hari:sakhas";
const LEGACY_PROFILES_KEY = "hari:sakha-profiles";
/** And from before Sakhas had their name. */
const LEGACY_KEYS: [string, string][] = [
  ["hari:project-agents", LEGACY_AGENTS_KEY],
  ["hari:project-agent-profiles", LEGACY_PROFILES_KEY],
  ["hari:project-agent-handed", HANDED_KEY],
];

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

let migrated = false;

/**
 * Turns each project's Sakha into one of its own that works on that project,
 * keeping its conversation, name and look. One never claimed is dropped.
 */
export function migrateLegacySakhaStorage(): void {
  if (migrated) return;
  migrated = true;
  try {
    for (const [legacy, key] of LEGACY_KEYS) {
      const value = localStorage.getItem(legacy);
      if (value == null) continue;
      if (localStorage.getItem(key) == null) localStorage.setItem(key, value);
      localStorage.removeItem?.(legacy);
    }
    if (localStorage.getItem(ROSTER_KEY) != null) return;
    const agents = record(readJson(LEGACY_AGENTS_KEY));
    const profiles = record(readJson(LEGACY_PROFILES_KEY));
    const mascots = loadTabGroupMascots();
    const colors = loadTabGroupColors();
    const customColors = loadTabGroupCustomColors();
    const roster: Sakha[] = [];
    for (const project of new Set([
      ...Object.keys(agents),
      ...Object.keys(profiles),
    ])) {
      const sessionId = agents[project];
      const profile = record(profiles[project]);
      if (typeof sessionId !== "string" && profile.claim !== "claimed")
        continue;
      const seed = projectName(project);
      roster.push({
        id: newSakhaId(),
        ...(typeof sessionId === "string" ? { sessionId } : {}),
        ...(typeof profile.name === "string" && profile.name.trim()
          ? { name: profile.name }
          : {}),
        mascot: projectMascot(seed, resolveTabGroupMascot(project, mascots))
          .name,
        color: resolveTabGroupColor(project, colors, customColors, seed),
        projects: [project],
        ...(typeof profile.instructions === "string" &&
        profile.instructions.trim()
          ? { instructions: profile.instructions }
          : {}),
        legacyProject: project,
      });
    }
    localStorage.setItem(ROSTER_KEY, JSON.stringify(roster));
    localStorage.removeItem?.(LEGACY_AGENTS_KEY);
    localStorage.removeItem?.(LEGACY_PROFILES_KEY);
  } catch {
    // Storage unavailable: there is nothing to move either.
  }
}

function newSakhaId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseSakha(value: unknown): Sakha | undefined {
  const entry = record(value);
  if (typeof entry.id !== "string" || !/^[A-Za-z0-9-]+$/.test(entry.id))
    return undefined;
  const text = (key: string) =>
    typeof entry[key] === "string" ? (entry[key] as string) : undefined;
  const sessionId = text("sessionId");
  const name = text("name");
  const instructions = text("instructions");
  const legacyProject = text("legacyProject");
  return {
    id: entry.id,
    ...(sessionId ? { sessionId } : {}),
    ...(name ? { name } : {}),
    mascot: text("mascot") ?? PROJECT_MASCOTS[0].name,
    color: text("color") ?? TAB_GROUP_COLORS[1],
    projects: Array.isArray(entry.projects)
      ? entry.projects.filter(
          (path): path is string => typeof path === "string" && !!path,
        )
      : [],
    ...(typeof entry.showStartedSessionsInSidebar === "boolean"
      ? { showStartedSessionsInSidebar: entry.showStartedSessionsInSidebar }
      : {}),
    ...(entry.useSidebarFolders === true ? { useSidebarFolders: true } : {}),
    ...(instructions ? { instructions } : {}),
    ...(legacyProject ? { legacyProject } : {}),
  };
}

/** Every Sakha, in the order the rail shows them. */
export function listSakhas(): Sakha[] {
  migrateLegacySakhaStorage();
  const parsed = readJson(ROSTER_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry) => parseSakha(entry) ?? []);
}

function saveRoster(roster: readonly Sakha[]): void {
  try {
    localStorage.setItem(ROSTER_KEY, JSON.stringify(roster));
  } catch {
    return;
  }
  window.dispatchEvent(new CustomEvent(SAKHAS_CHANGED));
}

export function findSakha(id: string): Sakha | undefined {
  return listSakhas().find((sakha) => sakha.id === id);
}

/** The Sakha whose conversation this is. */
export function sakhaForSession(sessionId: string): Sakha | undefined {
  return listSakhas().find((sakha) => sakha.sessionId === sessionId);
}

export function isSakhaSession(sessionId: string): boolean {
  return !!sakhaForSession(sessionId);
}

/**
 * The mascot and color the next Sakha gets: ones the others are not using yet,
 * where any are left.
 */
export function nextSakhaLook(
  roster: readonly Pick<Sakha, "mascot" | "color">[] = listSakhas(),
): { mascot: string; color: string } {
  const mascots = new Set(roster.map((sakha) => sakha.mascot));
  const colors = new Set(roster.map((sakha) => sakha.color));
  const palette = SAKHA_COLORS;
  return {
    mascot: (
      PROJECT_MASCOTS.find((mascot) => !mascots.has(mascot.name)) ??
      PROJECT_MASCOTS[roster.length % PROJECT_MASCOTS.length]
    ).name,
    color:
      palette.find((color) => !colors.has(color)) ??
      palette[roster.length % palette.length],
  };
}

/** A new Sakha with the next look, starting with the projects given, if any. */
export function createSakha(projects: readonly string[] = []): Sakha {
  const roster = listSakhas();
  const sakha: Sakha = {
    id: newSakhaId(),
    ...nextSakhaLook(roster),
    projects: uniqueProjects(projects),
  };
  saveRoster([...roster, sakha]);
  return sakha;
}

const OPEN_SAKHA_KEY = "hari:open-sakha";

/** The Sakha whose conversation was open, so the next launch reopens it. */
export function loadOpenSakha(): string | undefined {
  try {
    return localStorage.getItem(OPEN_SAKHA_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveOpenSakha(sakhaId: string | undefined): void {
  try {
    if (sakhaId) localStorage.setItem(OPEN_SAKHA_KEY, sakhaId);
    else localStorage.removeItem(OPEN_SAKHA_KEY);
  } catch {
    // The next launch opens the workspace instead; harmless.
  }
}

function uniqueProjects(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  return paths.filter((path) => {
    const key = projectKey(path);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function updateSakha(
  id: string,
  change: (sakha: Sakha) => Sakha,
): Sakha | undefined {
  const roster = listSakhas();
  const index = roster.findIndex((sakha) => sakha.id === id);
  if (index < 0) return undefined;
  const next = change(roster[index]);
  if (!next.name?.trim()) delete next.name;
  if (!next.instructions?.trim()) delete next.instructions;
  next.projects = uniqueProjects(next.projects);
  roster[index] = next;
  saveRoster(roster);
  return next;
}

/** Forgets the Sakha and its background. Its folder of files stays on disk. */
export function removeSakha(id: string): void {
  removeSakhaBackground(id);
  saveRoster(listSakhas().filter((sakha) => sakha.id !== id));
}

/**
 * Puts the given Sakhas in this order. Given only some, as a project's list
 * is, they swap among their own places and the rest stay where they are.
 */
export function reorderSakhas(ids: readonly string[]): void {
  const roster = listSakhas();
  const byId = new Map(roster.map((sakha) => [sakha.id, sakha]));
  const ordered = ids.flatMap((id) => byId.get(id) ?? []);
  const moved = new Set(ordered.map((sakha) => sakha.id));
  let next = 0;
  saveRoster(
    roster.map((sakha) => (moved.has(sakha.id) ? ordered[next++]! : sakha)),
  );
}

export function saveSakhaSessionId(sakhaId: string, sessionId: string): void {
  updateSakha(sakhaId, (sakha) => ({ ...sakha, sessionId }));
}

export function saveSakhaName(sakhaId: string, name: string): void {
  updateSakha(sakhaId, (sakha) => ({ ...sakha, name }));
}

export function saveSakhaMascot(sakhaId: string, mascot: string): void {
  updateSakha(sakhaId, (sakha) => ({ ...sakha, mascot }));
}

export function addSakhaProject(sakhaId: string, path: string): void {
  updateSakha(sakhaId, (sakha) => ({
    ...sakha,
    projects: [...sakha.projects, path],
  }));
}

export function removeSakhaProject(sakhaId: string, path: string): void {
  const key = projectKey(path);
  updateSakha(sakhaId, (sakha) => ({
    ...sakha,
    projects: sakha.projects.filter((project) => projectKey(project) !== key),
  }));
}

/** Whether the Sakha has been given this project. */
export function sakhaWorksOn(sakha: Pick<Sakha, "projects">, path: string) {
  const key = projectKey(path);
  return sakha.projects.some((project) => projectKey(project) === key);
}

export function subscribeSakhas(onChange: () => void): () => void {
  window.addEventListener(SAKHAS_CHANGED, onChange);
  return () => window.removeEventListener(SAKHAS_CHANGED, onChange);
}

/**
 * Snapshot for `useSyncExternalStore`; stable while storage is unchanged.
 * Project labels are part of it, since a Sakha's look names its projects.
 */
export function sakhasSnapshot(): string {
  migrateLegacySakhaStorage();
  try {
    return `${localStorage.getItem(ROSTER_KEY) ?? ""}|${JSON.stringify(
      loadTabGroupLabels(),
    )}`;
  } catch {
    return "";
  }
}

/** Mascots whose Sakha name is shorter than the mascot's. */
const SAKHA_NAME: Record<string, string> = { mushroom: "Shroom" };

/** The name a Sakha goes by until the user names it: "SakhaCrab", "SakhaShroom". */
export function defaultSakhaName(mascot: string): string {
  return `Sakha${SAKHA_NAME[mascot] ?? mascot.charAt(0).toUpperCase() + mascot.slice(1)}`;
}

/** One project a Sakha works on, as the rail labels it. */
export type SakhaProject = { path: string; name: string };

export type SakhaLook = {
  /** The user's name for it, or its default: "SakhaInvader", "SakhaGhost". */
  name: string;
  mascot: string;
  color: string;
  projects: SakhaProject[];
};

/** How a Sakha looks, and the projects it works on by their rail labels. */
export function sakhaLook(sakha: Sakha): SakhaLook {
  const labels = loadTabGroupLabels();
  return {
    name: sakha.name?.trim() || defaultSakhaName(sakha.mascot),
    mascot: sakha.mascot,
    color: sakha.color,
    projects: sakha.projects.map((path) => ({
      path,
      name: resolveTabGroupLabel(projectKey(path), labels, projectName(path)),
    })),
  };
}

/** Its projects as a phrase: "app", "app and site", "app, site and api". */
export function sakhaProjectsPhrase(projects: readonly SakhaProject[]): string {
  const names = projects.map((project) => project.name);
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Plain one-line take on a step's title, for the Sakha's status. */
function plainLine(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:#{1,6}|>)\s*/gm, "")
    .replace(/[`*_]/g, "")
    .replace(/^\s*[-\d.]+\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** What the agent is doing right now, as the Sakhas roster shows it. */
export type SakhaStatus = "working" | "needs-you" | "idle";

export type SakhaState = {
  status: SakhaStatus;
  /** Short present-tense note while working or waiting. */
  activity?: string;
};

export const SAKHA_STATUS_LABEL: Record<SakhaStatus, string> = {
  working: "Working",
  "needs-you": "Needs you",
  idle: "Idle",
};

/** The agent's state, with the step it is on or the call it is waiting for. */
export function sakhaState(
  session: Pick<
    Session,
    "blocks" | "busy" | "pendingQuestion" | "worktreeRemoved" | "usageLimit"
  >,
): SakhaState {
  const { blocks, pendingQuestion: question } = session;
  if (!session.worktreeRemoved && question) {
    return {
      status: "needs-you",
      activity: question.title?.trim() || question.questions[0]?.prompt.trim(),
    };
  }
  if (!session.worktreeRemoved && hasPendingApproval(blocks)) {
    const approval = latest(
      blocks,
      (block) => !!block.approval && !block.approval.decided,
    );
    return {
      status: "needs-you",
      activity: approval?.tool?.title
        ? `Approve ${plainLine(approval.tool.title)}`
        : "Waiting for approval",
    };
  }
  if (!session.worktreeRemoved && session.usageLimit) {
    return { status: "needs-you", activity: "Usage limit reached" };
  }
  if (!session.busy) return { status: "idle" };
  const last = blocks[blocks.length - 1];
  if (last?.role === "assistant" && !last.tool && last.streaming) {
    return { status: "working", activity: "Writing a reply" };
  }
  // Only a step from the current turn says what it is doing now.
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (block.role === "user") break;
    if (block.tool?.title) {
      return { status: "working", activity: plainLine(block.tool.title) };
    }
  }
  return { status: "working", activity: "Thinking" };
}

function latest(
  blocks: readonly Block[],
  match: (block: Block) => boolean,
): Block | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (match(blocks[i])) return blocks[i];
  }
  return undefined;
}
