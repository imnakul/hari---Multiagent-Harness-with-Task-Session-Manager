import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  createPath,
  homeDir,
  listSkills,
  readTextFile,
  writeTextFile,
  type DiscoveredSkill,
} from "../../../platform/tauri/fs";
import { invalidateProjectFiles } from "../../files/model/fileIndex";
import { joinPath } from "../../../shared/lib/paths";
import { isLocalProject, normalizeProjectPath } from "../../projects/model/recents";
import { isMarkdownBlockquotePosition } from "../../sessions/model/quoteDraft";
import type { HarnessId } from "../../sessions/model/session";
import { getHarness } from "../../../integrations/harness/core/registry";
import type { NativeCommand } from "../../../integrations/harness/core/nativeCommands";
import {
  EMPTY_SKILL_TYPES,
  isSkillIconId,
  isSkillType,
  type SkillIconId,
  type SkillType,
  type SkillTypeStore,
} from "./skillTypes";
import {
  CREATE_SKILL_BODY,
  CREATE_SKILL_DESCRIPTION,
  CREATE_SKILL_NAME,
} from "./createSkill";

export {
  rankSkills,
  replaceSlashToken,
  slashTokenAt,
  type SlashToken,
} from "./slashCommands";

const DISABLED_SKILL_PATHS_KEY = "monocode.disabledSkillPaths";

/** Fired on `window` when a skill is enabled or disabled in Settings. */
export const SKILLS_CHANGE_EVENT = "monocode:skills-change";

export function loadDisabledSkillPaths(): string[] {
  try {
    const raw = localStorage.getItem(DISABLED_SKILL_PATHS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((path): path is string => typeof path === "string")
      : [];
  } catch {
    // private mode / quota
    return [];
  }
}

export function saveDisabledSkillPaths(paths: string[]): void {
  try {
    localStorage.setItem(DISABLED_SKILL_PATHS_KEY, JSON.stringify(paths));
  } catch {
    throw new Error("Could not save skill preferences");
  }
  // The composer catalog caches per context; drop it so the next picker or
  // prompt sees the change immediately.
  invalidateSkills();
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
}

const MIGRATED_KEY = "monocode.skillsOffMigrated";
const USE_COUNTS_KEY = "monocode.skillUseCounts";
const DISMISSED_KEY = "monocode.skillSimilarDismissed";
const HOME_BANNER_KEY = "monocode.skillsHomeBanner";

/** A skill MonoCode moved out of the way (turned off). */
export type OffSkill = {
  name: string;
  description: string;
  path: string;
  originalPath: string;
  source: string;
  scope: string;
};

export type SkillCopy = {
  name: string;
  description: string;
  path: string;
  scope: string;
  source: string;
  hash: string;
};

export type SkillsSyncReport = {
  ran: boolean;
  adopted: string[];
  copied: string[];
  /** Fork (L-474): provider folders now linked to the home copy. */
  linked?: string[];
  /** Fork (L-474): links removed because their home skill is gone. */
  removedLinks?: string[];
  editedOutside: string[];
  conflicts: string[];
};

export type DuplicateCopy = {
  path: string;
  source: string;
  scope: string;
  hash: string;
  description: string;
};
export type DuplicateGroup = { name: string; copies: DuplicateCopy[] };
export type DuplicateReport = {
  different: DuplicateGroup[];
  identical: DuplicateGroup[];
  editedOutside: DuplicateGroup[];
};

/** Moves a skill folder away (off) or back (on). Returns the new SKILL.md path. */
export async function setSkillEnabled(
  path: string,
  enabled: boolean,
): Promise<string> {
  const next = await invoke<string>("skill_set_enabled", { path, enabled });
  invalidateSkills();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
  }
  return next;
}

/**
 * Turns every copy of a skill off (each provider folder it sits in), or every
 * turned-off copy back on. Providers load any copy they find, so the page's
 * switch uses this, not `setSkillEnabled` (AC-15).
 */
export async function setSkillEnabledEverywhere(
  cwd: string,
  name: string,
  enabled: boolean,
): Promise<string[]> {
  const next = await invoke<string[]>("skill_set_enabled_everywhere", {
    cwd,
    name,
    enabled,
  });
  invalidateSkills();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
  }
  return next;
}

