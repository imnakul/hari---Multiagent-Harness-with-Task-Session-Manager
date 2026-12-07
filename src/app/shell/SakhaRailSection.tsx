import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ImagePlus, MoreHorizontal, Plus, Trash2 } from "../../shared/ui/icons";
import { Popover, type PopoverAnchor } from "../../shared/ui/Popover";
import { Shimmer } from "../../shared/ui/Shimmer";
import { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import { SakhaRailMascot } from "../../features/sakhas/ui/SakhaRailMascot";
import { SakhaIntroCard } from "../../features/sakhas/ui/SakhaIntro";
import { RailAction } from "./RailAction";
import { saveSakhasEnabled } from "../../features/settings/model/settings";
import { ProjectBackgroundDialog } from "../../features/projects/ui/ProjectBackgroundDialog";
import { sakhaBackgroundKey } from "../../features/sakhas/model/sakhaBackground";
import {
  ColorPicker,
  MascotPicker,
} from "../../features/sakhas/ui/sakhaPanelParts";
import {
  defaultSakhaName,
  findSakha,
  listSakhas,
  SAKHA_STATUS_LABEL,
  nextSakhaLook,
  sakhaLook,
  sakhaProjectsPhrase,
  sakhasSnapshot,
  sakhaWorksOn,
  reorderSakhas,
  saveSakhaMascot,
  saveSakhaName,
  subscribeSakhas,
  updateSakha,
  type SakhaState,
} from "../../features/sakhas/model/sakha";

export type SakhaRailProps = {
  introAvailable?: boolean;
  /** The Sakha open in the main area, if any. */
  activeId?: string;
  /** What each Sakha is doing, by Sakha id; missing reads as idle. */
  states: ReadonlyMap<string, SakhaState>;
  /** Replies each Sakha has that the user has not looked at yet, by Sakha id. */
  unseenCounts?: ReadonlyMap<string, number>;
  onOpen: (sakhaId: string) => void;
  /** Creates a Sakha, given these projects to start with. */
  onCreate: (projects?: readonly string[]) => void;
  onDelete: (sakhaId: string) => void;
};

const IDLE: SakhaState = { status: "idle" };

/** A Sakha's unread count as its badge shows it. */
export function unreadBadge(count: number): string {
  return count > 99 ? "99+" : String(count);
}

export function unreadLabel(count: number): string {
  return count === 1 ? "1 new reply" : `${count} new replies`;
}

/**
 * The user's Sakhas, above the projects. Each opens like a project does, but
 * into its conversation; none belongs to a project, so they get a section of
 * their own and the shaded mascot rather than a project's flat one.
 */
export function SakhaRailSection({
  activeId,
  states,
  unseenCounts,
  onOpen,
  onCreate,
  onDelete,
  introAvailable = true,
  project,
}: SakhaRailProps & {
  /**
   * Lists only the Sakhas working on this project, as the inset sidebar does;
   * a Sakha on several projects shows in each of them.
   */
  project?: string;
}) {
  const snapshot = useSyncExternalStore(subscribeSakhas, sakhasSnapshot, sakhasSnapshot);
  const sakhas = useMemo(
    () => listSakhas().filter((sakha) => !project || sakhaWorksOn(sakha, project)),
    [snapshot, project],
  );
  const ids = sakhas.map((sakha) => sakha.id);
  const sortable = useAnimatedReorder(ids, reorderSakhas, "y");
  const [menu, setMenu] = useState<{ id: string; anchor: PopoverAnchor }>();
  const [background, setBackground] = useState<string>();
  const backgroundSakha = background ? findSakha(background) : undefined;

  // With no Sakha yet, the card stands in for the rail's section. A project
  // with none of its own offers one under the label instead.
  if (introAvailable && sakhas.length === 0 && !project)
    return (
      <div className="mb-2 shrink-0" data-sakha-rail>
        <SakhaIntroCard
          look={nextSakhaLook(sakhas)}
          onCreate={() => onCreate()}
          onHide={() => saveSakhasEnabled(false)}
        />
      </div>
    );

  return (
    <div
      className={`shrink-0 ${project ? "px-2 pb-3" : "mb-2"}`}
      data-sakha-rail
      data-sakha-project={project}
    >
      <div
        className={
          // The inset sidebar's section labels.
          project
            ? "flex h-7 items-center gap-1 px-2 text-[12px] font-medium text-content/50"
            : "flex items-center gap-1 px-3 pb-1.5 pt-1"
        }
      >
        <span
          className={`min-w-0 flex-1 truncate${
            project ? "" : " px-1 text-xs leading-5 text-content/50"
          }`}
        >
          Sakhas
        </span>
        {sakhas.length ? (
          <button
            type="button"
            title="New sakha"
            aria-label="New sakha"
            onClick={() => onCreate(project ? [project] : undefined)}
            className={`grid size-5 shrink-0 place-items-center rounded-md text-content/50 hover:bg-content/8 hover:text-content${
              project ? " -mr-0.5" : ""
            }`}
          >
            <Plus className="size-3.5" strokeWidth={1.75} />
          </button>
        ) : null}
      </div>
      <div className={`flex flex-col gap-px${project ? "" : " px-2"}`}>
        {sakhas.length === 0 ? (
          <RailAction
            label="New sakha"
            icon={Plus}
            onClick={() => onCreate(project ? [project] : undefined)}
          />
        ) : null}
        {sakhas.map((sakha) => {
          const look = sakhaLook(sakha);
          const state = states.get(sakha.id) ?? IDLE;
          const selected = sakha.id === activeId;
          const unseen = selected ? 0 : (unseenCounts?.get(sakha.id) ?? 0);
          const projects = look.projects.length
            ? sakhaProjectsPhrase(look.projects)
            : "No projects yet";
          const status =
            state.status === "idle"
              ? undefined
              : (state.activity ?? SAKHA_STATUS_LABEL[state.status]);
          return (
            <div
              key={sakha.id}
              ref={(el) => sortable.setItemRef(sakha.id, el)}
              data-selected={selected || undefined}
              data-sakha-status={state.status}
              className={`reorder-item project-reorder-item group relative flex h-8 cursor-default touch-none items-stretch rounded-md px-2 ${
                selected ? "bg-selection-strong text-content" : "opacity-65"
              }`}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                if (
                  (event.target as HTMLElement | null)?.closest(
                    "[data-no-drag]",
                  )
                )
                  return;
                sortable.onItemPointerDown(sakha.id, event);
              }}
              onClick={(event) => {
                if (
                  (event.target as HTMLElement | null)?.closest(
                    "[data-no-drag]",
                  )
                )
                  return;
                if (sortable.consumeClick()) return;
                onOpen(sakha.id);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({
                  id: sakha.id,
                  anchor: { x: event.clientX, y: event.clientY },
                });
              }}
            >
              <button
                type="button"
                title={[look.name, projects, status].filter(Boolean).join("\n")}
                aria-label={[
                  look.name,
                  status ?? "idle",
                  unseen ? unreadLabel(unseen) : undefined,
                  projects,
                ]
                  .filter(Boolean)
                  .join(", ")}
                aria-current={selected ? "true" : undefined}
                className="flex min-w-0 flex-1 cursor-default items-center gap-2 text-left transition-[padding] duration-150 motion-reduce:transition-none group-hover:pr-6 group-has-[button:focus-visible]:pr-6"
              >
                <SakhaRailMascot
                  name={look.mascot}
                  color={look.color}
                  status={state.status}
                />
                {state.status === "working" ? (
                  <Shimmer
                    as="span"
                    duration={1.4}
                    className="min-w-0 flex-1 truncate text-sm font-medium leading-tight"
                  >
                    {look.name}
                  </Shimmer>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-sm font-medium leading-tight">
                    {look.name}
                  </span>
                )}
                {unseen ? (
                  <span
                    aria-hidden
                    data-sakha-unread={unseen}
                    className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-accent px-1 text-[10px] font-medium tabular-nums leading-none text-white group-hover:hidden group-has-[button:focus-visible]:hidden"
                  >
                    {unreadBadge(unseen)}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                data-no-drag
                title="Sakha options"
                aria-label={`${look.name} options`}
                aria-haspopup="menu"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  setMenu({ id: sakha.id, anchor: event.currentTarget });
                }}
                className="absolute right-1 top-1/2 hidden size-6 -translate-y-1/2 place-items-center rounded-md text-content/55 hover:bg-content/8 hover:text-content group-hover:grid group-has-[button:focus-visible]:grid"
              >
                <MoreHorizontal className="size-4" strokeWidth={1.75} />
              </button>
            </div>
          );
        })}
      </div>
      {menu ? (
        <SakhaMenu
          key={menu.id}
          sakhaId={menu.id}
          anchor={menu.anchor}
          onBackground={() => {
            setMenu(undefined);
            setBackground(menu.id);
          }}
          onDelete={() => {
            setMenu(undefined);
            onDelete(menu.id);
          }}
          onClose={() => setMenu(undefined)}
        />
      ) : null}
      {backgroundSakha ? (
        <ProjectBackgroundDialog
          project={sakhaBackgroundKey(backgroundSakha.id)}
          name={sakhaLook(backgroundSakha).name}
          locked
          onClose={() => setBackground(undefined)}
        />
      ) : null}
    </div>
  );
}

