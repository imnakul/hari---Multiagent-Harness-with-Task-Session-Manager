import { attachmentsFromPaths } from "../../sessions/model/attachments";
import { contextNote } from "../../sessions/model/attachToChat";
import type { Attachment } from "../../sessions/model/session";
import {
  attachableImages,
  resourceAttachmentText,
  type Resource,
} from "./resourceModel";

/**
 * What resources become in a chat (fork, L-530): one text chip each with the
 * fields, notes and comments (wrapped as data), plus their pictures. Videos
 * and large files go as a path in the text, never as uploads.
 */
export async function resourceAttachments(
  resources: readonly Resource[],
): Promise<Attachment[]> {
  const out: Attachment[] = [];
  for (const resource of resources) {
    out.push(
      contextNote(
        `Resource · ${resource.title}`,
        resourceAttachmentText(resource),
      ),
    );
    const images = attachableImages(resource);
    if (images.length > 0) {
      try {
        out.push(...(await attachmentsFromPaths(images)));
      } catch {
        // the text already names the files
      }
    }
  }
  return out;
}