export function listOffSkills(): Promise<OffSkill[]> {
  return invoke<OffSkill[]>("skills_disabled_list");
}

export function listSkillCopies(cwd: string): Promise<SkillCopy[]> {
  return invoke<SkillCopy[]>("list_skill_copies", { cwd });
}

const SYNC_SKIPPED: SkillsSyncReport = {
  ran: false,
  adopted: [],
  copied: [],
  editedOutside: [],
  conflicts: [],
};

/**
 * Two halves. `adopt` takes skills into the library from provider folders, and
 * `push` copies the library out to every provider.
 *
 * Fork (L-524): only a button pushes. Taking in still runs on page load,
 * because it only fills gaps in the library and can never put back a skill the
 * user switched off for a provider.
 */
export function syncSkills(
  cwd: string,
  adopt: boolean,
  push: boolean,
): Promise<SkillsSyncReport> {
  // Until the user picks "Use as home", nothing automatic runs: the two
  // button presses (Use as home, Sync & sort) are the ones that pass push.
  if (!push && loadHomeBannerChoice() !== "adopted") {
    return Promise.resolve(SYNC_SKIPPED);
  }
  return invoke<SkillsSyncReport>("skills_sync", { cwd, adopt, push });
}

/** Fork (L-524): pushes one library skill to every provider folder. */
export async function pushSkill(name: string): Promise<SkillsSyncReport> {
  const report = await invoke<SkillsSyncReport>("skills_push_one", { name });
  invalidateSkills();
  return report;
}

export type ProviderSlot = {
  id: string;
  label: string;
  on: boolean;
  paths: string[];
};

export type SkillPlaces = {
  library: string | null;
  slots: ProviderSlot[];
  project: string[];
};

/** Where one skill is right now: the library, each provider, the project. */
export function skillPlaces(cwd: string, name: string): Promise<SkillPlaces> {
  return invoke<SkillPlaces>("skill_places", { cwd, name });
}

/** On copies the library skill into that provider; off deletes it there. */
export async function setSkillProvider(
  name: string,
  provider: string,
  on: boolean,
): Promise<string[]> {
  const touched = await invoke<string[]>("skill_provider_set", {
    name,
    provider,
    on,
  });
  invalidateSkills();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
  }
  return touched;
}

export type DeleteTarget = {
  path: string;
  kind: "library" | "provider" | "project" | "off";
};

/** Every folder Delete would remove, for the confirm. */
export function skillDeletePlan(
  cwd: string,
  name: string,
): Promise<DeleteTarget[]> {
  return invoke<DeleteTarget[]>("skill_delete_plan", { cwd, name });
}

export async function deleteSkill(
  cwd: string,
  name: string,
  includeProject: boolean,
): Promise<string[]> {
  const gone = await invoke<string[]>("skill_delete", {
    cwd,
    name,
    includeProject,
  });
  invalidateSkills();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
  }
  return gone;
}

/** Takes a project skill into the library so it can reach the providers. */
export async function copySkillToLibrary(
  cwd: string,
  name: string,
): Promise<string> {
  const path = await invoke<string>("skill_copy_to_library", { cwd, name });
  invalidateSkills();
  return path;
}

export function listSkillDuplicates(cwd: string): Promise<DuplicateReport> {
  return invoke<DuplicateReport>("skills_duplicates", { cwd });
}

