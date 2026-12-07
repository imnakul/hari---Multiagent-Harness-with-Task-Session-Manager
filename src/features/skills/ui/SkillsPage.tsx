import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChevronDown, Eye, RefreshCw, Search } from "../../../shared/ui/icons";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { CreateSkillForm } from "./SkillPicker";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { SegmentedSwitch } from "../../../shared/ui/SegmentedSwitch";
import { Modal } from "../../../shared/ui/Modal";
import {
  deletePath,
  listSkills,
  type DiscoveredSkill,
} from "../../../platform/tauri/fs";
import {
  createBlankSkill,
  invalidateSkills,
  listOffSkills,
  listSkillCopies,
  listSkillDuplicates,
  loadDisabledSkillPaths,
  loadDismissedSimilar,
  loadHomeBannerChoice,
  loadSkillSteps,
  loadSkillUseCounts,
  migrateDisabledSkills,
  saveDismissedSimilar,
  saveHomeBannerChoice,
  skillFolderOf,
  saveSkillSteps,
  setSkillEnabledEverywhere,
  SKILLS_CHANGE_EVENT,
  syncSkills,
  type DuplicateReport,
  type OffSkill,
  type SkillCopy,
  type SkillsSyncReport,
} from "../model/skills";
import {
  SKILL_STEPS,
  SKILL_STEP_LABELS,
  findSimilarSkills,
  skillStep,
  skillsContextThousands,
  type SkillStep,
} from "../model/skillSteps";
import { SkillPanel, type PanelSkill } from "./SkillPanel";
import { FixDuplicatesModal } from "./FixDuplicatesModal";

type View = "step" | "provider" | "used";
type Lock = "plugin" | "synced" | null;

