import type { ReactNode } from "react";
import {
  AiIdea,
  CheckCircle,
  CircleDashed,
  CursorMagicSelection,
  DashboardSquare,
  Library,
  MessageSquare,
  Share,
  Whiteboard,
  X,
} from "../../../shared/ui/icons";
import { BTW_COMMAND } from "../model/btw";
import { DRAFT_COMMAND } from "../model/draftCommand";
import {
  OPERATOR_COMMAND,
  RESOURCES_COMMAND,
  TASKS_COMMAND,
  VISUAL_COMMAND,
  WHITEBOARD_COMMAND,
} from "../model/operatorCommand";
import { ORCHESTRATOR_COMMAND } from "../model/orchestratorCommand";
import { PLAN_COMMAND } from "../model/plan";

type ModeCommandStyle = {
  Icon: typeof AiIdea;
  /** Text color of the command inside the prompt. */
  className: string;
  /** Mode pill shown under the prompt while the mode is on. */
  pill?: { label: string; title: string; className: string };
  /** Rows that list the mode, such as a + menu or command list. */
  menu?: { label: string; description: string; iconClassName: string };
};

export const MODE_COMMAND_STYLES: Record<string, ModeCommandStyle> = {
  [PLAN_COMMAND.name]: {
    Icon: AiIdea,
    className: "text-yellow-700 dark:text-yellow-200/90",
    pill: {
      label: "Plan",
      title: "Plan mode",
      className:
        "bg-yellow-300/12 text-yellow-700 hover:bg-yellow-300/18 dark:text-yellow-200/90",
    },
    menu: {
      label: "Plan mode",
      description: "Review a plan before building",
      iconClassName: "text-yellow-300/80",
    },
  },
  [OPERATOR_COMMAND.name]: {
    Icon: CursorMagicSelection,
    className: "text-sky-700 dark:text-sky-200/90",
    pill: {
      label: "Operator",
      title: "Operator",
      className:
        "bg-sky-500/15 font-medium text-sky-700 hover:bg-sky-500/20 dark:bg-sky-400/10 dark:text-sky-200/90 dark:hover:bg-sky-400/15",
    },
    menu: {
      label: "Operator",
      description: "Give this thread access to MonoCode",
      iconClassName: "text-sky-300/80",
    },
  },
  // Fork (L-394).
  [WHITEBOARD_COMMAND.name]: {
    Icon: Whiteboard,
    className: "text-teal-700 dark:text-teal-200/90",
    pill: {
      label: "Whiteboard",
      title: "Whiteboard",
      className:
        "bg-teal-500/15 font-medium text-teal-700 hover:bg-teal-500/20 dark:bg-teal-400/10 dark:text-teal-200/90 dark:hover:bg-teal-400/15",
    },
    menu: {
      label: "Whiteboard",
      description: "Draw the answer on a new Whiteboard sheet",
      iconClassName: "text-teal-300/80",
    },
  },
  // Fork (L-535).
  [RESOURCES_COMMAND.name]: {
    Icon: Library,
    className: "text-amber-700 dark:text-amber-200/90",
    pill: {
      label: "Resources",
      title: "Resources",
      className:
        "bg-amber-500/15 font-medium text-amber-700 hover:bg-amber-500/20 dark:bg-amber-400/10 dark:text-amber-200/90 dark:hover:bg-amber-400/15",
    },
    menu: {
      label: "Resources",
      description: "Find, read or save items in your Resources library",
      iconClassName: "text-amber-300/80",
    },
  },
  // Fork (L-437).
  [TASKS_COMMAND.name]: {
    Icon: CheckCircle,
    className: "text-emerald-700 dark:text-emerald-200/90",
    pill: {
      label: "Tasks",
      title: "Tasks mode",
      className:
        "bg-emerald-500/15 font-medium text-emerald-700 hover:bg-emerald-500/20 dark:bg-emerald-400/10 dark:text-emerald-200/90 dark:hover:bg-emerald-400/15",
    },
    menu: {
      label: "Tasks",
      description: "A task list for this chat that you and Claude both edit",
      iconClassName: "text-emerald-300/80",
    },
  },
  // Fork (L-478).
  [VISUAL_COMMAND.name]: {
    Icon: DashboardSquare,
    className: "text-violet-700 dark:text-violet-200/90",
    pill: {
      label: "Visual",
      title: "Visual answers",
      className:
        "bg-violet-500/15 font-medium text-violet-700 hover:bg-violet-500/20 dark:bg-violet-400/10 dark:text-violet-200/90 dark:hover:bg-violet-400/15",
    },
    menu: {
      label: "Visual answers",
      description: "Cards, tables and charts alongside the text",
      iconClassName: "text-violet-300/80",
    },
  },
  [ORCHESTRATOR_COMMAND.name]: {
    Icon: Share,
    className: "text-fuchsia-700 dark:text-fuchsia-200/90",
    pill: {
      label: "Orchestrator",
      title: "Orchestrator mode",
      className:
        "bg-fuchsia-500/15 font-medium text-fuchsia-700 hover:bg-fuchsia-500/20 dark:bg-fuchsia-400/10 dark:text-fuchsia-200/90 dark:hover:bg-fuchsia-400/15",
    },
    menu: {
      label: "Orchestrator",
      description: "Plan and coordinate agent work",
      iconClassName: "text-fuchsia-300/65",
    },
  },
  [DRAFT_COMMAND.name]: {
    Icon: CircleDashed,
    className: "text-content/70",
    pill: {
      label: "Draft",
      title: "Draft mode",
      className:
        "border border-dashed border-content/25 bg-content/5 text-content/70 hover:bg-content/10 hover:text-content",
    },
    menu: {
      label: "Draft",
      description: "Save this message without starting the agent",
      iconClassName: "text-content/60",
    },
  },
  [BTW_COMMAND.name]: {
    Icon: MessageSquare,
    className: "text-emerald-700 dark:text-emerald-200/90",
  },
};