export async function keepSkill(
  keepPath: string,
  dropPaths: string[],
): Promise<void> {
  await invoke("skill_keep", { keepPath, dropPaths });
  invalidateSkills();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTypeMap(raw: unknown): Record<string, SkillType> {
  const types: Record<string, SkillType> = {};
  if (isRecord(raw)) {
    for (const [name, type] of Object.entries(raw)) {
      if (isSkillType(type)) types[name] = type;
    }
  }
  return types;
}

function readIconMap(raw: unknown): Record<string, SkillIconId> {
  const icons: Record<string, SkillIconId> = {};
  if (isRecord(raw)) {
    for (const [name, icon] of Object.entries(raw)) {
      if (isSkillIconId(icon)) icons[name] = icon;
    }
  }
  return icons;
}

/**
 * Fork (L-521): the type and icon of every skill. `types` and `icons` hold the
 * user's own choices; `auto` holds what the AI helper worked out, so sorting
 * again never moves a skill the user placed by hand.
 */
export async function loadSkillTypes(): Promise<SkillTypeStore> {
  const raw = await invoke<unknown>("skill_types_get");
  if (!isRecord(raw)) return EMPTY_SKILL_TYPES;
  const auto: Record<string, { type?: SkillType; icon?: SkillIconId }> = {};
  if (isRecord(raw.auto)) {
    for (const [name, value] of Object.entries(raw.auto)) {
      if (!isRecord(value)) continue;
      const entry: { type?: SkillType; icon?: SkillIconId } = {};
      if (isSkillType(value.type)) entry.type = value.type;
      if (isSkillIconId(value.icon)) entry.icon = value.icon;
      if (entry.type || entry.icon) auto[name] = entry;
    }
  }
  return {
    types: readTypeMap(raw.types),
    icons: readIconMap(raw.icons),
    auto,
  };
}

export function saveSkillTypes(types: SkillTypeStore): Promise<void> {
  return invoke("skill_types_set", {
    types: { types: types.types, icons: types.icons, auto: types.auto },
  });
}

/** Fork (L-522): what `npx skills` would be run as, for the user to read first. */
export function previewSkillInstall(
  source: string,
  update: boolean,
): Promise<string> {
  return invoke<string>("skills_install_preview", { source, update });
}

/** Runs it. Output arrives on `onSkillInstallLog`, the result on `onSkillInstallExit`. */
export function installSkill(source: string, update: boolean): Promise<void> {
  return invoke("skills_install", { source, update });
}

export function cancelSkillInstall(): Promise<void> {
  return invoke("skills_install_cancel");
}

export type SkillInstallLine = { stream: "out" | "err"; line: string };

export function onSkillInstallLog(
  onLine: (line: SkillInstallLine) => void,
): Promise<UnlistenFn> {
  return listen<SkillInstallLine>("skills-install-log", (event) => {
    const { stream, line } = event.payload ?? {};
    if (typeof line === "string") {
      onLine({ stream: stream === "err" ? "err" : "out", line });
    }
  });
}

/** `code` is the command's exit code; `-2` means the user stopped it. */
export function onSkillInstallExit(
  onExit: (code: number) => void,
): Promise<UnlistenFn> {
  return listen<{ code?: number }>("skills-install-exit", (event) => {
    onExit(typeof event.payload?.code === "number" ? event.payload.code : -1);
  });
}

/**
 * Turns off, once, every skill the old Settings list hid. Paths that cannot
 * move (plugin and synced skills, or a name already in use) stay in the old
 * list so they remain hidden in MonoCode.
 */
export async function migrateDisabledSkills(): Promise<void> {
  try {
    if (localStorage.getItem(MIGRATED_KEY)) return;
    localStorage.setItem(MIGRATED_KEY, "1");
  } catch {
    return;
  }
  const kept: string[] = [];
  for (const path of loadDisabledSkillPaths()) {
    try {
      await invoke<string>("skill_set_enabled", { path, enabled: false });
    } catch {
      kept.push(path);
    }
  }
  try {
    if (kept.length === 0) localStorage.removeItem(DISABLED_SKILL_PATHS_KEY);
    else localStorage.setItem(DISABLED_SKILL_PATHS_KEY, JSON.stringify(kept));
  } catch {
    // private mode / quota
  }
  invalidateSkills();
}

export function loadSkillUseCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(USE_COUNTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    const counts: Record<string, number> = {};
    if (isRecord(parsed)) {
      for (const [name, count] of Object.entries(parsed)) {
        if (typeof count === "number" && Number.isFinite(count) && count > 0) {
          counts[name] = count;
        }
      }
    }
    return counts;
  } catch {
    return {};
  }
}

function bumpSkillUseCounts(names: readonly string[]): void {
  try {
    const counts = loadSkillUseCounts();
    for (const name of names) counts[name] = (counts[name] ?? 0) + 1;
    localStorage.setItem(USE_COUNTS_KEY, JSON.stringify(counts));
  } catch {
    // counts are a convenience
  }
}

function loadStringSet(key: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}

function saveStringSet(key: string, values: ReadonlySet<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...values]));
  } catch {
    // private mode / quota
  }
}

