import { showResourceNotice } from "./resourceNotice";
import type { ResourceSource } from "./resourceModel";
import { saveImageUrl, saveLink, saveText } from "./resourceSave";

/**
 * One-click Save to Resources from menus (fork, L-530): the Browser panel,
 * links in chats, and selected reply text. Says what happened in the corner,
 * with Add note and Show.
 */
export type QuickSaveInput =
  | { kind: "text"; text: string }
  | { kind: "link"; url: string; title?: string }
  | { kind: "image"; url: string; pageUrl?: string; title?: string };

export async function quickSave(
  input: QuickSaveInput,
  source: ResourceSource,
): Promise<void> {
  try {
    if (input.kind === "image") {
      const resource = await saveImageUrl(input.url, {
        source,
        ...(input.title ? { title: input.title } : {}),
        ...(input.pageUrl ? { pageUrl: input.pageUrl } : {}),
      });
      showResourceNotice({
        ok: true,
        message: `Saved to Resources: ${resource.title}`,
        resourceId: resource.id,
      });
      return;
    }
    const { resource, duplicate } =
      input.kind === "link"
        ? await saveLink(input.url, {
            source,
            ...(input.title ? { title: input.title } : {}),
          })
        : await saveText(input.text, { source });
    showResourceNotice({
      ok: true,
      message: duplicate
        ? `Already in Resources: ${resource.title}`
        : `Saved to Resources: ${resource.title}`,
      resourceId: resource.id,
    });
  } catch (error) {
    showResourceNotice({
      ok: false,
      message: `Couldn't save to Resources: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}
