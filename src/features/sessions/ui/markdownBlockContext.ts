import { createContext } from "react";
import type { SessionBlockKind } from "../model/sessionPanel";

/** Reply-level actions shared by every block in an agent reply. */
export const MarkdownTableContext = createContext<{
  onSaveNote?: (text: string) => void | Promise<void>;
  /** Add Task on quotes (fork, L-188); `blockId` is the reply it came from. */
  onAddToTask?: (text: string, blockId?: string) => void | Promise<void>;
  /** Bookmarks a table, list, code block or image of a reply (L-442). */
  onBookmarkBlock?: (
    kind: SessionBlockKind,
    content: string,
    blockId?: string,
  ) => void | Promise<void>;
  streaming?: boolean;
}>({});