export const loadDismissedSimilar = (): Set<string> =>
  loadStringSet(DISMISSED_KEY);
export const saveDismissedSimilar = (keys: ReadonlySet<string>): void =>
  saveStringSet(DISMISSED_KEY, keys);

/** "pending" until the user picks "Use as home" or "Not now". */
/**
 * The folder that holds one skill: the parent of its SKILL.md. Returns null
 * when deleting that folder would not be safe: the path is not a SKILL.md,
 * or the SKILL.md sits straight in a skills root (deleting its folder would
 * remove every skill there), or the folder is near the drive root.
 */
export function skillFolderOf(path: string): string | null {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length < 4 || !/^skill\.md$/i.test(parts[parts.length - 1])) {
    return null;
  }
  const folder = parts[parts.length - 2].toLowerCase();
  if (folder === "skills" || folder === "disabled-skills" || folder.startsWith(".")) {
    return null;
  }
  return path.replace(/[\\/]SKILL\.md$/i, "");
}

export function loadHomeBannerChoice(): "pending" | "adopted" | "later" {
  try {
    const value = localStorage.getItem(HOME_BANNER_KEY);
    return value === "adopted" || value === "later" ? value : "pending";
  } catch {
    return "pending";
  }
}
export function saveHomeBannerChoice(choice: "adopted" | "later"): void {
  try {
    localStorage.setItem(HOME_BANNER_KEY, choice);
  } catch {
    // private mode / quota
  }
}

function disabledSkillPathSet(): Set<string> {
  return new Set(loadDisabledSkillPaths());
}

export type SkillScope = "project" | "user" | "builtin";
export type SkillSource =
  | "agents"
  | "claude"
  | "cursor"
  | "codex"
  | "opencode"
  | "pi"
  | "omp"
  | "fx"
  | "grok"
  | "antigravity"
  | "hermes"
  | "antigravity"
  | "devin"
  | "monocode";

type SkillCommon = {
  name: string;
  description: string;
  invocation: string;
};

export type FileSkill = SkillCommon & {
  kind: "file";
  path: string;
  scope: Exclude<SkillScope, "builtin">;
  source: SkillSource;
  /** Fork (L-474): Claude Code loads it itself, so a turn can just name it. */
  claudeVisible?: boolean;
};

export type BuiltinSkill = SkillCommon & {
  kind: "builtin";
  scope: "builtin";
  source: "monocode";
};

export type NativeSkill = NativeCommand & {
  kind: "native";
};

export type Skill = FileSkill | BuiltinSkill | NativeSkill;

export const BUILTIN_CREATE_SKILL: BuiltinSkill = {
  kind: "builtin",
  name: CREATE_SKILL_NAME,
  description: CREATE_SKILL_DESCRIPTION,
  invocation: CREATE_SKILL_NAME,
  scope: "builtin",
  source: "monocode",
};

const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKILL_TOKEN_RE =
  /(^|\s)\/([a-z0-9]+(?:-[a-z0-9]+)*(?::[a-z0-9]+(?:-[a-z0-9]+)*)?)(?=\s|$)/g;
const NATIVE_SKILL_TTL_MS = 30_000;
const NATIVE_SKILL_RETRY_MS = 5_000;

export type SkillCatalogContext = {
  harness: HarnessId;
  cwd: string;
  sessionId?: string;
};

type CatalogRequest = {
  generation: number;
  promise: Promise<Skill[]>;
};

type CatalogEntry = {
  cwd: string;
  skills: Skill[] | null;
  loadedAt: number;
  retryAt: number;
  generation: number;
  inFlight: CatalogRequest | null;
};

const catalogEntries = new Map<string, CatalogEntry>();

export function skillCatalogKey(context: SkillCatalogContext): string {
  const sessionScoped = !!getHarness(context.harness)?.commands?.subscribe;
  return `${context.harness}\0${normalizeProjectPath(context.cwd)}${sessionScoped && context.sessionId ? `\0${context.sessionId}` : ""}`;
}

export function hasNativeCommands(harness: HarnessId): boolean {
  return !!getHarness(harness)?.commands;
}

export function isNativeCommandPrompt(
  text: string,
  harness: HarnessId,
): boolean {
  return (
    getHarness(harness)?.commands?.rawSlashCommands === true &&
    /^\s*\/[^\s/\\]+(?=\s|$)/.test(text)
  );
}

