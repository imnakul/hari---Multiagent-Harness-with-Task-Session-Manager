import type { VisualTone } from "../model/visualLibrary";

/** Fork (L-478): the soft status colours, shared by visuals and reply labels. */
export const TONE_CLASSES: Record<VisualTone, string> = {
  neutral: "bg-content/8 text-content/75",
  info: "bg-sky-500/15 text-sky-700 dark:bg-sky-400/10 dark:text-sky-200/90",
  success: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200/90",
  warning: "bg-amber-500/15 text-amber-700 dark:bg-amber-400/10 dark:text-amber-200/90",
  danger: "bg-red-500/15 text-red-700 dark:bg-red-400/10 dark:text-red-200/90",
};
