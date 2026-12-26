import { storedChoice } from "../../../shared/lib/storedChoice";

/**
 * How eagerly chat replies preview their web links (L-119). `hover` fetches a
 * page only once its link is hovered; `always` also turns each link into a
 * chip with the site icon and page title, fetched as it nears the screen (L-212).
 */
export type LinkPreviewMode = "off" | "hover" | "always";

export const LINK_PREVIEW_MODE_KEY = "monocode.linkPreviewMode";
export const LINK_PREVIEW_MODE_DEFAULT: LinkPreviewMode = "hover";

/**
 * How a page card in a reply looks when Link previews is Always (fork, L-229):
 * `compact` small with the image at the side; `wide` uses more of the reply's
 * width to show more text; `large` a big image above the text; `large-side`
 * a big image beside it.
 */
export type LinkCardStyle = "compact" | "wide" | "large" | "large-side";

export const LINK_CARD_STYLE_KEY = "monocode.linkCardStyle";
export const LINK_CARD_STYLE_DEFAULT: LinkCardStyle = "compact";

const mode = storedChoice<LinkPreviewMode>(
  LINK_PREVIEW_MODE_KEY,
  "monocode:linkpreviewmodechange",
  ["off", "hover", "always"],
  LINK_PREVIEW_MODE_DEFAULT,
);

export const loadLinkPreviewMode = mode.load;
export const saveLinkPreviewMode = mode.save;
export const useLinkPreviewMode = mode.use;

const cardStyle = storedChoice<LinkCardStyle>(
  LINK_CARD_STYLE_KEY,
  "monocode:linkcardstylechange",
  ["compact", "wide", "large", "large-side"],
  LINK_CARD_STYLE_DEFAULT,
);

export const loadLinkCardStyle = cardStyle.load;
export const saveLinkCardStyle = cardStyle.save;
export const useLinkCardStyle = cardStyle.use;