/** A live update supersedes any cold probe already in flight. */
export function subscribeSkills(
  context: SkillCatalogContext,
  onSkills: (skills: Skill[]) => void,
): () => void {
  return (
    getHarness(context.harness)?.commands?.subscribe?.(context, (commands) => {
      const key = skillCatalogKey(context);
      const previous = catalogEntries.get(key);
      const skills: Skill[] = commands.map((command) => ({
        ...command,
        kind: "native",
      }));
      catalogEntries.set(key, {
        cwd: normalizeProjectPath(context.cwd),
        skills,
        loadedAt: Date.now(),
        retryAt: 0,
        generation: (previous?.generation ?? 0) + 1,
        inFlight: null,
      });
      onSkills(skills);
    }) ?? (() => undefined)
  );
}

export function peekSkills(context: SkillCatalogContext): Skill[] | null {
  return catalogEntries.get(skillCatalogKey(context))?.skills ?? null;
}

export function invalidateSkills(context?: { cwd: string }) {
  if (!context) {
    catalogEntries.clear();
    return;
  }
  const cwd = normalizeProjectPath(context.cwd);
  for (const entry of catalogEntries.values()) {
    if (entry.cwd !== cwd) continue;
    entry.generation += 1;
    entry.loadedAt = 0;
    entry.retryAt = 0;
    entry.inFlight = null;
  }
}

export function loadSkills(
  context: SkillCatalogContext,
  options?: { refresh?: boolean },
): Promise<Skill[]> {
  const normalized = {
    harness: context.harness,
    cwd: normalizeProjectPath(context.cwd),
    ...(context.sessionId ? { sessionId: context.sessionId } : {}),
  } satisfies SkillCatalogContext;
  const key = skillCatalogKey(normalized);
  let entry = catalogEntries.get(key);
  if (!entry) {
    entry = {
      cwd: normalized.cwd,
      skills: null,
      loadedAt: 0,
      retryAt: 0,
      generation: 0,
      inFlight: null,
    };
    catalogEntries.set(key, entry);
  }

  const now = Date.now();
  if (options?.refresh) {
    if (entry.inFlight?.generation === entry.generation) {
      return entry.inFlight.promise;
    }
    entry.generation += 1;
    entry.retryAt = 0;
    return startCatalogLoad(key, entry, normalized);
  }

  if (entry.inFlight?.generation === entry.generation) {
    return entry.inFlight.promise;
  }
  if (!hasNativeCommands(normalized.harness) && entry.skills) {
    return Promise.resolve(entry.skills);
  }
  if (
    hasNativeCommands(normalized.harness) &&
    entry.skills &&
    now - entry.loadedAt < NATIVE_SKILL_TTL_MS
  ) {
    return Promise.resolve(entry.skills);
  }
  if (hasNativeCommands(normalized.harness) && now < entry.retryAt) {
    return Promise.resolve(entry.skills ?? []);
  }
  return startCatalogLoad(key, entry, normalized);
}

function startCatalogLoad(
  key: string,
  entry: CatalogEntry,
  context: SkillCatalogContext,
): Promise<Skill[]> {
  const generation = entry.generation;
  const promise = loadCatalog(context)
    .then((skills) => {
      if (
        catalogEntries.get(key) !== entry ||
        entry.generation !== generation
      ) {
        return catalogEntries.get(key)?.skills ?? [];
      }
      entry.skills = skills;
      entry.loadedAt = Date.now();
      entry.retryAt = 0;
      return skills;
    })
    .catch(() => {
      if (
        catalogEntries.get(key) !== entry ||
        entry.generation !== generation
      ) {
        return catalogEntries.get(key)?.skills ?? [];
      }
      if (hasNativeCommands(context.harness)) {
        entry.retryAt = Date.now() + NATIVE_SKILL_RETRY_MS;
        return entry.skills ?? [];
      }
      const fallback = mergeCatalog([]);
      entry.skills = fallback;
      entry.loadedAt = Date.now();
      return fallback;
    })
    .finally(() => {
      if (
        catalogEntries.get(key) === entry &&
        entry.generation === generation &&
        entry.inFlight?.promise === promise
      ) {
        entry.inFlight = null;
      }
    });
  entry.inFlight = { generation, promise };
  return promise;
}

