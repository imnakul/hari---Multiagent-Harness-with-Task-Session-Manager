import * as Clipboard from "expo-clipboard";
import { File } from "expo-file-system";
import { startActivityAsync } from "expo-intent-launcher";
import { Alert, Platform, Share } from "react-native";

import { canSaveToDownloads, saveToDownloads } from "@/features/liveUpdates/nativeLive";
import { showNotice } from "@/ui/notices";

import { copyResourceFile, coverMedia, getResourceFile } from "./resourceFiles";
import { deleteResource } from "./resourceStore";
import { resourceAttachmentText, type Resource, type ResourceMedia } from "./shared/resourceModel";

/*
 * Fork (Hari, L-579): what can be done with a saved item, from its row's menu
 * and from its page alike.
 */

const ACTION_VIEW = "android.intent.action.VIEW";
/** FLAG_GRANT_READ_URI_PERMISSION. */
const GRANT_READ = 1;

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  ogv: "video/ogg",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  zip: "application/zip",
};
const typeOf = (file: string): string => TYPES[file.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

/** The item as text for other apps: its link, else its own text, else its title and notes. */
export function resourceText(resource: Resource): string {
  return resource.url ?? (resource.text?.trim() || [resource.title, resource.notes.trim()].filter(Boolean).join("\n\n"));
}

/** Copies what the item is about, as the computer's copy button does: the link, or the text. */
export async function copyResource(resource: Resource): Promise<void> {
  try {
    await Clipboard.setStringAsync(resourceText(resource));
    showNotice(resource.url ? "Link copied" : "Text copied");
  } catch (reason) {
    showNotice("Couldn’t copy", why(reason), "error");
  }
}

/** Everything known about the item, to paste into a chat. */
export async function copyResourceDetails(resource: Resource): Promise<void> {
  try {
    await Clipboard.setStringAsync(resourceAttachmentText(resource));
    showNotice("Details copied", "Paste them into any chat.");
  } catch (reason) {
    showNotice("Couldn’t copy", why(reason), "error");
  }
}

/** Copies the item's picture itself. */
export async function copyResourcePicture(resource: Resource): Promise<void> {
  const media = coverMedia(resource);
  const uri = media && (await getResourceFile(resource.id, media));
  if (!uri) return showNotice("Couldn’t copy the picture", "It isn’t on this phone yet.", "error");
  try {
    await Clipboard.setImageAsync(await new File(uri).base64());
    showNotice("Picture copied");
  } catch (reason) {
    showNotice("Couldn’t copy the picture", why(reason), "error");
  }
}

export async function shareResource(resource: Resource): Promise<void> {
  const text = resourceText(resource);
  try {
    await Share.share({ title: resource.title, message: resource.url ? `${resource.title}\n${text}` : text });
  } catch (reason) {
    showNotice("Couldn’t share", why(reason), "error");
  }
}

/** Gets the file when it isn't here, then opens it in the app the phone uses for it. */
export async function openResourceFile(id: string, media: ResourceMedia): Promise<void> {
  const uri = await getResourceFile(id, media);
  // Why it couldn't be had shows beside the file.
  if (!uri) return;
  try {
    if (Platform.OS === "android") {
      await startActivityAsync(ACTION_VIEW, {
        data: new File(uri).contentUri,
        type: typeOf(media.file),
        flags: GRANT_READ,
      });
    } else await Share.share({ url: uri });
  } catch {
    showNotice("Couldn’t open the file", "No app on this phone opens it.", "error");
  }
}

export const canSaveFiles = Platform.OS === "android" && canSaveToDownloads;

/** Puts a copy in Downloads/Hari, for other apps to find and share. */
export async function saveResourceFile(id: string, media: ResourceMedia): Promise<void> {
  if (!(await getResourceFile(id, media))) return;
  const name = media.file.split("/").pop() ?? "file";
  try {
    // The native side takes the file away, so it gets a copy.
    await saveToDownloads(copyResourceFile(id, media), name, typeOf(media.file));
    showNotice("Saved", `${name} · in Downloads/Hari`);
  } catch (reason) {
    showNotice("Couldn’t save the file", why(reason), "error");
  }
}

/** Asks first: it goes on every device. */
export function confirmDelete(resource: Resource, onDeleted?: () => void): void {
  Alert.alert(
    "Delete from Resources?",
    `“${resource.title}” goes from this phone and, once synced, from your other devices. Your computer keeps it in its .trash folder.`,
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          try {
            deleteResource(resource.id);
            onDeleted?.();
          } catch (reason) {
            showNotice("Couldn’t delete", why(reason), "error");
          }
        },
      },
    ],
  );
}
