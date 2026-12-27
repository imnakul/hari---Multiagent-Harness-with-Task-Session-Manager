import { loadResources } from "../../resources/model/resourceStore";

/** A feature that syncs through the one online connection (fork, L-578). */
export type CloudSpace = {
  /** The same id as its `Space` in `src-tauri/src/cloud_sync`. */
  id: string;
  label: string;
  /** What goes online. */
  description: string;
  /** Runs before its first sync on this computer. */
  prepare?: () => Promise<void>;
};

/**
 * To plug another feature in: describe its records as a `Space` in Rust, add it
 * to `SPACES` there, and name it here. Settings shows it by itself.
 */
export const CLOUD_SPACES: readonly CloudSpace[] = [
  {
    id: "learn",
    label: "Learn",
    description: "Your questions, answers, cards, saved items and examples.",
  },
  {
    id: "resources",
    label: "Resources",
    description: "Saved items with notes, comments and files up to 25 MB. Larger files stay on this computer.",
    // Tells the computer which folder the library is in.
    prepare: loadResources,
  },
];
