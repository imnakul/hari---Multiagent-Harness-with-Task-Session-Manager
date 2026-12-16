import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { RefreshCw, Search, Sparkles } from "../../../shared/ui/icons";
import { SegmentedSwitch } from "../../../shared/ui/SegmentedSwitch";
import { CreateSkillForm } from "./SkillPicker";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { Modal } from "../../../shared/ui/Modal";
import { Popover } from "../../../shared/ui/Popover";
import {
  deletePath,
  listSkills,
  type DiscoveredSkill,
} from "../../../platform/tauri/fs";
import {
  copySkillToLibrary,
  createBlankSkill,
  deleteSkill,
  invalidateSkills,
  listOffSkills,
  listSkillCopies,
  listSkillDuplicates,
  loadDisabledSkillPaths,
  loadDismissedSimilar,
  loadHomeBannerChoice,
  loadSkillTypes,
  loadSkillUseCounts,
  migrateDisabledSkills,
  pushSkill,
  saveDismissedSimilar,
  saveHomeBannerChoice,
  skillFolderOf,
  saveSkillTypes,
  setSkillEnabledEverywhere,
  setSkillProvider,
  skillDeletePlan,
  skillPlaces,
  SKILLS_CHANGE_EVENT,
  syncSkills,
  type DeleteTarget,
  type DuplicateReport,
  type OffSkill,
  type SkillCopy,
  type SkillPlaces,
  type SkillsSyncReport,
} from "../model/skills";
import {
  EMPTY_SKILL_TYPES,
  SKILL_ICON_IDS,
  SKILL_TYPES,
  SKILL_TYPE_HINTS,
  SKILL_TYPE_LABELS,
  findSimilarSkills,
  skillType,
  skillTypeIsMine,
  skillsContextThousands,
  type SkillIconId,
  type SkillType,
  type SkillTypeStore,
} from "../model/skillTypes";
import { SKILL_ICONS, skillIconFor } from "./skillIcons";
import { SkillPanel, type PanelSkill } from "./SkillPanel";
import { SkillRow } from "./SkillRow";
import { splitInactive } from "../model/skillInactive";
import { SkillInstallPanel } from "./SkillInstallPanel";
import { FixDuplicatesModal } from "./FixDuplicatesModal";
import { categoriseSkills } from "../../../integrations/harness/core/skillTypeHelper";
import { openPathWithDefaultApp } from "../../../platform/tauri/fs";

type Lock = "plugin" | "synced" | null;

/** Fork (L-538): Inactive holds library-only and turned-off skills. */
type SkillTab = SkillType | "all" | "inactive";

type Entry = {
  skill: DiscoveredSkill;
  providers: string[];
  /** The raw folder sources behind `providers`, for the provider marks. */
  sources: string[];
  paths: string[];
  lock: Lock;
  hidden: boolean;
};

const EMPTY_DUPLICATES: DuplicateReport = {
  different: [],
  identical: [],
  editedOutside: [],
};