async function loadCatalog(context: SkillCatalogContext): Promise<Skill[]> {
  const provider = getHarness(context.harness)?.commands;
  if (provider) {
    const commands = await provider.discover(context);
    return commands.map((command): NativeSkill => ({
      kind: "native",
      ...command,
    }));
  }
  const disabledPaths = loadDisabledSkillPaths();
  const discovered = await listSkills(context.cwd, disabledPaths);
  const disabled = disabledSkillPathSet();
  return mergeCatalog(discovered.filter((skill) => !disabled.has(skill.path)));
}

export function mergeCatalog(discovered: DiscoveredSkill[]): Skill[] {
  const out = new Map<string, Skill>();
  const add = (skill: Skill) => {
    if (!skill.name || out.has(skill.name)) return;
    out.set(skill.name, skill);
  };
  for (const skill of discovered) {
    if (skill.source === "agents") add(asSkill(skill));
  }
  add(BUILTIN_CREATE_SKILL);
  for (const skill of discovered) {
    if (skill.source !== "agents") add(asSkill(skill));
  }
  return [...out.values()];
}

function asSkill(skill: DiscoveredSkill): FileSkill {
  return {
    kind: "file",
    name: skill.name,
    description: skill.description,
    invocation: skill.name,
    path: skill.path,
    scope: skill.scope === "user" ? "user" : "project",
    source: skill.source === "monocode" ? "monocode" : skill.source,
    ...(skill.claudeVisible ? { claudeVisible: true } : {}),
  };
}

export function skillNamesInText(text: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  SKILL_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SKILL_TOKEN_RE.exec(text))) {
    const name = match[2];
    const start = match.index + (match[1]?.length ?? 0);
    if (!name || seen.has(name) || isMarkdownBlockquotePosition(text, start)) {
      continue;
    }
    seen.add(name);
    names.push(name);
  }
  return names;
}

export type SkillTextPart = {
  text: string;
  skill: boolean;
};

/** Split composer text so known `/skill` tokens can be highlighted. */
export function skillTextParts(
  text: string,
  names: ReadonlySet<string>,
): SkillTextPart[] {
  if (!text) return [];
  if (names.size === 0) return [{ text, skill: false }];

  const parts: SkillTextPart[] = [];
  const push = (value: string, skill: boolean) => {
    if (!value) return;
    const last = parts[parts.length - 1];
    if (last && last.skill === skill) {
      last.text += value;
      return;
    }
    parts.push({ text: value, skill });
  };

  SKILL_TOKEN_RE.lastIndex = 0;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = SKILL_TOKEN_RE.exec(text))) {
    const name = match[2];
    const lead = match[1] ?? "";
    const start = match.index + lead.length;
    if (
      !name ||
      !names.has(name) ||
      isMarkdownBlockquotePosition(text, start)
    ) {
      continue;
    }
    const end = start + 1 + name.length;
    push(text.slice(cursor, start), false);
    push(text.slice(start, end), true);
    cursor = end;
  }
  push(text.slice(cursor), false);
  return parts;
}

export function injectSkillPrompt(
  text: string,
  skills: Skill[],
  bodies: Record<string, string>,
): string {
  const blocks: string[] = [];
  const seen = new Set<string>();
  for (const skill of skills) {
    if (seen.has(skill.name)) continue;
    seen.add(skill.name);
    const body = bodies[skill.name]?.trim();
    if (!body) continue;
    blocks.push(`## /${skill.name}\n\n${body}`);
  }
  if (blocks.length === 0) return text;
  return [
    "The user invoked skill(s) with /name. Follow every instruction in each skill body.",
    "",
    blocks.join("\n\n"),
    "",
    "---",
    "",
    text,
  ].join("\n");
}

export type SkillTurnOptions = {
  /**
   * The turn goes to the real Claude Code (Interactive Claude), which already
   * loads `.claude/skills` and plugin skills. Those get a pointer to its Skill
   * tool instead of their whole body, which was resent on every use and
   * filled the context (fork, L-251). The text still cannot start with "/":
   * Interactive Claude refuses slash commands from the composer.
   */
  claudeLoadsSkills?: boolean;
};

