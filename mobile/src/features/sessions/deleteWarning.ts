import { isChatsProject } from "@/features/workspace/chats";
import type { SessionSummary } from "@/features/workspace/types";

type Command = <T>(method: string, params?: object) => Promise<T>;

const COUNT_CAP = 10_000;

/**
 * The line under "Delete “title”?". Fork (Hari, L-469): a no-project chat's
 * folder goes with it, so its files are counted first; a desktop that can't
 * count them gets the usual line.
 */
export async function deleteWarning(
  command: Command,
  session: Pick<SessionSummary, "id" | "projectId">,
): Promise<string> {
  const plain = "This can’t be undone.";
  if (!isChatsProject(session.projectId)) return plain;
  const count = await command<{ count?: unknown }>("session.chatFiles", {
    conversationId: session.id,
  })
    .then((result) => (typeof result.count === "number" ? result.count : 0))
    .catch(() => 0);
  if (count <= 0) return plain;
  const files =
    count >= COUNT_CAP
      ? `${COUNT_CAP.toLocaleString()} or more files`
      : `${count.toLocaleString()} ${count === 1 ? "file" : "files"}`;
  return `Its folder on your computer has ${files}, which ${count === 1 ? "is" : "are"} deleted too. This can’t be undone.`;
}