type Entry = {
  skill: DiscoveredSkill;
  providers: string[];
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
  const previewOpener = useRef<string | null>(null);
  const previewButtons = useRef(new Map<string, HTMLButtonElement>());
  const filterInput = useRef<HTMLInputElement>(null);
  const closePreview = useRef<HTMLButtonElement>(null);
  const addSkillButton = useRef<HTMLButtonElement>(null);
  const [skills, setSkills] = useState<DiscoveredSkill[] | null>(null);
  const [copies, setCopies] = useState<SkillCopy[]>([]);
  const [offSkills, setOffSkills] = useState<OffSkill[]>([]);
  const [steps, setSteps] = useState<Record<string, SkillStep>>({});
  const [duplicates, setDuplicates] = useState(EMPTY_DUPLICATES);
  const [syncReport, setSyncReport] = useState<SkillsSyncReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("step");
  // Sections folded on this page (step or provider names); not saved.
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const toggleFold = (key: string) =>
    setFolded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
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
      const report = await syncSkills(cwd, false).catch(() => null);
      if (cancelled) return;
      setSyncReport(report);
      const [nextCopies, nextOff, nextSteps, nextDuplicates] = await Promise.all([
        listSkillCopies(cwd).catch((): SkillCopy[] => []),
        listOffSkills().catch((): OffSkill[] => []),
        loadSkillSteps().catch((): Record<string, SkillStep> => ({})),
        listSkillDuplicates(cwd).catch(() => EMPTY_DUPLICATES),
      ]);
      if (cancelled) return;
      setCopies(nextCopies);
      setOffSkills(nextOff);
      setSteps(nextSteps);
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
      const providers = [
        ...new Set([skill.source, ...same.map((copy) => copy.source)]),
      ].map(providerLabel);
      const paths = [...new Set([skill.path, ...same.map((copy) => copy.path)])];
      const lock = lockOf(skill.path);
      return {
        skill,
        providers,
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
  const duplicateCount = duplicates.different.length + similar.length;

  const similarEntries = similar.map((names) =>
    names.flatMap((name) => {
      const found = entries.find((entry) => entry.skill.name === name);
      return found ? [{ name, path: found.skill.path }] : [];
    }),
  );

  const stepOf = (skill: Pick<DiscoveredSkill, "name" | "description">): SkillStep => skillStep(skill, steps);

  const onStep = (name: string, step: SkillStep): void => {
    const next = { ...steps, [name]: step };
    setSteps(next);
    void saveSkillSteps(next).catch((err: unknown) =>
      setActionError(`Could not save the step. ${errorText(err)}`),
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
    void syncSkills(cwd, true)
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

  const card = (entry: Entry, key: string): ReactNode => {
    const { skill } = entry;
    const selected = panel?.path === skill.path;
    return (
      <div
        key={key}
        draggable={view === "step"}
        onDragStart={(event) => {
          event.dataTransfer.setData("text/plain", skill.name);
          event.dataTransfer.effectAllowed = "move";
        }}
        className={`rounded-lg border border-content/10 bg-content/[0.03] px-2.5 py-2 ${selected ? "bg-content/10" : ""} ${entry.hidden ? "opacity-50" : ""}`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="mr-auto min-w-0 truncate rounded text-left font-sans text-[12px] text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            title={`Preview ${skill.name}`}
            ref={registerButton(`name:${skill.path}`)}
            aria-expanded={selected && panelOpen}
            onClick={() => onOpen(skill, "name")}
          >
            {skill.name}
          </button>
          {entry.lock ? (
            <span className="shrink-0 rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-content/60">
              {entry.lock === "plugin" ? "Plugin" : "Synced"}
            </span>
          ) : null}
          {entry.hidden ? (
            <span className="shrink-0 rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] text-content/60">
              Hidden in MonoCode
            </span>
          ) : null}
          <button
            type="button"
            aria-label={`Preview skill ${skill.name}`}
            title="Preview skill"
            ref={registerButton(`icon:${skill.path}`)}
            aria-expanded={selected && panelOpen}
            onClick={() => onOpen(skill, "icon")}
            className="grid size-5 shrink-0 place-items-center rounded text-content/40 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Eye className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-0.5 truncate text-[11px] text-content/45">
          {entry.providers.join(" · ")}
          {view === "used" ? ` · ${useCounts[skill.name] ?? 0} uses` : ""}
        </p>
        {skill.description ? (
          <p
            className="mt-0.5 line-clamp-2 text-[12px] text-content/55"
            title={skill.description}
          >
            {skill.description}
          </p>
        ) : null}
      </div>
    );
  };

  const stepColumns = (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(200px,1fr))]">
      {SKILL_STEPS.map((step) => {
        const inStep = filtered.filter((entry) => stepOf(entry.skill) === step);
        return (
          <section
            key={step}
            aria-label={`${SKILL_STEP_LABELS[step]} skills`}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const name = event.dataTransfer.getData("text/plain");
              if (name) onStep(name, step);
            }}
            className="min-h-16 space-y-2 rounded-lg border border-dashed border-content/10 p-2"
          >
            <FoldHeader
              label={SKILL_STEP_LABELS[step]}
              count={inStep.length}
              folded={folded.has(`step:${step}`)}
              onToggle={() => toggleFold(`step:${step}`)}
            />
            <RevealHeight open={!folded.has(`step:${step}`)}>
              <div className="space-y-2">
                {inStep.map((entry) => card(entry, entry.skill.path))}
              </div>
            </RevealHeight>
          </section>
        );
      })}
    </div>
  );

  const providerGroups = (): ReactNode => {
    const groups = new Map<string, Entry[]>();
    for (const entry of filtered) {
      for (const provider of entry.providers) {
        groups.set(provider, [...(groups.get(provider) ?? []), entry]);
      }
    }
    return (
      <div className="space-y-4">
        {[...groups.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([provider, list]) => (
            <section key={provider} aria-label={`${provider} skills`}>
              <FoldHeader
                label={provider}
                count={list.length}
                folded={folded.has(`provider:${provider}`)}
                onToggle={() => toggleFold(`provider:${provider}`)}
              />
              <RevealHeight open={!folded.has(`provider:${provider}`)}>
                <div className="grid gap-2 pt-1 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
                  {list.map((entry) =>
                    card(entry, `${provider}:${entry.skill.path}`),
                  )}
                </div>
              </RevealHeight>
            </section>
          ))}
      </div>
    );
  };

  const usedList = (): ReactNode => {
    const sorted = [...filtered].sort(
      (a, b) =>
        (useCounts[b.skill.name] ?? 0) - (useCounts[a.skill.name] ?? 0) ||
        a.skill.name.localeCompare(b.skill.name),
    );
    return (
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
        {sorted.map((entry) => card(entry, entry.skill.path))}
      </div>
    );
  };

  const contextK = skillsContextThousands(
    onEntries.map((entry) => entry.skill),
  );

  return (
    <div className="@container/skills flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-row">
        <div
          ref={lockOverscroll}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
        >
          <div className="mx-auto w-full max-w-5xl px-8 py-8">
            {header}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                <h2 className="shrink-0 text-[15px] font-semibold text-content">
                  Skills
                </h2>
                <span className="shrink-0 text-[12px] text-content/40 tabular-nums">
                  {skills == null
                    ? "…"
                    : `${filtered.length} ${filtered.length === 1 ? "skill" : "skills"}`}
                </span>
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
                    className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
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
                  className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
                >
                  <RefreshCw className="size-3.5" strokeWidth={1.75} />
                </button>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {duplicateCount > 0 ? (
                  <SecondaryButton onClick={() => setFixing(true)}>
                    ⚠ {duplicateCount} duplicate{duplicateCount === 1 ? "" : "s"} · Fix
                  </SecondaryButton>
                ) : null}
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

            <div className="pb-3">
              <SegmentedSwitch<View>
                ariaLabel="Skills view"
                value={view}
                onChange={setView}
                options={[
                  { id: "step", label: "By step" },
                  { id: "provider", label: "By provider" },
                  { id: "used", label: "Most used" },
                ]}
              />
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
            ) : view === "step" ? (
              stepColumns
            ) : view === "provider" ? (
              providerGroups()
            ) : (
              usedList()
            )}

            {filteredOff.length > 0 ? (
              <section aria-label="Off" className="mt-5 space-y-2">
                <h3 className="text-[12px] font-semibold text-content/70">
                  Off{" "}
                  <span className="font-normal text-content/40 tabular-nums">
                    {filteredOff.length}
                  </span>
                </h3>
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
                          className="mr-auto min-w-0 truncate rounded text-left font-sans text-[12px] text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
                      <p className="mt-0.5 truncate text-[11px] text-content/45">
                        {providerLabel(off.source)}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {syncReport && syncReport.editedOutside.length > 0 ? (
              <section aria-label="Edited outside MonoCode" className="mt-5 space-y-1">
                <h3 className="text-[12px] font-semibold text-content/70">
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

/**
 * A section heading that folds its section: the whole row is the button, the
 * chevron sits at the right end and turns when folded.
 */
function FoldHeader({
  label,
  count,
  folded,
  onToggle,
}: {
  label: string;
  count: number;
  folded: boolean;
  onToggle: () => void;
}) {
  return (
    <h3>
      <button
        type="button"
        aria-expanded={!folded}
        onClick={onToggle}
        className="flex w-full items-center gap-1 rounded-md px-1 py-0.5 text-left text-[12px] font-semibold text-content/70 hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
      >
        <span className="truncate">{label}</span>
        <span className="font-normal text-content/40 tabular-nums">{count}</span>
        <ChevronDown
          aria-hidden
          strokeWidth={1.75}
          className={`ml-auto size-3.5 shrink-0 text-content/45 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${folded ? "-rotate-90" : ""}`}
        />
      </button>
    </h3>
  );
}