/** First-line indent that, with the `/`, makes room for a mode icon. */
export const MODE_COMMAND_INDENT = "13px";

export type ModeCommandToken = {
  name: string;
  end: number;
  style: ModeCommandStyle;
};

/** Mode commands only take effect at the start of a prompt. */
export function leadingModeCommand(
  text: string,
  names: ReadonlySet<string>,
): ModeCommandToken | null {
  const match = text.match(/^\/([a-z]+)(?=\s|$)/);
  const name = match?.[1];
  if (!match || !name || !names.has(name)) return null;
  const style = MODE_COMMAND_STYLES[name];
  if (!style) return null;
  return { name, end: match[0].length, style };
}

/**
 * The leading command inside a prompt's highlight layer. The `/` keeps its
 * width so the textarea underneath stays in lockstep; the shared first-line
 * indent widens its slot to fit the icon, like the `@` of a file mention.
 */
export function ModeCommandText({
  text,
  mode,
  indent = MODE_COMMAND_INDENT,
  iconClassName = "size-3.5",
}: {
  text: string;
  mode: ModeCommandToken;
  indent?: string;
  iconClassName?: string;
}) {
  return (
    <span className={mode.style.className}>
      <span className="relative">
        <span className="text-transparent">{"/"}</span>
        <mode.style.Icon
          className={`absolute top-1/2 -translate-y-1/2 ${iconClassName}`}
          style={{ left: `-${indent}` }}
        />
      </span>
      <span key={mode.name} className="composer-mode-shimmer">
        {text.slice(1, mode.end)}
      </span>
    </span>
  );
}

export function ModeCommandPill({
  name,
  onClear,
  title,
  disabled = false,
}: {
  name: string;
  onClear?: () => void;
  title?: string;
  disabled?: boolean;
}): ReactNode {
  const style = MODE_COMMAND_STYLES[name];
  if (!style?.pill) return null;
  const { Icon, pill } = style;
  if (!onClear) {
    return (
      <span
        role="status"
        aria-label={title ?? `${pill.title} enabled`}
        title={title ?? `${pill.title} enabled`}
        className={`flex h-6.5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] ${pill.className}`}
      >
        <Icon className="size-3.5" />
        <span>{pill.label}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      disabled={disabled}
      title={title ?? `Turn off ${pill.title}`}
      aria-label={`Turn off ${pill.title}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClear}
      className={`flex h-6.5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] disabled:opacity-60 ${pill.className}`}
    >
      <Icon className="size-3.5" />
      <span className="composer-mode-shimmer">{pill.label}</span>
      <X className="size-3" />
    </button>
  );
}
