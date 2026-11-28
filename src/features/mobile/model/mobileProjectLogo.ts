import { readBinaryFile } from "../../../platform/tauri/fs";
import { projectKey } from "../../../shared/lib/paths";
import {
  loadTabGroupLogos,
  tabGroupLogoDisplayRevision,
} from "../../workspace/model/tabGroups";

/** Fork (Hari, L-428): a project logo's longest edge on the phone, in pixels. */
export const PHONE_LOGO_EDGE = 128;

export type MobileProjectLogo = {
  mimeType: "image/png";
  /** Base64, no data-URL prefix. */
  data: string;
};

function fnv1a(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * What the phone keeps a project's logo under: it changes when the logo file
 * or its contents may have changed, so the phone fetches again; `undefined`
 * when the project shows no logo.
 */
export function mobileLogoToken(
  path: string,
  logos: Record<string, string> = loadTabGroupLogos(),
  revision: number = tabGroupLogoDisplayRevision(),
): string | undefined {
  const logo = logos[projectKey(path)];
  return logo ? `${fnv1a(logo)}.${revision}` : undefined;
}

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
};

/**
 * Draws a logo file, in any format the WebView reads (SVG and ICO included),
 * as a PNG whose longest edge is `edge`, keeping its transparency, so the
 * phone needs no SVG or ICO support of its own.
 */
export async function rasterizeLogo(
  bytes: Uint8Array,
  mimeType: string,
  edge: number,
): Promise<MobileProjectLogo> {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mimeType }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // An SVG with no size of its own draws at the edge.
    const width = image.naturalWidth || edge;
    const height = image.naturalHeight || edge;
    const scale = edge / Math.max(width, height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Desktop could not draw this logo");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/png").split(",", 2)[1] ?? "";
    if (!data) throw new Error("Desktop could not draw this logo");
    return { mimeType: "image/png", data };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The logo of one of the phone's projects, for its icon. The phone names the
 * project by ID only; the file is the logo this desktop shows for it, so a
 * phone can never ask for any other file.
 *
 * @throws when the project is unknown, has no logo, or its file can't be read.
 */
export async function mobileProjectLogo(
  projectId: string,
  projectPaths: readonly string[],
  idOf: (path: string) => string,
  read: (path: string) => Promise<Uint8Array> = readBinaryFile,
  draw: typeof rasterizeLogo = rasterizeLogo,
): Promise<MobileProjectLogo> {
  const path = projectPaths.find((candidate) => idOf(candidate) === projectId);
  if (!path) throw new Error("This project is no longer available");
  const logo = loadTabGroupLogos()[projectKey(path)];
  if (!logo) throw new Error("This project has no logo");
  const ext = logo.slice(logo.lastIndexOf(".") + 1).toLowerCase();
  const mimeType = MIME_BY_EXT[ext];
  if (!mimeType) throw new Error("This logo's format can't be shown");
  return draw(await read(logo), mimeType, PHONE_LOGO_EDGE);
}