const lockOf = (path: string): Lock => {
  const normal = path.replace(/\\/g, "/");
  if (/\/plugins\//.test(normal)) return "plugin";
  if (/\/skills\/synced\//.test(normal)) return "synced";
  return null;
};

const providerLabel = (source: string): string =>
  source === "agents"
    ? "Agents"
    : source.charAt(0).toUpperCase() + source.slice(1);

const errorText = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

/** Inspect and manage file skills: on/off, steps, copies and duplicates. */
export function SkillsPage({
  cwd,
  header,
}: {
  cwd: string;
  header?: ReactNode;
}): ReactNode {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  // Fork (L-526): the preview dialog centres on this pane, not on the window.
  const pageRef = useRef<HTMLDivElement>(null);
  const previewOpener = useRef<string | null>(null);
  const previewButtons = useRef(new Map<string, HTMLButtonElement>());
  const filterInput = useRef<HTMLInputElement>(null);
  const closePreview = useRef<HTMLButtonElement>(null);
  const addSkillButton = useRef<HTMLButtonElement>(null);
  const sortAbort = useRef<AbortController | null>(null);
  const [skills, setSkills] = useState<DiscoveredSkill[] | null>(null);
  const [copies, setCopies] = useState<SkillCopy[]>([]);
  const [offSkills, setOffSkills] = useState<OffSkill[]>([]);
  const [types, setTypes] = useState<SkillTypeStore>(EMPTY_SKILL_TYPES);
  // The row opened in place, by SKILL.md path.
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [sorting, setSorting] = useState<string | null>(null);
  const [picking, setPicking] = useState<{
    name: string;
    what: "type" | "icon";
    anchor: HTMLElement;
  } | null>(null);
  // Fork (L-524): where each opened skill lives, by skill name.
  const [places, setPlaces] = useState<Record<string, SkillPlaces>>({});
  const [placesBusy, setPlacesBusy] = useState<ReadonlySet<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<{
    name: string;
    targets: DeleteTarget[];
    includeProject: boolean;
  } | null>(null);
  const [duplicates, setDuplicates] = useState(EMPTY_DUPLICATES);
  const [syncReport, setSyncReport] = useState<SkillsSyncReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /**
   * Fork (L-526): the type shown. One tab per type instead of a column of
   * folding sections, so the list starts at the top of the page.
   */
  const [tab, setTab] = useState<SkillTab>("all");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [hiddenPaths, setHiddenPaths] = useState<string[]>(() =>
    loadDisabledSkillPaths(),
  );
  const [useCounts, setUseCounts] = useState(() => loadSkillUseCounts());
  const [dismissed, setDismissed] = useState(() => loadDismissedSimilar());
  const [banner, setBanner] = useState(() => loadHomeBannerChoice());
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [panel, setPanel] = useState<{
    path: string;
    name: string;
    off: boolean;
    open: boolean;
  } | null>(null);
  const panelOpen = panel?.open === true;

  const rescan = useCallback((): void => {
    invalidateSkills();
    setReload((value) => value + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setSkills(null);
    setError(null);
    void (async () => {
      await migrateDisabledSkills().catch(() => undefined);
      if (cancelled) return;
      setHiddenPaths(loadDisabledSkillPaths());
      setUseCounts(loadSkillUseCounts());
      try {
        const next = await listSkills(cwd);
        if (cancelled) return;
        setSkills(next);
      } catch (err: unknown) {
        if (!cancelled) setError(errorText(err));
        return;
      }
      // Fork (L-524): takes skills in; pushing out is the Sync button's job.
      const report = await syncSkills(cwd, true, false).catch(() => null);
      if (cancelled) return;
      setSyncReport(report);
      const [nextCopies, nextOff, nextTypes, nextDuplicates] = await Promise.all([
        listSkillCopies(cwd).catch((): SkillCopy[] => []),
        listOffSkills().catch((): OffSkill[] => []),
        loadSkillTypes().catch((): SkillTypeStore => EMPTY_SKILL_TYPES),
        listSkillDuplicates(cwd).catch(() => EMPTY_DUPLICATES),
      ]);
      if (cancelled) return;
      setCopies(nextCopies);
      setOffSkills(nextOff);
      setTypes(nextTypes);
      setDuplicates(nextDuplicates);
    })();
    return () => {
      cancelled = true;
    };
  }, [cwd, reload]);

  useEffect(() => {
    const onChange = (): void => {
      setHiddenPaths(loadDisabledSkillPaths());
      setUseCounts(loadSkillUseCounts());
    };
    window.addEventListener(SKILLS_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(SKILLS_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => () => sortAbort.current?.abort(), []);

  useEffect(() => {
    if (!panelOpen) return;
    closePreview.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      setPanel(null);
    };
    // Handle body focus after controls, before Settings' window listener.
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      // A rescan replaces card elements, so restore by skill and trigger identity.
      const opener = previewButtons.current.get(previewOpener.current ?? "");
      const target = opener ?? filterInput.current;
      if (target?.isConnected) target.focus();
    };
  }, [panelOpen]);

  const entries = useMemo((): Entry[] => {
    const byName = new Map<string, SkillCopy[]>();
    for (const copy of copies) {
      byName.set(copy.name, [...(byName.get(copy.name) ?? []), copy]);
    }
    return (skills ?? []).map((skill) => {
      const same = byName.get(skill.name) ?? [];
      const sources = [
        ...new Set([skill.source, ...same.map((copy) => copy.source)]),
      ];
      const providers = sources.map(providerLabel);
      const paths = [...new Set([skill.path, ...same.map((copy) => copy.path)])];
      const lock = lockOf(skill.path);
      return {
        skill,
        providers,
        sources,
        paths,
        lock,
        hidden: !lock && hiddenPaths.includes(skill.path),
      };
    });
  }, [skills, copies, hiddenPaths]);

  const needle = query.trim().toLowerCase();
  const matches = (skill: {
    name: string;
    description: string;
    source: string;
    path: string;
  }): boolean =>
    !needle ||
    skill.name.toLowerCase().includes(needle) ||
    skill.description.toLowerCase().includes(needle) ||
    skill.source.toLowerCase().includes(needle) ||
    skill.path.toLowerCase().includes(needle);
  const filtered = useMemo(
    () => entries.filter((entry) => matches(entry.skill)),
    [entries, needle],
  );
  const filteredOff = offSkills.filter(matches);
  // Fork (L-538): library-only skills sit in the Inactive tab, not in All.
  const { active: activeFiltered, inactive: inactiveFiltered } = useMemo(
    () => splitInactive(filtered),
    [filtered],
  );
  const inactiveCount = inactiveFiltered.length + filteredOff.length;

  const onEntries = entries.filter((entry) => !entry.hidden);
  const similar = useMemo(
    () =>
      findSimilarSkills(
        entries
          .filter((entry) => !entry.lock && !entry.hidden)
          .map((entry) => entry.skill),
        dismissed,
      ),
    [entries, dismissed],
  );
  // Fork (L-526): only real clashes are counted — one name, two different
  // files. Look-alike names are shown inside Fix, never as a warning here.
  const duplicateCount = duplicates.different.length;

  const similarEntries = similar.map((names) =>
    names.flatMap((name) => {
      const found = entries.find((entry) => entry.skill.name === name);
      return found ? [{ name, path: found.skill.path }] : [];
    }),
  );

  const typeOf = (skill: Pick<DiscoveredSkill, "name" | "description">): SkillType =>
    skillType(skill, types);

  const saveTypes = (next: SkillTypeStore): void => {
    setTypes(next);
    void saveSkillTypes(next).catch((err: unknown) =>
      setActionError(`Could not save that. ${errorText(err)}`),
    );
  };

  /** A type the user picked by hand. It outranks anything the AI works out. */
  const onType = (name: string, type: SkillType): void =>
    saveTypes({ ...types, types: { ...types.types, [name]: type } });

  const onIcon = (name: string, icon: SkillIconId): void =>
    saveTypes({ ...types, icons: { ...types.icons, [name]: icon } });

  const openFile = (path: string): void => {
    void openPathWithDefaultApp(path).catch((err: unknown) =>
      setActionError(`Could not open the file. ${errorText(err)}`),
    );
  };

  const run = (work: Promise<unknown>, done: string): void => {
    setBusy(true);
    setActionError(null);
    void work
      .then(() => {
        setNotice(done);
        setPanel(null);
        rescan();
      })
      .catch((err: unknown) => setActionError(errorText(err)))
      .finally(() => setBusy(false));
  };

  // Deletes the folder of each SKILL.md copy. The modal stays open on a copy
  // that is left, and closes when none are.
  const onDeleteCopies = (skill: PanelSkill, paths: string[]): void => {
    const folders = paths.map(skillFolderOf);
    if (folders.some((folder) => folder === null)) {
      setActionError("That skill's folder can't be deleted safely from here.");
      return;
    }
    setBusy(true);
    setActionError(null);
    void (async () => {
      for (const folder of folders) await deletePath(folder!);
    })()
      .then(() => {
        const left = skill.paths.filter((path) => !paths.includes(path));
        setNotice(
          left.length === 0
            ? `Deleted ${skill.name}.`
            : `Deleted ${paths.length === 1 ? "one copy" : `${paths.length} copies`} of ${skill.name}.`,
        );
        setPanel((current) =>
          current && left.length > 0 ? { ...current, path: left[0] } : null,
        );
        rescan();
      })
      .catch((err: unknown) => {
        setActionError(errorText(err));
        rescan();
      })
      .finally(() => setBusy(false));
  };

  const onSetEnabled = (name: string, enabled: boolean): void =>
    run(
      setSkillEnabledEverywhere(cwd, name, enabled),
      enabled ? `${name} is on.` : `${name} is off.`,
    );

  /** Fork (L-524): reads where one skill lives, for the opened row. */
  // Names being read right now, known before the next render (a focus and
  // the click after it land in the same tick).
  const placesReading = useRef(new Set<string>());
  const loadPlaces = useCallback(
    async (name: string): Promise<void> => {
      placesReading.current.add(name);
      setPlacesBusy((current) => new Set(current).add(name));
      try {
        const found = await skillPlaces(cwd, name);
        setPlaces((current) => ({ ...current, [name]: found }));
      } catch {
        // The row just shows no switches; the page error stays for actions.
      } finally {
        placesReading.current.delete(name);
        setPlacesBusy((current) => {
          const next = new Set(current);
          next.delete(name);
          return next;
        });
      }
    },
    [cwd],
  );

  /** Pushes one skill to every provider folder. */
  const onRowSync = (name: string): void => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    void pushSkill(name)
      .then(async (report) => {
        const copied = report.copied.length + (report.linked?.length ?? 0);
        setNotice(
          copied === 0
            ? `Every provider already had ${name}.`
            : `Added ${name} to ${copied} provider folder${copied === 1 ? "" : "s"}.`,
        );
        await loadPlaces(name);
      })
      .catch((err: unknown) => setActionError(errorText(err)))
      .finally(() => {
        setBusy(false);
        rescan();
      });
  };

  /** One provider switch: on copies from the library, off deletes there. */
  const onProvider = (name: string, provider: string, on: boolean): void => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    void setSkillProvider(name, provider, on)
      .then(async () => {
        setNotice(
          on
            ? `${name} is in ${provider} again.`
            : `Removed ${name} from ${provider}. Your library still has it.`,
        );
        await loadPlaces(name);
      })
      .catch((err: unknown) => setActionError(errorText(err)))
      .finally(() => {
        setBusy(false);
        rescan();
      });
  };

  /** Takes a project-only skill into the library so Sync can reach it. */
  const onCopyToLibrary = (name: string): void => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    void copySkillToLibrary(cwd, name)
      .then(async () => {
        setNotice(`Copied ${name} into your library.`);
        await loadPlaces(name);
      })
      .catch((err: unknown) => setActionError(errorText(err)))
      .finally(() => {
        setBusy(false);
        rescan();
      });
  };

  /** Delete asks first, listing every folder it would remove. */
  const onAskDelete = (name: string): void => {
    setBusy(true);
    setActionError(null);
    void skillDeletePlan(cwd, name)
      .then((targets) => {
        if (targets.length === 0) {
          setNotice(`${name} is not in any folder MonoCode manages.`);
          return;
        }
        setConfirmDelete({ name, targets, includeProject: false });
      })
      .catch((err: unknown) => setActionError(errorText(err)))
      .finally(() => setBusy(false));
  };

  const onConfirmDelete = (): void => {
    const ask = confirmDelete;
    if (!ask) return;
    setBusy(true);
    setActionError(null);
    void deleteSkill(cwd, ask.name, ask.includeProject)
      .then((gone) => {
        setConfirmDelete(null);
        setOpenRow(null);
        setNotice(
          `Deleted ${ask.name} from ${gone.length} folder${gone.length === 1 ? "" : "s"}.`,
        );
      })
      .catch((err: unknown) => setActionError(errorText(err)))
      .finally(() => {
        setBusy(false);
        rescan();
      });
  };

  const onOpen = (
    skill: { path: string; name: string },
    trigger: "name" | "icon",
    off = false,
  ): void => {
    previewOpener.current = `${trigger}:${skill.path}`;
    setPanel({ path: skill.path, name: skill.name, off, open: true });
  };

  const registerButton =
    (key: string) =>
    (button: HTMLButtonElement | null): void => {
      if (button) previewButtons.current.set(key, button);
      else previewButtons.current.delete(key);
    };

  const panelSkill = ((): PanelSkill | null => {
    if (!panel) return null;
    if (panel.off) {
      const off = offSkills.find((item) => item.path === panel.path);
      return {
        name: panel.name,
        description: off?.description ?? "",
        path: panel.path,
        paths: [panel.path],
        providers: [],
        locked: null,
        hidden: false,
        off: true,
      };
    }
    const entry = entries.find((item) => item.skill.path === panel.path);
    return {
      name: panel.name,
      description: entry?.skill.description ?? "",
      path: panel.path,
      paths: entry?.paths ?? [panel.path],
      providers: entry?.providers ?? [],
      locked: entry?.lock ?? null,
      hidden: entry?.hidden ?? false,
      off: false,
    };
  })();

  const onCreate = (name: string, scope: "project" | "user"): void => {
    setBusy(true);
    setCreateError(null);
    void createBlankSkill({ cwd, name, scope })
      .then(() => {
        window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
        setAdding(false);
        rescan();
      })
      .catch((err: unknown) => setCreateError(errorText(err)))
      .finally(() => setBusy(false));
  };

  const onUseAsHome = (): void => {
    setBusy(true);
    setActionError(null);
    void syncSkills(cwd, true, true)
      .then((report) => {
        saveHomeBannerChoice("adopted");
        setBanner("adopted");
        setNotice(
          report.adopted.length > 0
            ? `Copied ${report.adopted.length} skill${report.adopted.length === 1 ? "" : "s"} into ~/.agents/skills.`
            : "~/.agents/skills is now the home for your skills.",
        );
        rescan();
      })
      .catch((err: unknown) => setActionError(errorText(err)))
      .finally(() => setBusy(false));
  };

  /**
   * Fork (L-520, L-521): the one button that does both halves of the job —
   * every folder gets every skill, then the AI helper sorts whatever the user
   * has not sorted by hand. Order matters: skills are taken in first, so the
   * sort sees the full list and nothing is pushed out before it is adopted.
   */
  const onSyncAndSort = (): void => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    const controller = new AbortController();
    sortAbort.current?.abort();
    sortAbort.current = controller;
    void (async () => {
      const report = await syncSkills(cwd, true, true);
      saveHomeBannerChoice("adopted");
      setBanner("adopted");
      setSyncReport(report);
      const fresh = await listSkills(cwd).catch(() => skills ?? []);
      const mine = await loadSkillTypes().catch(() => types);
      const pending = fresh
        .filter((skill) => !skillTypeIsMine(skill.name, mine))
        .map((skill) => ({ name: skill.name, description: skill.description }));
      const copied = report.copied.length + (report.linked?.length ?? 0);
      const synced =
        copied === 0
          ? "Every provider already had your skills"
          : `Copied ${copied} skill${copied === 1 ? "" : "s"} to your providers`;
      if (pending.length === 0) {
        setNotice(`${synced}. Every skill already has a type you chose.`);
        return;
      }
      setSorting(`Sorting ${pending.length} skills with AI…`);
      const outcome = await categoriseSkills({
        skills: pending,
        cwd,
        signal: controller.signal,
        onProgress: ({ done, total }) => setSorting(`Sorted ${done} of ${total}…`),
      });
      if (controller.signal.aborted) return;
      if (!outcome.ok) {
        setNotice(`${synced}.`);
        if (!outcome.cancelled) setActionError(outcome.message);
        return;
      }
      const sorted = Object.keys(outcome.choices).length;
      // Saved before the rescan, so the reload reads the sorted types back.
      const merged = { ...mine, auto: { ...mine.auto, ...outcome.choices } };
      setTypes(merged);
      await saveSkillTypes(merged);
      setNotice(
        `${synced}. Sorted ${sorted} skill${sorted === 1 ? "" : "s"} with AI.`,
      );
    })()
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setActionError(errorText(err));
      })
      .finally(() => {
        if (sortAbort.current === controller) sortAbort.current = null;
        setSorting(null);
        setBusy(false);
        rescan();
      });
  };

  /** Loads where a skill lives once, ahead of opening its row. */
  const warmPlaces = (name: string): void => {
    if (places[name] || placesReading.current.has(name)) return;
    void loadPlaces(name);
  };

  const toggleRow = (skill: { path: string; name: string }): void => {
    const opening = openRow !== skill.path;
    setOpenRow(opening ? skill.path : null);
    if (!opening) return;
    // Already loaded (usually on hover): refresh after the reveal so the row
    // doesn't change height while it grows.
    if (places[skill.name]) setTimeout(() => void loadPlaces(skill.name), 300);
    else if (!placesReading.current.has(skill.name)) void loadPlaces(skill.name);
  };

  // Rows are memoized and keep the handlers from their last render (SkillRow
  // `sameRow`), so each handler calls the page's latest function through here.
  const live = useRef({
    onRowSync, onAskDelete, onProvider, onCopyToLibrary, onOpen, openFile,
    onSetEnabled, warmPlaces, toggleRow,
  });
  live.current = {
    onRowSync, onAskDelete, onProvider, onCopyToLibrary, onOpen, openFile,
    onSetEnabled, warmPlaces, toggleRow,
  };

  const row = (entry: Entry, key: string): ReactNode => {
    const { skill } = entry;
    const type = typeOf(skill);
    const selected = panel?.path === skill.path;
    return (
      <SkillRow
        key={key}
        icon={skillIconFor(skill.name, types, type)}
        name={skill.name}
        description={skill.description}
        providers={entry.providers}
        sources={entry.sources}
        type={type}
        typeIsMine={skillTypeIsMine(skill.name, types)}
        path={skill.path}
        lock={entry.lock}
        hidden={entry.hidden}
        uses={useCounts[skill.name] ?? null}
        open={openRow === skill.path}
        previewOpen={selected && panelOpen}
        busy={busy}
        draggable
        nameRef={registerButton(`name:${skill.path}`)}
        eyeRef={registerButton(`icon:${skill.path}`)}
        places={places[skill.name] ?? null}
        placesBusy={placesBusy.has(skill.name)}
        onSync={() => live.current.onRowSync(skill.name)}
        onDelete={() => live.current.onAskDelete(skill.name)}
        onProvider={(provider, on) =>
          live.current.onProvider(skill.name, provider, on)
        }
        onCopyToLibrary={
          places[skill.name]?.library === null &&
          (places[skill.name]?.project.length ?? 0) > 0
            ? () => live.current.onCopyToLibrary(skill.name)
            : null
        }
        onDragStart={() => setOpenRow(null)}
        onWarm={() => live.current.warmPlaces(skill.name)}
        onToggle={() => live.current.toggleRow(skill)}
        onPreview={(from) => live.current.onOpen(skill, from)}
        onOpenFile={() => live.current.openFile(skill.path)}
        onPickType={(anchor) => setPicking({ name: skill.name, what: "type", anchor })}
        onPickIcon={(anchor) => setPicking({ name: skill.name, what: "icon", anchor })}
        onTurnOff={
          entry.lock ? null : () => live.current.onSetEnabled(skill.name, false)
        }
      />
    );
  };

  const rowList = (list: Entry[], prefix = ""): ReactNode => (
    <ul className="divide-y divide-content/5 overflow-hidden rounded-xl border border-content/10 bg-content/3">
      {list.map((entry) => row(entry, `${prefix}${entry.skill.path}`))}
    </ul>
  );

  const inTab =
    tab === "all"
      ? activeFiltered
      : tab === "inactive"
        ? inactiveFiltered
        : activeFiltered.filter((entry) => typeOf(entry.skill) === tab);

  const typeTabs = (
    <div className="scrollbar-none -mx-1 overflow-x-auto px-1 pb-3">
      <div className="w-max">
        <SegmentedSwitch<SkillTab>
          ariaLabel="Skill types"
          size="md"
          value={tab}
          onChange={setTab}
          onOptionDrop={(id, event) => {
            const name = event.dataTransfer.getData("text/plain");
            if (name && id !== "all" && id !== "inactive") onType(name, id);
          }}
          options={[
            { id: "all", label: "All", count: activeFiltered.length },
            ...SKILL_TYPES.map((type) => ({
              id: type,
              label: SKILL_TYPE_LABELS[type],
              count: activeFiltered.filter((entry) => typeOf(entry.skill) === type).length,
            })),
            ...(inactiveCount > 0 || tab === "inactive"
              ? [
                  {
                    id: "inactive" as const,
                    label: "Inactive",
                    count: inactiveCount,
                    tone: "warn" as const,
                  },
                ]
              : []),
          ]}
        />
      </div>
    </div>
  );

  const offGrid = (
    <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
      {filteredOff.map((off) => (
        <div
          key={off.path}
          className="rounded-lg border border-content/10 px-2.5 py-2 opacity-70"
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              title={`Preview ${off.name}`}
              ref={registerButton(`name:${off.path}`)}
              onClick={() => onOpen(off, "name", true)}
              className="mr-auto min-w-0 truncate rounded text-left font-sans text-[13px] font-medium text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {off.name}
            </button>
            <SecondaryButton
              aria-label={`Turn on ${off.name}`}
              disabled={busy}
              onClick={() => onSetEnabled(off.name, true)}
            >
              Turn on
            </SecondaryButton>
          </div>
          <p className="mt-0.5 truncate text-[12px] text-content/45">
            {providerLabel(off.source)}
          </p>
        </div>
      ))}
    </div>
  );

  const inactiveList = (
    <section aria-label="Inactive skills" className="space-y-4">
      <p className="px-1 text-[12px] text-content/35">
        In your library (~/.agents/skills) but not copied to Claude Code or
        OpenCode, plus skills you turned off. Codex and Antigravity read the
        library folder directly, so they still see library skills. Turn one
        on for a provider from its row.
      </p>
      {inactiveFiltered.length > 0 ? (
        <div className="space-y-2">
          <h3 className="px-1 text-[12px] font-medium text-content/55">
            Only in the library{" "}
            <span className="font-normal text-content/35 tabular-nums">
              {inactiveFiltered.length}
            </span>
          </h3>
          {rowList(inactiveFiltered, "inactive:")}
        </div>
      ) : null}
      {filteredOff.length > 0 ? (
        <div className="space-y-2">
          <h3 className="px-1 text-[12px] font-medium text-content/55">
            Turned off{" "}
            <span className="font-normal text-content/35 tabular-nums">
              {filteredOff.length}
            </span>
          </h3>
          {offGrid}
        </div>
      ) : null}
      {inactiveCount === 0 ? (
        <p className="rounded-xl border border-dashed border-content/15 px-3 py-4 text-[12px] text-content/35">
          Every skill is active.
        </p>
      ) : null}
    </section>
  );

  const typeList = tab === "inactive" ? inactiveList : (
    <section aria-label={tab === "all" ? "All skills" : `${SKILL_TYPE_LABELS[tab]} skills`}>
      {tab === "all" ? null : (
        <p className="px-1 pb-2 text-[12px] text-content/35">{SKILL_TYPE_HINTS[tab]}</p>
      )}
      {inTab.length === 0 ? (
        <p className="rounded-xl border border-dashed border-content/15 px-3 py-4 text-[12px] text-content/35">
          {tab === "all"
            ? inactiveCount > 0 && filtered.length > 0
              ? "No active skills match. The rest are in Inactive."
              : "No matching skills"
            : `Nothing in ${SKILL_TYPE_LABELS[tab]} yet. Drag a skill onto this tab to put it here.`}
        </p>
      ) : (
        rowList(inTab, `${tab}:`)
      )}
    </section>
  );

  const contextK = skillsContextThousands(
    onEntries.map((entry) => entry.skill),
  );

  return (
    <div className="@container/skills flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-row">
        <div
          ref={(el) => {
            pageRef.current = el;
            lockOverscroll(el);
          }}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
        >
          <div className="mx-auto w-full max-w-5xl px-8 py-8">
            {header}
            <div className="flex items-end gap-4 pb-2.5">
              <div className="min-w-0 flex-1">
                <h2 className="text-[13px] font-semibold text-content">
                  Your skills
                </h2>
                <p className="mt-1 text-[12px] leading-relaxed text-content/45">
                  {skills == null
                    ? "Reading your skill folders…"
                    : `${filtered.length} ${filtered.length === 1 ? "skill" : "skills"}.`}{" "}
                  Nothing syncs on its own: syncing adds every skill to every
                  provider, including ones you switched off for a skill.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 pb-0.5">
                {duplicateCount > 0 ? (
                  <SecondaryButton onClick={() => setFixing(true)}>
                    ⚠ {duplicateCount} duplicate{duplicateCount === 1 ? "" : "s"} · Fix
                  </SecondaryButton>
                ) : similar.length > 0 ? (
                  <SecondaryButton onClick={() => setFixing(true)}>
                    {similar.length} look-alike name{similar.length === 1 ? "" : "s"}
                  </SecondaryButton>
                ) : null}
                <SecondaryButton
                  disabled={busy || skills === null}
                  onClick={onSyncAndSort}
                  title="Copy your skills to every provider, then let the AI helper sort them by type"
                >
                  <Sparkles className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {sorting ?? "Sync & sort"}
                </SecondaryButton>
                <SecondaryButton
                  aria-label={installing ? "Close install form" : "Install skill"}
                  disabled={busy}
                  onClick={() => setInstalling((value) => !value)}
                  title="Install a skill with the Skills CLI"
                >
                  {installing ? "Close install" : "Install"}
                </SecondaryButton>
                <SecondaryButton
                  aria-label={adding ? "Close skill form" : "Add skill"}
                  ref={addSkillButton}
                  disabled={busy}
                  onClick={() => {
                    setAdding((value) => !value);
                    setCreateError(null);
                  }}
                  title="Create a starter SKILL.md you can edit"
                >
                  {adding ? "Close" : "Add skill"}
                </SecondaryButton>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pb-3">
              <label className="flex h-7 w-52 min-w-0 flex-1 items-center gap-2 rounded-md border border-content/10 px-2 text-content/45 focus-within:border-content/20">
                <Search className="size-3.5 shrink-0" strokeWidth={1.75} />
                <input
                  ref={filterInput}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Filter"
                  aria-label="Filter skills"
                  spellCheck={false}
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/35"
                />
              </label>
              <button
                type="button"
                aria-label="Refresh skills"
                title="Rescan skill folders"
                disabled={skills === null && !error}
                onClick={() => {
                  window.dispatchEvent(new Event(SKILLS_CHANGE_EVENT));
                  rescan();
                }}
                className="grid size-7 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
              >
                <RefreshCw className="size-3.5" strokeWidth={1.75} />
              </button>
            </div>
            {banner === "pending" && skills !== null ? (
              <div
                role="region"
                aria-label="Skills home"
                className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-content/10 bg-content/[0.03] px-3 py-2 text-[12px] text-content/70"
              >
                <span className="min-w-0 flex-1">
                  Keep one copy of your skills in ~/.agents/skills and MonoCode
                  copies them to each provider.
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onUseAsHome}
                  className="primary-action flex shrink-0 items-center rounded-md border border-transparent px-2.5 py-1 text-[12px] focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default"
                >
                  Use as home
                </button>
                <SecondaryButton
                  onClick={() => {
                    saveHomeBannerChoice("later");
                    setBanner("later");
                  }}
                >
                  Not now
                </SecondaryButton>
              </div>
            ) : null}

            {installing ? (
              <SkillInstallPanel
                busy={busy}
                onDone={(message) => {
                  setNotice(message);
                  rescan();
                }}
                onClose={() => setInstalling(false)}
              />
            ) : null}

            {adding ? (
              <div className="mb-4 overflow-hidden rounded-lg border border-content/10 bg-content/[0.03]">
                <CreateSkillForm
                  key={cwd}
                  query={query}
                  cwd={cwd}
                  monospace={false}
                  error={createError}
                  busy={busy}
                  onCancel={() => {
                    setAdding(false);
                    setCreateError(null);
                    addSkillButton.current?.focus();
                  }}
                  onCreate={onCreate}
                />
              </div>
            ) : null}

            {actionError ? (
              <p role="alert" className="pb-3 text-[12px] text-red-400">
                {actionError}
              </p>
            ) : null}
            {notice ? (
              <p role="status" className="pb-3 text-[12px] text-content/60">
                {notice}
              </p>
            ) : null}

            {error ? (
              <p role="alert" className="text-[12px] text-red-400">
                {error}
              </p>
            ) : skills == null ? (
              <p className="text-[12px] text-content/45">Loading skills…</p>
            ) : filtered.length === 0 && filteredOff.length === 0 ? (
              <p className="px-1 py-3 text-[12px] text-content/45">
                {skills.length === 0 && offSkills.length === 0
                  ? "No skills found."
                  : "No matching skills"}
              </p>
            ) : (
              <>
                {typeTabs}
                {typeList}
              </>
            )}

            {syncReport && syncReport.editedOutside.length > 0 ? (
              <section aria-label="Edited outside MonoCode" className="mt-5 space-y-1">
                <h3 className="text-[13px] font-semibold text-content">
                  Edited outside MonoCode
                </h3>
                <p className="text-[12px] text-content/50">
                  These differ from ~/.agents/skills, so MonoCode kept them as separate copies instead of links:{" "}
                  {syncReport.editedOutside.join(", ")}.
                </p>
              </section>
            ) : null}
            {syncReport && syncReport.conflicts.length > 0 ? (
              <p className="mt-3 text-[12px] text-content/50">
                Different copies were not adopted: {syncReport.conflicts.join(", ")}.
                Use Fix duplicates to choose.
              </p>
            ) : null}

            {skills !== null ? (
              <p className="pt-4 text-[12px] text-content/40 tabular-nums">
                Skills on: {onEntries.length} · ~{contextK}k context loaded into
                every chat
              </p>
            ) : null}
          </div>
        </div>
        {panel && panelSkill ? (
          <Modal
            title={panelSkill.name}
            size="lg"
            fitViewport
            minimalHeader
            hideClose
            className="h-[min(860px,calc(100dvh-48px))]"
            glass="panel"
            centerOn={pageRef}
            onClose={() => setPanel(null)}
          >
            <SkillPanel
              skill={panelSkill}
              busy={busy}
              closeRef={closePreview}
              onToggle={(on) => onSetEnabled(panelSkill.name, on)}
              onDelete={(paths) => onDeleteCopies(panelSkill, paths)}
              onClose={() => setPanel(null)}
              onError={setActionError}
            />
          </Modal>
        ) : null}
      </div>
      {picking ? (
        <Popover
          anchor={picking.anchor}
          side="bottom"
          align="end"
          width={picking.what === "type" ? 240 : 268}
          onDismiss={() => setPicking(null)}
        >
          {picking.what === "type" ? (
            <div
              role="dialog"
              aria-label={`Type for ${picking.name}`}
              className="flex flex-col gap-0.5 p-1.5"
            >
              {SKILL_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    onType(picking.name, type);
                    setPicking(null);
                  }}
                  className="flex items-center gap-2 rounded-md px-2 py-1 text-left text-[12px] text-content/70 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {SKILL_TYPE_LABELS[type]}
                  </span>
                  {types.types[picking.name] === type ? (
                    <span className="shrink-0 text-[10px] text-content/40">
                      Yours
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : (
            <div
              role="dialog"
              aria-label={`Icon for ${picking.name}`}
              className="grid grid-cols-8 gap-0.5 p-1.5"
            >
              {SKILL_ICON_IDS.map((id) => {
                const Glyph = SKILL_ICONS[id];
                const chosen = types.icons[picking.name] === id;
                return (
                  <button
                    key={id}
                    type="button"
                    title={id}
                    aria-label={id}
                    onClick={() => {
                      onIcon(picking.name, id);
                      setPicking(null);
                    }}
                    className={`grid size-7 place-items-center rounded-md text-content/60 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${chosen ? "bg-content/15 text-content" : ""}`}
                  >
                    <Glyph className="size-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </Popover>
      ) : null}
      {confirmDelete ? (
        <Modal
          title={`Delete ${confirmDelete.name}?`}
          size="sm"
          onClose={() => setConfirmDelete(null)}
        >
          <div className="space-y-3 p-4 text-[12px]">
            <p className="text-content/70">
              This removes these folders. It cannot be undone.
            </p>
            <ul className="max-h-56 space-y-1 overflow-y-auto">
              {confirmDelete.targets
                .filter((target) => target.kind !== "project")
                .map((target) => (
                  <li
                    key={target.path}
                    className="truncate font-mono text-[11px] text-content/55"
                    title={target.path}
                  >
                    {target.path}
                  </li>
                ))}
            </ul>
            {confirmDelete.targets.some((target) => target.kind === "project") ? (
              <label className="flex items-start gap-2 text-[12px] text-content/70">
                <input
                  type="checkbox"
                  checked={confirmDelete.includeProject}
                  onChange={(event) =>
                    setConfirmDelete((current) =>
                      current
                        ? { ...current, includeProject: event.target.checked }
                        : current,
                    )
                  }
                  className="mt-0.5"
                />
                <span>
                  Also delete the copies inside this project:
                  {confirmDelete.targets
                    .filter((target) => target.kind === "project")
                    .map((target) => (
                      <span
                        key={target.path}
                        className="mt-0.5 block truncate font-mono text-[11px] text-content/45"
                        title={target.path}
                      >
                        {target.path}
                      </span>
                    ))}
                </span>
              </label>
            ) : null}
            <div className="flex justify-end gap-2">
              <SecondaryButton onClick={() => setConfirmDelete(null)}>
                Keep it
              </SecondaryButton>
              <SecondaryButton
                danger
                aria-label="Confirm delete"
                disabled={busy}
                onClick={onConfirmDelete}
              >
                Delete
              </SecondaryButton>
            </div>
          </div>
        </Modal>
      ) : null}
      {fixing ? (
        <FixDuplicatesModal
          report={duplicates}
          similar={similarEntries}
          onClose={() => setFixing(false)}
          onChanged={(message) => {
            setNotice(message);
            rescan();
          }}
          onDismiss={(key) => {
            const next = new Set(dismissed).add(key);
            saveDismissedSimilar(next);
            setDismissed(next);
          }}
          onError={setActionError}
        />
      ) : null}
    </div>
  );
}