function claudeSkillPointer(skill: FileSkill): string {
  return `Claude Code already has this skill. Load it with your Skill tool ("${skill.name}") and follow it. If the tool can't load it, read ${skill.path}.`;
}

export async function applySkillsToTurn(
  text: string,
  context: SkillCatalogContext,
  options: SkillTurnOptions = {},
): Promise<string> {
  if (hasNativeCommands(context.harness)) return text;
  const names = skillNamesInText(text);
  if (names.length === 0) return text;
  const catalog = await loadSkills(context);
  const picked: Array<FileSkill | BuiltinSkill> = [];
  for (const name of names) {
    const skill = catalog.find((item) => item.name === name);
    if (skill?.kind === "file" || skill?.kind === "builtin") {
      picked.push(skill);
    }
  }
  if (picked.length === 0) return text;
  bumpSkillUseCounts(picked.map((skill) => skill.name));
  const bodies: Record<string, string> = {};
  await Promise.all(
    picked.map(async (skill) => {
      bodies[skill.name] =
        // Fork (L-474): a home skill linked into ~/.claude/skills is Claude's
        // too, so it gets the short pointer instead of its full text.
        options.claudeLoadsSkills &&
        skill.kind === "file" &&
        (skill.source === "claude" || skill.claudeVisible === true)
          ? claudeSkillPointer(skill)
          : await readSkillBody(skill);
    }),
  );
  return injectSkillPrompt(text, picked, bodies);
}

type SkillLoader = typeof loadSkills;

/** The app-start sync runs once per launch, from the first warm-up. */
let startupSyncDone = false;

export function warmNativeSkills(
  context: SkillCatalogContext,
  load: SkillLoader = loadSkills,
): void {
  if (!startupSyncDone) {
    startupSyncDone = true;
    // Old local "off" lists move first, so sync never copies a skill the
    // user had turned off before this version.
    // Fork (L-524): takes skills in, pushes nothing. Only a button pushes.
    void migrateDisabledSkills()
      .catch(() => undefined)
      .then(() => syncSkills(context.cwd, true, false))
      .catch(() => undefined);
  }
  if (!hasNativeCommands(context.harness)) return;
  void load(context).catch(() => undefined);
}

export async function readSkillBody(
  skill: FileSkill | BuiltinSkill,
): Promise<string> {
  if (skill.kind === "builtin") return CREATE_SKILL_BODY;
  try {
    // A SKILL.md saved on Windows has CRLF endings. Prompts carry LF only:
    // Interactive Claude refuses a carriage return as a control character.
    return (await readTextFile(skill.path)).replace(/\r\n?/g, "\n");
  } catch {
    return `Skill "${skill.name}" could not be read from ${skill.path}.`;
  }
}

export function slugSkillName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
}

export function isValidSkillName(name: string): boolean {
  return SKILL_NAME_RE.test(name) && name.length <= 64;
}

export function titleFromSkillName(name: string): string {
  return name
    .split("-")
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
}

export function blankSkillMarkdown(name: string): string {
  const title = titleFromSkillName(name);
  const words = name.replace(/-/g, " ");
  return `---
name: ${name}
description: ${title}. Use when the user asks to ${words}.
---

# ${title}

## Instructions

`;
}

export async function createBlankSkill(input: {
  cwd: string;
  name: string;
  scope: "project" | "user";
}): Promise<string> {
  const name = slugSkillName(input.name);
  if (!isValidSkillName(name)) {
    throw new Error("Use a lowercase name with letters, numbers, and hyphens.");
  }
  const root =
    input.scope === "user" || !isLocalProject(input.cwd)
      ? await homeDir()
      : input.cwd;
  const relative = `.agents/skills/${name}`;
  await createPath(root, relative, true);
  const path = joinPath(root, `${relative}/SKILL.md`);
  await writeTextFile(path, blankSkillMarkdown(name));
  invalidateSkills({ cwd: input.cwd });
  invalidateProjectFiles(input.cwd);
  // A skill that was just created exists nowhere else, so this push cannot
  // undo a provider switch (L-524). It still waits for "Use as home", which is
  // what agrees to MonoCode writing into provider folders at all.
  if (loadHomeBannerChoice() === "adopted") {
    void pushSkill(name).catch(() => undefined);
  }
  return path;
}