/**
 * Right-click menu for a Sakha, like a project's: its name, mascot and color
 * up top, edited in place, then the actions.
 */
function SakhaMenu({
  sakhaId,
  anchor,
  onBackground,
  onDelete,
  onClose,
}: {
  sakhaId: string;
  anchor: PopoverAnchor;
  onBackground: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  useSyncExternalStore(subscribeSakhas, sakhasSnapshot, sakhasSnapshot);
  const sakha = findSakha(sakhaId);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(sakha?.name ?? "");

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  if (!sakha) return null;
  const look = sakhaLook(sakha);
  const commitName = () => {
    const next = name.trim().slice(0, 40);
    if (next !== (findSakha(sakhaId)?.name ?? "")) saveSakhaName(sakhaId, next);
  };

  return (
    <Popover
      anchor={anchor}
      side="right"
      align="start"
      gap={0}
      width={280}
      constrainHeight={false}
      onDismiss={() => {
        commitName();
        onClose();
      }}
      role="menu"
      aria-label="Sakha options"
      onContextMenu={(event) => event.preventDefault()}
      className="p-2"
    >
      <input
        ref={input}
        value={name}
        placeholder={defaultSakhaName(sakha.mascot)}
        maxLength={40}
        aria-label="Sakha name"
        onChange={(event) => setName(event.target.value)}
        onBlur={commitName}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          commitName();
          onClose();
        }}
        className="mb-2 w-full rounded-lg border border-content/10 bg-content/5 px-2.5 py-1.5 text-[13px] text-content outline-none ring-accent/40 placeholder:text-content/45 focus:ring-1"
      />
      <div className="mb-2 flex flex-col gap-2">
        <MascotPicker
          current={look.mascot}
          color={look.color}
          onPick={(mascot) => saveSakhaMascot(sakhaId, mascot)}
        />
        <ColorPicker
          inline
          current={look.color}
          onPick={(color) => updateSakha(sakhaId, (sakha) => ({ ...sakha, color }))}
        />
      </div>
      <div role="separator" className="my-1 h-px bg-content/10" />
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          commitName();
          onBackground();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-content/85 hover:bg-content/8"
      >
        <ImagePlus className="size-3.5 shrink-0" strokeWidth={1.75} />
        Background image
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={onDelete}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-red-400 hover:bg-content/8"
      >
        <Trash2 className="size-3.5 shrink-0" strokeWidth={1.75} />
        Delete sakha…
      </button>
    </Popover>
  );
}
