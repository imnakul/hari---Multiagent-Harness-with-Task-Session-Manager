import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { projectKey } from "../../../shared/lib/paths";
import { REMOTE_PATH_PREFIX } from "../../../shared/lib/remotePaths";
import {
  loadTabGroupLogos,
  loadTabGroupLogoSources,
  notifyTabGroupLogosChanged,
  saveTabGroupLogo,
  saveTabGroupLogoSource,
  tabGroupLogoDisplayRevision,
} from "../../workspace/model/tabGroups";

export async function pickImageFile(directory: string): Promise<string | null> {
  const selected = await open({
    defaultPath: directory,
    multiple: false,
    directory: false,
    title: "Choose project logo",
    filters: [
      {
        name: "Images",
        extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg"],
      },
    ],
  });
  if (typeof selected === "string" && selected) return selected;
  return null;
}

/**
 * The file a project is about to stop showing, or `null` when it must stay.
 *
 * Logos are filed on disk under a stem derived from the project key, so a logo
 * saved before the keys became paths sits under a stem nothing derives anymore
 * and the stored path is the only handle left to it. Migrated projects that
 * shared a folder name also share that one file, so it only goes when the last
 * project pointing at it lets go.
 */
export function droppableLogoFile(
  logos: Record<string, string>,
  project: string,
  keep?: string,
): string | null {
  const previous = logos[project];
  if (!previous || previous === keep) return null;
  const shared = Object.entries(logos).some(
    ([key, path]) => key !== project && path === previous,
  );
  return shared ? null : previous;
}

async function forgetLogoFile(path: string | null): Promise<void> {
  if (!path) return;
  await invoke("forget_logo_file", { path }).catch(() => undefined);
}

export async function pickAndSetProjectLogo(projectPath: string): Promise<string | null> {
  const sourcePath = await pickImageFile(projectPath);
  if (!sourcePath) return null;
  const project = projectKey(projectPath);
  const logos = loadTabGroupLogos();
  const path = await invoke<string>("save_project_logo", {
    project,
    sourcePath,
  });
  await forgetLogoFile(droppableLogoFile(logos, project, path));
  saveTabGroupLogo(project, path);
  // Picked by hand: a scan of the project leaves it alone.
  saveTabGroupLogoSource(project, null);
  notifyTabGroupLogosChanged();
  return path;
}

/** Removes the logo; a scan of the project won't bring one back (L-428). */
export async function clearProjectLogo(project: string): Promise<void> {
  const stale = droppableLogoFile(loadTabGroupLogos(), project);
  await invoke("remove_project_logo", { project });
  await forgetLogoFile(stale);
  saveTabGroupLogo(project, null);
  saveTabGroupLogoSource(project, "off");
  notifyTabGroupLogosChanged();
}

type DetectedLogo = { path: string; changed: boolean };

function isDetectedLogo(value: unknown): value is DetectedLogo {
  if (!value || typeof value !== "object") return false;
  const { path, changed } = value as Record<string, unknown>;
  return typeof path === "string" && path.length > 0 && typeof changed === "boolean";
}

/**
 * Fork (L-428): shows the logo kept in each project's own folder (a logo,
 * app icon or favicon file) wherever the project's logo shows, unless the user
 * picked a logo or removed it. A found logo is refreshed when the file changes
 * and dropped when it goes. Remote projects are skipped. One scan at a time,
 * the projects one after another; returns whether any logo changed, and
 * announces it once.
 */
export async function detectProjectLogos(paths: readonly string[]): Promise<boolean> {
  let changed = false;
  for (const path of paths) {
    if (!path || path === "~" || path.startsWith(REMOTE_PATH_PREFIX)) continue;
    const project = projectKey(path);
    const source = loadTabGroupLogoSources()[project];
    const current = loadTabGroupLogos()[project];
    if (source === "off" || (current && source !== "found")) continue;
    let found: unknown;
    try {
      found = await invoke("detect_project_logo", { project, projectPath: path });
    } catch (error) {
      console.warn("Project logo scan failed:", error);
      continue;
    }
    // Picked or removed by hand while the scan ran: that choice stands.
    if (
      loadTabGroupLogoSources()[project] !== source ||
      loadTabGroupLogos()[project] !== current
    ) {
      continue;
    }
    if (isDetectedLogo(found)) {
      if (found.path === current && !found.changed) continue;
      saveTabGroupLogo(project, found.path);
      saveTabGroupLogoSource(project, "found");
      changed = true;
    } else if (current) {
      // The project's own logo file is gone, so the copy goes too.
      await invoke("remove_project_logo", { project }).catch(() => undefined);
      saveTabGroupLogo(project, null);
      saveTabGroupLogoSource(project, null);
      changed = true;
    }
  }
  if (changed) notifyTabGroupLogosChanged();
  return changed;
}

/** Looks for the project's own logo again, after the user removed one. */
export async function findProjectLogo(path: string): Promise<boolean> {
  saveTabGroupLogoSource(projectKey(path), null);
  await detectProjectLogos([path]);
  return Boolean(loadTabGroupLogos()[projectKey(path)]);
}

export function projectLogoSrc(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${convertFileSrc(path)}?v=${tabGroupLogoDisplayRevision()}`;
}
