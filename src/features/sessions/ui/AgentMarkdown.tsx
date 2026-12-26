import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import {
  createContext,
  isValidElement,
  lazy,
  memo,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { harden } from "rehype-harden";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import {
  Block,
  Streamdown,
  defaultRehypePlugins,
  defaultRemarkPlugins,
  useIsCodeFenceIncomplete,
  type BlockProps,
} from "streamdown";
import type { Pluggable, PluggableList } from "unified";
import {
  ExplorerMenu,
  type ExplorerMenuItem,
} from "../../files/ui/ExplorerMenu";
import { openWebLink } from "../../browser/model/openWebLink";
import { resolveOpenablePath } from "../../files/model/fileIndex";
import { FileActionError } from "../../files/ui/FileActionError";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { VISUAL_FENCE_LANGUAGES } from "../../visual/model/visualAnswers";
import { boundedCode } from "../../files/editor/codeHighlightPlugin";
import { createLazyMermaidPlugin } from "../../files/editor/mermaidPlugin";
import {
  displayPath,
  isEqualOrInside,
  isExtensionlessFileName,
  resolveDocumentImage,
  resolveWorkspaceFileReference,
} from "../../../shared/lib/paths";
import type { EditorNavigation, OpenFileFn } from "../../search/model/search";
import {
  collectMarkdownImageDefinitions,
  PROJECT_MARKDOWN_IMAGE_PREFIX,
  remarkWorkspaceFileLinks,
} from "../../files/model/markdownFileLinks";
import { isAtxHeadingLine } from "../../files/model/markdownSource";
import { useColorScheme } from "../../../shared/hooks/useColorScheme";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { copyText } from "../../../platform/tauri/clipboard";
import { openPathWithDefaultApp, revealPath } from "../../../platform/tauri/fs";
import {
  INBOX_MEDIA_PREFIXES,
  isInboxMediaUrl,
} from "../../inbox/model/inboxMedia";
import { isNoteImagePath } from "../../notes";
import { IS_MAC, IS_WIN } from "../../../platform/tauri/platform";
import { InboxMedia } from "../../inbox/ui/InboxMedia";
import { ImageLightbox } from "../../../shared/ui/ImageLightbox";
import { loadProjectImagePreviewUrl } from "../model/attachments";
import { MarkdownTable, MarkdownTableContext } from "./MarkdownTable";
import { MarkdownQuote } from "./MarkdownQuote";
import { BlockActions, useBlockActionCount } from "./BlockActions";
import type { SessionBlockKind } from "../model/sessionPanel";
import { HoverBlockActions } from "./HoverBlockActions";
import { DocumentImage, ImageAltText } from "./DocumentImage";
import { isLocalMediaPath, LocalMedia } from "./LocalMedia";
import {
  ImagePathHoverPreview,
  WebLinkCardLink,
  WebLinkChipLabel,
  WebLinkHoverPreview,
} from "./ChatHoverPreviews";
import { useLinkPreviewMode } from "../../settings/model/linkPreviewSettings";
import { isImagePath } from "../../files/model/filePreview";
import {
  rehypeHoldImageSources,
  rehypeRestoreImageSources,
} from "./documentImageSources";
import { rehypeHardBreaks } from "./hardBreaks";
import { rehypeSoleLinks } from "./soleLinks";
import { rehypeReplyMarks } from "./replyMarks";
import { ReplyCheck, ReplyOptionRow } from "./ReplyChoices";
import { replyQuestions } from "../model/replyChoices";
import {
  pacedRevealPreferred,
  rehypeWordFade,
  useCadenceFade,
  usePacedText,
  useStreamedText,
  useWordFading,
  WORD_FADE_MS,
} from "./wordFade";
import { parseStreamingMarkdown } from "./streamingMarkdown";
import { HighlightedCodeBlock } from "./HighlightedCodeBlock";
import { TranscriptPacing, TranscriptVisibility } from "./transcriptVisibility";
import { useCodeWrap, usePacedReveal } from "../../settings/model/displayPrefs";
import {
  useStreamPresentation,
  type StreamMeasurement,
} from "../model/streamingPerformance";

const MERMAID_BASE_CONFIG = {
  startOnLoad: false,
  securityLevel: "strict",
  suppressErrorRendering: true,
} as const;

const mermaid = createLazyMermaidPlugin({
  config: {
    ...MERMAID_BASE_CONFIG,
    theme: "dark",
  },
});

const MARKDOWN_PLUGINS = { code: boundedCode, mermaid };

// Fork (L-478): the OpenUI parser and renderer load only when a chat shows a visual.
const VisualAnswer = lazy(() => import("../../visual/ui/VisualAnswer"));

const PROJECT_IMAGE_SANITIZE_SCHEMA = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), "metastring"],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: [...(defaultSchema.protocols?.href ?? []), "tel"],
    src: [
      ...(defaultSchema.protocols?.src ?? []),
      PROJECT_MARKDOWN_IMAGE_PREFIX.slice(0, -1),
    ],
  },
};

const MARKDOWN_HARDEN: Pluggable = [
  harden,
  {
    // MarkdownImage remains the final allowlist. The wildcard lets app-owned
    // relative note URLs reach that component without changing link parsing.
    allowedImagePrefixes: ["*"],
    allowedLinkPrefixes: ["*"],
    allowedProtocols: [PROJECT_MARKDOWN_IMAGE_PREFIX, "tel:"],
    allowDataImages: true,
    imageBlockPolicy: "remove" as const,
  },
];

const MARKDOWN_REHYPE_PLUGINS: PluggableList = [
  defaultRehypePlugins.raw,
  [rehypeSanitize, PROJECT_IMAGE_SANITIZE_SCHEMA],
  MARKDOWN_HARDEN,
];

// A project document keeps its image paths as written for MarkdownImage, which
// resolves them and keeps them inside the project.
const DOCUMENT_REHYPE_PLUGINS: PluggableList = [
  defaultRehypePlugins.raw,
  [rehypeSanitize, PROJECT_IMAGE_SANITIZE_SCHEMA],
  rehypeHoldImageSources,
  MARKDOWN_HARDEN,
  rehypeRestoreImageSources,
];

const INBOX_MEDIA_REHYPE_PLUGINS: PluggableList = [
  defaultRehypePlugins.raw,
  defaultRehypePlugins.sanitize,
  [
    harden,
    {
      defaultOrigin: "https://inbox.invalid",
      allowedImagePrefixes: INBOX_MEDIA_PREFIXES,
      allowedLinkPrefixes: ["*"],
      allowDataImages: true,
      imageBlockPolicy: "remove" as const,
    },
  ],
];

// A reply that streams renders its words as spans that fade in as they land.
const FADING_MARKDOWN_REHYPE_PLUGINS: PluggableList = [
  ...MARKDOWN_REHYPE_PLUGINS,
  rehypeWordFade,
];

const FADING_INBOX_MEDIA_REHYPE_PLUGINS: PluggableList = [
  ...INBOX_MEDIA_REHYPE_PLUGINS,
  rehypeWordFade,
];

const FADING_DOCUMENT_REHYPE_PLUGINS: PluggableList = [
  ...DOCUMENT_REHYPE_PLUGINS,
  rehypeWordFade,
];

type FileLinkMenu = {
  x: number;
  y: number;
  path: string;
  navigation?: EditorNavigation;
};

const FileOpenContext = createContext<{
  cwd?: string;
  onOpenFile?: OpenFileFn;
  onFileContextMenu?: (
    event: ReactMouseEvent,
    path: string,
    navigation?: EditorNavigation,
  ) => void;
  /**
   * The Markdown file a preview shows and the project it may load images
   * from. Unset in chat, where images keep their own rules.
   */
  documentImages?: { documentPath: string; root: string };
}>({});

const RemoteMediaContext = createContext(false);
/** Show local images and videos a reply links to, rather than the links. */
const LocalMediaContext = createContext(false);
/** Fork (L-212): web links in chats get a hover card and, on Always, a chip. */
const ChatLinksContext = createContext({ hover: false, chips: false });

const REVEAL_LABEL = IS_MAC
  ? "Reveal in Finder"
  : IS_WIN
    ? "Reveal in File Explorer"
    : "Open Containing Folder";

function fileLinkMenuItems(
  canOpenInMonoCode: boolean,
  canCopyRelativePath: boolean,
): ExplorerMenuItem[] {
  return [
    {
      kind: "item",
      id: "open-monocode",
      label: "Open in MonoCode",
      disabled: !canOpenInMonoCode,
    },
    { kind: "item", id: "open-default", label: "Open in Default App" },
    { kind: "item", id: "reveal", label: REVEAL_LABEL },
    { kind: "sep" },
    { kind: "item", id: "copy-path", label: "Copy Path" },
    ...(canCopyRelativePath
      ? [
          {
            kind: "item" as const,
            id: "copy-relative-path",
            label: "Copy Relative Path",
          },
        ]
      : []),
  ];
}

const LANGUAGE_FROM_EXT: Record<string, string> = {
  sh: "bash",
  zsh: "bash",
  py: "python",
  rb: "ruby",
  rs: "rust",
  ts: "typescript",
  js: "javascript",
  md: "markdown",
  yml: "yaml",
  cs: "csharp",
  cpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
};

const LANGUAGE_FILE_NAMES: Record<string, string> = {
  bash: "code.sh",
  c: "code.c",
  cpp: "code.cpp",
  "c++": "code.cpp",
  csharp: "code.cs",
  css: "code.css",
  go: "code.go",
  html: "code.html",
  java: "code.java",
  javascript: "code.js",
  js: "code.js",
  jsx: "code.jsx",
  json: "code.json",
  markdown: "code.md",
  md: "code.md",
  php: "code.php",
  python: "code.py",
  py: "code.py",
  ruby: "code.rb",
  rust: "code.rs",
  rs: "code.rs",
  shell: "code.sh",
  sh: "code.sh",
  sql: "code.sql",
  swift: "code.swift",
  toml: "code.toml",
  ts: "code.ts",
  tsx: "code.tsx",
  typescript: "code.ts",
  xml: "code.xml",
  yaml: "code.yaml",
  yml: "code.yaml",
  zsh: "code.sh",
};

// Shiki (via Streamdown's CodeBlock) treats these as plaintext and renders no
// syntax colors at all, which is common in agent output (pseudocode, file
// trees, command output) fenced as `text` or left untagged. Falling back to
// the JS grammar for these still colors strings, numbers, and punctuation,
// matching what most agent-output fences actually look like.
const PLAINTEXT_FENCE_LANGUAGES = new Set(["text", "plaintext", "txt", ""]);

function highlightLanguageFor(language: string): string {
  return PLAINTEXT_FENCE_LANGUAGES.has(language.toLowerCase())
    ? "js"
    : language;
}

type MarkdownLinkProps = ComponentProps<"a"> & { node?: unknown };

function MarkdownLink({
  href,
  children,
  className,
  node: _node,
  onClick,
  onContextMenu,
  dir,
  "data-link-card": cardMark,
  "data-card-below": cardBelow,
  ...props
}: MarkdownLinkProps & { "data-link-card"?: unknown; "data-card-below"?: unknown }) {
  const allowRemoteMedia = useContext(RemoteMediaContext);
  const { cwd, onOpenFile, onFileContextMenu } = useContext(FileOpenContext);
  const file = href ? resolveWorkspaceFileReference(href, cwd) : undefined;
  const label = textContent(children);
  const localMedia = useContext(LocalMediaContext);
  const chatLinks = useContext(ChatLinksContext);
  if (allowRemoteMedia && href && isInboxMediaUrl(href)) {
    return <InboxMedia src={href} alt={label} />;
  }

  const webHref =
    !file && href && /^https?:\/\//i.test(href) ? href : undefined;
  // Always mode: every web link's page card shows on its line (L-217,
  // L-224). A copy made for under the line shows nothing outside it.
  const below = cardMark === "below";
  const card = chatLinks.chips && !!webHref && cardMark !== undefined;
  if (below && !card) return null;
  const link = (
    <a
      href={href}
      className={
        card
          ? `block w-fit max-w-full rounded-lg no-underline focus-visible:outline-2 focus-visible:outline-accent ${className ?? ""}`
          : `chat-link hover:underline ${className ?? ""}`
      }
      {...props}
      dir={dir ?? "auto"}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        if (file && onOpenFile) {
          event.preventDefault();
          onOpenFile(file.path, file.navigation);
          return;
        }
        event.preventDefault();
        // Fork (L-220): MonoCode's Browser or the default one, per Settings.
        if (href) openWebLink(href);
      }}
      onContextMenu={(event) => {
        onContextMenu?.(event);
        if (event.defaultPrevented || !file || !onFileContextMenu) return;
        onFileContextMenu(event, file.path, file.navigation);
      }}
    >
      {card && webHref ? (
        <WebLinkCardLink
          url={webHref}
          label={isBareLink(label, webHref) ? null : label}
          chipWhenUnavailable={!below}
        />
      ) : chatLinks.chips && webHref ? (
        <WebLinkChipLabel url={webHref} bare={isBareLink(label, webHref)}>
          {children}
        </WebLinkChipLabel>
      ) : (
        children
      )}
    </a>
  );
  if (localMedia && file && isLocalMediaPath(file.path)) {
    return (
      <LocalMedia
        path={file.path}
        label={label}
        onOpen={onOpenFile ? () => onOpenFile(file.path) : undefined}
        fallback={link}
      />
    );
  }
  // Chats only: a page card for web links, fetched on hover (L-119 setting).
  const cardShownBelow = chatLinks.chips && cardBelow !== undefined;
  if (chatLinks.hover && webHref && !card && !cardShownBelow)
    return <WebLinkHoverPreview url={webHref}>{link}</WebLinkHoverPreview>;
  return link;
}

/** A link whose text is its own URL (autolinked), so a page title can replace it. */
export function isBareLink(label: string, href: string): boolean {
  const strip = (value: string) =>
    value.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return !label.trim() || strip(label) === strip(href);
}

type MarkdownCodeProps = ComponentProps<"code"> & { node?: unknown };

function MarkdownCode({
  children,
  className,
  node,
  onContextMenu,
  ...props
}: MarkdownCodeProps) {
  const incomplete = useIsCodeFenceIncomplete();
  // Before the inline/mermaid returns so hook order never changes.
  const wrap = useCodeWrap();
  const actions = useBlockActionCount(true);
  const block = Object.prototype.hasOwnProperty.call(props, "data-block");
  if (!block) {
    const text = textContent(children);
    const fileName = inlineFileName(text);
    const { cwd, onOpenFile, onFileContextMenu } = useContext(FileOpenContext);
    const localMedia = useContext(LocalMediaContext);
    const file = fileName
      ? resolveWorkspaceFileReference(text, cwd)
      : undefined;
    const open =
      file && onOpenFile
        ? () => onOpenFile(file.path, file.navigation)
        : undefined;
    const chip = (
      <code
        {...props}
        dir="ltr"
        className={`inline-flex items-center gap-1 rounded-md bg-content/8 px-1.5 min-h-6 max-w-full [overflow-wrap:anywhere] align-baseline font-mono text-[0.8em] text-content ${
          open ? "chat-link-hover cursor-pointer hover:underline" : ""
        } ${className ?? ""}`}
        role={open ? "link" : undefined}
        tabIndex={open ? 0 : undefined}
        onClick={open}
        onContextMenu={(event) => {
          onContextMenu?.(event);
          if (event.defaultPrevented || !file || !onFileContextMenu) return;
          onFileContextMenu(event, file.path, file.navigation);
        }}
        onKeyDown={
          open
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  open();
                }
              }
            : undefined
        }
      >
        {fileName ? (
          <span aria-hidden="true">
            <FileTypeIcon name={fileName} isDir={false} size={14} />
          </span>
        ) : null}
        {children}
      </code>
    );
    return localMedia && file && isImagePath(file.path) ? (
      <ImagePathHoverPreview path={file.path}>{chip}</ImagePathHoverPreview>
    ) : (
      chip
    );
  }

  const meta = codeMeta(node);
  const fence = parseCodeFence(className, meta);
  if (fence.language.toLowerCase() === "mermaid") {
    return (
      <MermaidBlock code={textContent(children)} incomplete={incomplete} />
    );
  }
  const iconName =
    fence.fileName ??
    (fence.language ? fileNameForLanguage(fence.language) : "");
  const lineNumbers = !/\bnoLineNumbers\b/.test(meta);
  const code = textContent(children);
  // Render the fallback label with the original language while using JS for
  // syntax colors (see .markdown-code-fallback-label in index.css).
  const isPlaintextFallback = PLAINTEXT_FENCE_LANGUAGES.has(
    fence.language.toLowerCase(),
  );

  const shell = (
    <div
      className="markdown-code-shell"
      dir="ltr"
      style={codeActionsWidth(actions)}
    >
      {iconName ? (
        <span className="markdown-code-icon" aria-hidden="true">
          <FileTypeIcon name={iconName} isDir={false} />
        </span>
      ) : null}
      {fence.filePath ? (
        <MarkdownCodePath path={fence.filePath} startLine={fence.startLine} />
      ) : isPlaintextFallback ? (
        <span className="markdown-code-fallback-label">{fence.language}</span>
      ) : null}
      <CodeActions code={code} bookmarkKind="code" disabled={incomplete} />
      <HighlightedCodeBlock
        code={code}
        isIncomplete={incomplete}
        language={highlightLanguageFor(fence.language)}
        lineNumbers={lineNumbers}
        startLine={fence.startLine}
        wrap={wrap}
      />
    </div>
  );
  // Fork (L-478): Visual answers. Without a drawable tree it stays this code block.
  if (VISUAL_FENCE_LANGUAGES.has(fence.language.toLowerCase()))
    return (
      <Suspense fallback={shell}>
        <VisualAnswer code={code} codeView={shell} />
      </Suspense>
    );
  return shell;
}

/** The shared block actions, pinned top-right over the code header (fork, L-197). */
function CodeActions({
  code,
  label = "code",
  disabled = false,
  bookmarkKind,
}: {
  code: string;
  label?: string;
  disabled?: boolean;
  bookmarkKind?: SessionBlockKind;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  return (
    <div ref={anchor} className="markdown-code-actions">
      <BlockActions
        label={label}
        bookmarkKind={bookmarkKind}
        anchor={anchor}
        disabled={disabled}
        content={() => ({ text: code.replace(/\r?\n$/, "") })}
      />
    </div>
  );
}

/** Lets the path and first line leave room for however many actions show. */
function codeActionsWidth(count: number): CSSProperties {
  return { "--code-actions-width": `${count * 24 + (count - 1) * 2}px` } as CSSProperties;
}

type MarkdownImageProps = ComponentProps<"img"> & { node?: unknown };

function ProjectMarkdownImage({
  path,
  alt,
  ...props
}: Omit<MarkdownImageProps, "src" | "node"> & { path: string }) {
  const { cwd, onOpenFile, onFileContextMenu } = useContext(FileOpenContext);
  const [preview, setPreview] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [decodeFailed, setDecodeFailed] = useState(false);
  const insideProject =
    !!cwd &&
    !cwd.startsWith("remote://") &&
    isEqualOrInside(path, cwd);

  useEffect(() => {
    if (!insideProject || !cwd) {
      setPreview(null);
      return;
    }
    let current = true;
    setDecodeFailed(false);
    setPreview(null);
    void loadProjectImagePreviewUrl(path, cwd).then((url) => {
      if (current) setPreview(url);
    });
    return () => {
      current = false;
    };
  }, [cwd, insideProject, path]);

  const label =
    alt?.trim() ||
    path.split(/[\\/]/).filter(Boolean).slice(-1)[0] ||
    "Image";
  if (!insideProject) {
    return (
      <span className="markdown-image-alt" role="img" aria-label={label}>
        {alt || label}
      </span>
    );
  }
  if (!preview || decodeFailed) {
    return (
      <span className="markdown-image-fallback">
        <span role="img" aria-label={label}>
          {alt || label}
        </span>
        {onOpenFile ? (
          <button
            type="button"
            className="chat-link ml-2 hover:underline"
            aria-label={`Open ${label}`}
            onClick={() => onOpenFile(path)}
            onContextMenu={(event) => onFileContextMenu?.(event, path)}
          >
            Open file
          </button>
        ) : null}
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        className="inline-block max-w-full cursor-zoom-in"
        aria-label={`View ${label}`}
        onClick={() => setLightboxOpen(true)}
        onContextMenu={(event) => onFileContextMenu?.(event, path)}
      >
        <img
          {...props}
          src={preview}
          alt={alt ?? ""}
          draggable={false}
          loading="lazy"
          onError={() => {
            setDecodeFailed(true);
            setPreview(null);
          }}
          className={`max-h-[min(28rem,70vh)] max-w-full rounded-lg object-contain ${props.className ?? ""}`}
        />
      </button>
      {lightboxOpen ? (
        <ImageLightbox
          src={preview}
          alt={alt ?? ""}
          onClose={() => setLightboxOpen(false)}
        />
      ) : null}
    </>
  );
}

const noteImageSrcCache = new Map<string, string>();

/**
 * Displayable src for a Notes/Tasks image (`note-assets/…`), cached for the
 * session. Shared by the preview and the Live editor.
 */
export async function loadNoteImageSrc(asset: string): Promise<string> {
  const cached = noteImageSrcCache.get(asset);
  if (cached) return cached;
  const path = await invoke<string>("notes_image_path", { asset });
  const src = convertFileSrc(path);
  noteImageSrcCache.set(asset, src);
  return src;
}

function NoteAssetImage({
  asset,
  alt,
  ...props
}: Omit<MarkdownImageProps, "src" | "node"> & { asset: string }) {
  const [src, setSrc] = useState(() => noteImageSrcCache.get(asset));

  useEffect(() => {
    if (src) return;
    let cancelled = false;
    void loadNoteImageSrc(asset)
      .then((next) => {
        if (!cancelled) setSrc(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [asset, src]);

  return (
    <img
      {...props}
      src={src}
      alt={alt ?? ""}
      data-note-image={asset}
      draggable={false}
      loading="lazy"
    />
  );
}

/** Images in replies get the shared block actions on hover (fork, L-197). */
function MarkdownImage(props: MarkdownImageProps) {
  const { documentImages } = useContext(FileOpenContext);
  const url = typeof props.src === "string" ? props.src.trim() : "";
  const image = <MarkdownImageContent {...props} />;
  if (documentImages || !url) return image;
  const markdown = `![${props.alt ?? ""}](${url.startsWith("data:") ? "data:…" : url})`;
  const anchor = { current: null as HTMLElement | null };
  return (
    <span
      data-overlay-actions=""
      ref={(node) => {
        anchor.current = node;
      }}
      className="relative inline-block max-w-full align-top"
    >
      {image}
      <span className="markdown-overlay-actions absolute top-1 right-1 z-[2] rounded-lg border border-content/10 bg-surface p-0.5 shadow-sm">
        <BlockActions
          label="image"
          anchor={anchor}
          // A pasted data image is too big to keep in the panel.
          bookmarkKind={url.startsWith("data:") ? undefined : "image"}
          content={() => ({ text: markdown })}
        />
      </span>
    </span>
  );
}

function MarkdownImageContent({
  src,
  alt,
  node: _node,
  ...props
}: MarkdownImageProps) {
  const allowRemoteMedia = useContext(RemoteMediaContext);
  const localMedia = useContext(LocalMediaContext);
  const { cwd, onOpenFile, documentImages } = useContext(FileOpenContext);
  const url = typeof src === "string" ? src.trim() : "";
  if (url.startsWith("data:image/")) {
    return <img {...props} src={url} alt={alt ?? ""} />;
  }
  if (url.startsWith(PROJECT_MARKDOWN_IMAGE_PREFIX)) {
    try {
      const path = decodeURIComponent(
        url.slice(PROJECT_MARKDOWN_IMAGE_PREFIX.length),
      );
      if (localMedia && isLocalMediaPath(path)) return <LocalMedia path={path} label={alt ?? ""} onOpen={onOpenFile ? () => onOpenFile(path) : undefined} fallback={null} />;
      return <ProjectMarkdownImage {...props} path={path} alt={alt} />;
    } catch {
      return alt ? (
        <span className="markdown-image-alt" role="img" aria-label={alt}>
          {alt}
        </span>
      ) : null;
    }
  }
  if (isNoteImagePath(url)) {
    return <NoteAssetImage {...props} asset={url} alt={alt} />;
  }
  if (documentImages) {
    const image = resolveDocumentImage(
      url,
      documentImages.documentPath,
      documentImages.root,
    );
    if (!image) return <ImageAltText alt={alt} title={url || undefined} />;
    return (
      <DocumentImage
        path={image.path}
        root={documentImages.root}
        relative={image.relative}
        alt={alt}
        title={props.title}
        width={props.width}
        height={props.height}
        align={(props as { align?: string }).align}
      />
    );
  }
  const file =
    localMedia && url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)
      ? resolveWorkspaceFileReference(url, cwd)
      : undefined;
  if (file && isLocalMediaPath(file.path)) {
    return (
      <LocalMedia
        path={file.path}
        label={alt ?? ""}
        onOpen={onOpenFile ? () => onOpenFile(file.path) : undefined}
        fallback={null}
      />
    );
  }
  if (allowRemoteMedia && url && isInboxMediaUrl(url))
    return <InboxMedia src={url} alt={alt ?? ""} />;
  if (alt)
    return (
      <span
        className="markdown-image-alt"
        role="img"
        aria-label={alt}
        data-blocked-image-source={url ? "true" : undefined}
      >
        {alt}
      </span>
    );
  return null;
}

/**
 * A document's `<picture>` shows its `<img>`, which loads through
 * MarkdownImage. A `<source>` would make the webview fetch its own URL
 * instead, so documents drop them.
 */
function MarkdownPictureSource({
  node: _node,
  ...props
}: ComponentProps<"source"> & { node?: unknown }) {
  const { documentImages } = useContext(FileOpenContext);
  return documentImages ? null : <source {...props} />;
}

const MARKDOWN_COMPONENTS = {
  a: MarkdownLink,
  code: MarkdownCode,
  img: MarkdownImage,
  table: MarkdownTable,
  blockquote: MarkdownQuote,
  source: MarkdownPictureSource,
  // Fork (L-573, L-574): elements only `rehypeReplyMarks` writes.
  "reply-option": ReplyOptionRow,
  "reply-check": ReplyCheck,
};

/**
 * With dir="auto" Streamdown wraps each block in
 * `<div dir="..." style="display: contents">`. WebKit's triple-click then runs
 * past the block to the end of the reply, because a contents box gives the
 * selection no block boundary to stop at (#496). Keep the per-block direction
 * but put it on a real block box; index.css zeroes its margins so spacing still
 * comes from the block inside it.
 */
const MarkdownCommit = createContext<
  ((index: number, content: string) => void) | null
>(null);

function DirectionalBlock({ dir, ...props }: BlockProps) {
  const committed = useContext(MarkdownCommit);
  useLayoutEffect(() => {
    committed?.(props.index, props.content);
  }, [committed, props.index, props.content]);
  // The word-fade plugin marks changed ancestors for Streamdown's memoized
  // elements, so removing its spans can reconcile the existing block.
  // A fade-end key change also tears down nested code/media in lists and can
  // briefly collapse the reply, clamping the transcript's scroll position.
  const block = <Block {...props} />;
  return dir ? (
    <div dir={dir} className="agent-markdown-block">
      {block}
    </div>
  ) : (
    block
  );
}

export const AgentMarkdown = memo(function AgentMarkdown({
  text,
  measurement,
  streaming,
  revealOnMount,
  className,
  cwd,
  onOpenFile,
  allowRemoteMedia,
  localMedia,
  linkPreviews = localMedia,
  replyMarks,
  hardBreaks,
  onSaveNote,
  documentPath,
}: {
  text: string;
  measurement?: StreamMeasurement;
  streaming?: boolean;
  /** Pace newly arrived output even if it finished before its first paint. */
  revealOnMount?: boolean;
  className?: string;
  cwd?: string;
  onOpenFile?: OpenFileFn;
  allowRemoteMedia?: boolean;
  /** Show local images and videos the text links to, in place of the links. */
  localMedia?: boolean;
  /** Fork (L-212): chat text, whose web links follow Link previews. Defaults to `localMedia`. */
  linkPreviews?: boolean;
  /** Fork (L-573, L-574): an agent's reply, whose options, labels and task lists we draw. */
  replyMarks?: boolean;
  /** Show a newline inside a block as a line break, as a document does (#591). */
  hardBreaks?: boolean;
  onSaveNote?: (text: string) => void | Promise<void>;
  /**
   * The Markdown file this text is, which shows the images it refers to in its
   * project, `cwd`.
   */
  documentPath?: string;
}) {
  const [fileMenu, setFileMenu] = useState<FileLinkMenu | null>(null);
  const [fileActionError, setFileActionError] = useState<string | null>(null);
  const onFileContextMenu = useCallback(
    (event: ReactMouseEvent, path: string, navigation?: EditorNavigation) => {
      event.preventDefault();
      event.stopPropagation();
      setFileMenu({ x: event.clientX, y: event.clientY, path, navigation });
    },
    [],
  );
  const fileOpen = useMemo(
    () => ({
      cwd,
      onOpenFile,
      onFileContextMenu,
      documentImages:
        documentPath && cwd ? { documentPath, root: cwd } : undefined,
    }),
    [cwd, onOpenFile, onFileContextMenu, documentPath],
  );
  const imageDefinitions = useMemo(
    () => collectMarkdownImageDefinitions(text),
    [text],
  );
  const imageDefinitionsRef = useRef(imageDefinitions);
  const hoverRoot = useRef<HTMLDivElement>(null);
  imageDefinitionsRef.current = imageDefinitions;
  const parseMarkdownBlocks = useCallback(
    (value: string) => parseStreamingMarkdown(value, imageDefinitionsRef.current),
    [],
  );
  const remarkPlugins = useMemo<PluggableList>(
    () => [
      ...Object.values(defaultRemarkPlugins),
      [
        remarkWorkspaceFileLinks,
        { cwd, documentImages: !!documentPath, imageDefinitions: () => imageDefinitionsRef.current },
      ],
    ],
    [cwd, documentPath],
  );
  const remoteMedia = !!allowRemoteMedia;
  const visible = useContext(TranscriptVisibility);
  const pace = useContext(TranscriptPacing);
  const pacingEnabled = usePacedReveal();
  const pacedReveal = pace && pacingEnabled && pacedRevealPreferred();
  const linkPreviewMode = useLinkPreviewMode();
  // Both hooks keep their identity when the preference changes during a reply.
  const smooth = usePacedText(
    text,
    !!streaming,
    revealOnMount,
    visible && pacedReveal,
  );
  const immediate = useStreamedText(
    text,
    !!streaming,
    revealOnMount,
    visible && !pacedReveal,
  );
  const paced = pacedReveal ? smooth : immediate;
  // Chips wait for the finished text so a half-streamed URL is never fetched.
  const chatLinksHover = !!linkPreviews && linkPreviewMode !== "off";
  const chatLinksChips =
    chatLinksHover &&
    linkPreviewMode === "always" &&
    !streaming &&
    !paced.revealing;
  const chatLinks = useMemo(
    () => ({ hover: chatLinksHover, chips: chatLinksChips }),
    [chatLinksHover, chatLinksChips],
  );
  const presented = useStreamPresentation(measurement, text.length, visible);
  // Only instrumentation needs the expected block list outside Streamdown.
  // Feed that same list to its parser so measuring never doubles the parsing.
  const measuredBlocks = useMemo(
    () => (measurement ? parseMarkdownBlocks(paced.text) : undefined),
    [measurement, paced.text, parseMarkdownBlocks],
  );
  const parseBlocks = useCallback(
    (source: string) => measuredBlocks ?? parseMarkdownBlocks(source),
    [measuredBlocks, parseMarkdownBlocks],
  );
  const blockCommitted = useMemo(() => {
    if (!measuredBlocks) return null;
    const committed = new Set<number>();
    return (index: number, content: string) => {
      if (measuredBlocks[index] !== content) return;
      committed.add(index);
      if (committed.size === measuredBlocks.length)
        presented(paced.text.length);
    };
  }, [measuredBlocks, paced.text.length, presented]);
  const cadence = useCadenceFade(paced.text);
  const fadeMs = pacedReveal ? WORD_FADE_MS : cadence.durationMs;
  const fading = useWordFading(!!streaming || paced.revealing, fadeMs);
  const fadeStyle = pacedReveal
    ? undefined
    : ({
        "--word-fade-ms": `${fadeMs}ms`,
        "--word-fade-ease": cadence.easing,
      } as CSSProperties);
  const inheritedTableActions = useContext(MarkdownTableContext);
  const tableActions = useMemo(
    () => ({
      onSaveNote: onSaveNote ?? inheritedTableActions.onSaveNote,
      onAddToTask: inheritedTableActions.onAddToTask,
      onBookmarkBlock: inheritedTableActions.onBookmarkBlock,
      streaming:
        !!streaming || !!inheritedTableActions.streaming || paced.revealing,
    }),
    [
      onSaveNote,
      inheritedTableActions.onSaveNote,
      inheritedTableActions.onAddToTask,
      inheritedTableActions.onBookmarkBlock,
      inheritedTableActions.streaming,
      streaming,
      paced.revealing,
    ],
  );
  // Spans stay while words are fading so a word already on screen keeps its
  // element. Dropping one mid-fade would remount it and fade it again. Once
  // the fade is over they come off, or a finished reply would keep a span per
  // word for as long as this transcript stays mounted.
  const isDocument = !!fileOpen.documentImages;
  const baseRehypePlugins = fading
    ? remoteMedia
      ? FADING_INBOX_MEDIA_REHYPE_PLUGINS
      : isDocument
        ? FADING_DOCUMENT_REHYPE_PLUGINS
        : FADING_MARKDOWN_REHYPE_PLUGINS
    : remoteMedia
      ? INBOX_MEDIA_REHYPE_PLUGINS
      : isDocument
        ? DOCUMENT_REHYPE_PLUGINS
        : MARKDOWN_REHYPE_PLUGINS;
  // Hard breaks go last, so nothing after them undoes them, and after the word
  // fade, whose word spans would otherwise hide the newlines from them.
  // Sole links are marked after sanitizing, which would drop the mark (L-217).
  // Reply marks wait for the finished text: half an option is not a choice yet.
  const markReply = !!replyMarks && !streaming && !paced.revealing && !fading;
  const rehypePlugins = useMemo<PluggableList>(
    () => [
      ...baseRehypePlugins,
      ...(markReply
        ? [[rehypeReplyMarks, replyQuestions(text)] satisfies Pluggable]
        : []),
      rehypeSoleLinks,
      ...(hardBreaks ? [rehypeHardBreaks] : []),
    ],
    [baseRehypePlugins, hardBreaks, markReply, text],
  );

  const onFileMenuPick = (id: string) => {
    if (!fileMenu) return;
    const path = fileMenu.path;
    setFileMenu(null);
    setFileActionError(null);

    if (id === "open-monocode") {
      if (fileMenu.navigation) onOpenFile?.(path, fileMenu.navigation);
      else onOpenFile?.(path);
      return;
    }

    let run: (target: string) => Promise<void>;
    switch (id) {
      case "open-default":
        run = openPathWithDefaultApp;
        break;
      case "reveal":
        run = revealPath;
        break;
      case "copy-path":
        run = copyText;
        break;
      case "copy-relative-path":
        run = (target) => copyText(displayPath(target, cwd));
        break;
      default:
        return;
    }
    // Fork (L-369): the same file Open finds, when the name the agent wrote
    // isn't in this project.
    const action = (cwd ? resolveOpenablePath(cwd, path) : Promise.resolve(undefined))
      .catch(() => undefined)
      .then((found) => run(found ?? path));
    void action.catch((error) => {
      console.error(`Failed to run file-link action ${id}:`, error);
      setFileActionError(
        `Could not ${id === "open-default" ? "open the file in its default app" : "complete the file action"}: ${String(error)}`,
      );
    });
  };

  return (
    <RemoteMediaContext.Provider value={remoteMedia}>
      <LocalMediaContext.Provider value={!!localMedia}>
        <ChatLinksContext.Provider value={chatLinks}>
        <FileOpenContext.Provider value={fileOpen}>
          <>
            {/* Streamdown takes no style; a contents box passes the fade timing down. */}
            <div ref={hoverRoot} className="contents" style={fadeStyle}>
              <MarkdownTableContext.Provider value={tableActions}><MarkdownCommit.Provider value={blockCommitted}>
                <Streamdown
                  BlockComponent={DirectionalBlock}
                  className={`agent-markdown min-w-0 font-sans text-sm leading-6 ${fading ? "word-fading" : ""} ${className ?? ""}`}
                  components={MARKDOWN_COMPONENTS}
                  controls={false}
                  dir="auto"
                  isAnimating={!!streaming || paced.revealing}
                  parseIncompleteMarkdown={false}
                  parseMarkdownIntoBlocksFn={parseBlocks}
                  plugins={MARKDOWN_PLUGINS}
                  remarkPlugins={remarkPlugins}
                  rehypePlugins={rehypePlugins}
                >
                  {paced.text}
                </Streamdown>
                <HoverBlockActions rootRef={hoverRoot} source={text} />
              </MarkdownCommit.Provider></MarkdownTableContext.Provider>
            </div>
            {fileMenu ? (
              <ExplorerMenu
                x={fileMenu.x}
                y={fileMenu.y}
                items={fileLinkMenuItems(!!onOpenFile, !!cwd)}
                ariaLabel="File link actions"
                onPick={onFileMenuPick}
                onClose={() => setFileMenu(null)}
              />
            ) : null}
            {fileActionError ? (
              <FileActionError
                message={fileActionError}
                onDismiss={() => setFileActionError(null)}
              />
            ) : null}
          </>
        </FileOpenContext.Provider>
        </ChatLinksContext.Provider>
      </LocalMediaContext.Provider>
    </RemoteMediaContext.Provider>
  );
});

export const MarkdownPreview = memo(function MarkdownPreview({
  text,
  streaming,
  cwd,
  onOpenFile,
  header,
  hardBreaks,
  documentPath,
}: {
  text: string;
  streaming?: boolean;
  cwd?: string;
  onOpenFile?: OpenFileFn;
  header?: ReactNode;
  hardBreaks?: boolean;
  /** The Markdown file shown, whose images load from the project, `cwd`. */
  documentPath?: string;
}) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();

  return (
    <div
      ref={lockOverscroll}
      tabIndex={0}
      role="region"
      aria-label="Markdown preview"
      className="markdown-preview h-full overflow-y-auto overscroll-none [overflow-anchor:none]"
    >
      <div className="px-6 py-8">
        {header}
        <AgentMarkdown
          text={text}
          streaming={streaming}
          cwd={cwd}
          onOpenFile={onOpenFile}
          hardBreaks={hardBreaks}
          documentPath={documentPath}
        />
      </div>
    </div>
  );
});

export const MarkdownSource = memo(function MarkdownSource({
  text,
}: {
  text: string;
}) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();

  return (
    <div
      ref={lockOverscroll}
      tabIndex={0}
      role="region"
      aria-label="Markdown source"
      className="markdown-preview h-full overflow-y-auto overscroll-none [overflow-anchor:none]"
    >
      <pre className="min-h-full min-w-0 whitespace-pre-wrap wrap-break-word px-4 py-3 font-mono text-[13px] leading-5 text-content/85">
        <MarkdownSourceHighlight text={text} />
      </pre>
    </div>
  );
});

export function MarkdownSourceHighlight({ text }: { text: string }) {
  if (!text) return null;
  return (
    <>
      {text.split(/(\n)/).map((part, index) =>
        part === "\n" ? (
          "\n"
        ) : isAtxHeadingLine(part) ? (
          <span key={index} className="markdown-source-heading">
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function MermaidBlock({
  code,
  incomplete,
}: {
  code: string;
  incomplete: boolean;
}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const colorScheme = useColorScheme();
  const actions = useBlockActionCount();

  useEffect(() => {
    if (incomplete) {
      setSvg(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setSvg(null);
    setFailed(false);
    const id = `mermaid-${Math.abs(hashCode(code)).toString(36)}-${Date.now().toString(36)}`;
    void mermaid
      .getMermaid({
        ...MERMAID_BASE_CONFIG,
        theme: colorScheme === "light" ? "default" : "dark",
      })
      .render(id, code)
      .then((result) => {
        if (cancelled) return;
        setSvg(result.svg);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [code, incomplete, colorScheme]);

  if (incomplete || failed) {
    return (
      <div
        className="markdown-code-shell"
        dir="ltr"
        style={codeActionsWidth(actions)}
      >
        <span className="markdown-code-icon" aria-hidden="true">
          <FileTypeIcon name="diagram.mmd" isDir={false} />
        </span>
        <CodeActions code={code} label="diagram" disabled={incomplete} />
        <HighlightedCodeBlock
          code={code}
          isIncomplete={incomplete}
          language="mermaid"
          lineNumbers={false}
        />
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="h-32 animate-pulse rounded-[10px] border border-content/10 bg-content/6" />
    );
  }

  return (
    <div data-overlay-actions="" className="relative" dir="ltr">
      <div
        className="mermaid-block overflow-x-auto rounded-[10px] border border-content/10 bg-content/6 p-3"
        data-streamdown="mermaid-block"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <span className="markdown-overlay-actions absolute top-1.5 right-1.5 z-[2] rounded-lg border border-content/10 bg-surface p-0.5 shadow-sm">
        <BlockActions
          label="diagram"
          content={() => ({ text: mermaidFence(code) })}
        />
      </span>
    </div>
  );
}

function hashCode(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

function codeMeta(node: unknown): string {
  if (!node || typeof node !== "object" || !("properties" in node)) return "";
  const properties = node.properties;
  if (
    !properties ||
    typeof properties !== "object" ||
    !("metastring" in properties)
  ) {
    return "";
  }
  return typeof properties.metastring === "string" ? properties.metastring : "";
}

function textContent(value: ReactNode): string {
  if (typeof value === "string" || typeof value === "number")
    return String(value);
  if (Array.isArray(value)) return value.map(textContent).join("");
  if (isValidElement<{ children?: ReactNode }>(value)) {
    return textContent(value.props.children);
  }
  return "";
}

function parseCodeFence(
  className: string | undefined,
  meta: string,
): {
  language: string;
  startLine?: number;
  fileName?: string;
  filePath?: string;
} {
  const raw = className?.match(/\blanguage-([^\s]+)/)?.[1] ?? "";
  const metaStart = meta.match(/\bstartLine=(\d+)/);
  const metaStartLine = metaStart ? Number(metaStart[1]) : undefined;

  const citation = raw.match(/^(\d+):(\d+):(.+)$/);
  if (citation) {
    const filePath = citation[3];
    const fileName = filePath.split(/[/\\]/).filter(Boolean).pop() ?? filePath;
    return {
      language: languageFromFileName(fileName),
      startLine: Number(citation[1]),
      fileName,
      filePath,
    };
  }

  if (/[/\\]/.test(raw)) {
    const fileName = raw.split(/[/\\]/).filter(Boolean).pop() ?? raw;
    return {
      language: languageFromFileName(fileName),
      startLine: metaStartLine,
      fileName,
      filePath: raw,
    };
  }

  return { language: raw, startLine: metaStartLine };
}

function MarkdownCodePath({
  path,
  startLine,
}: {
  path: string;
  startLine?: number;
}) {
  const { cwd, onOpenFile, onFileContextMenu } = useContext(FileOpenContext);
  const file = resolveWorkspaceFileReference(path, cwd);
  if (!file || !onOpenFile) {
    return <span className="markdown-code-path">{path}</span>;
  }
  const navigation =
    file.navigation ??
    (startLine && startLine > 0 ? { line: startLine } : undefined);
  return (
    <button
      type="button"
      className="markdown-code-path markdown-code-path-link"
      title={file.path}
      onClick={() => onOpenFile(file.path, navigation)}
      onContextMenu={(event) =>
        onFileContextMenu?.(event, file.path, navigation)
      }
    >
      {path}
    </button>
  );
}

function languageFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower === "dockerfile") return "dockerfile";
  if (lower === "makefile") return "makefile";
  const ext = lower.includes(".")
    ? lower.slice(lower.lastIndexOf(".") + 1)
    : lower;
  return LANGUAGE_FROM_EXT[ext] ?? ext;
}

function fileNameForLanguage(language: string): string {
  const key = language.toLowerCase();
  return LANGUAGE_FILE_NAMES[key] ?? `code.${key}`;
}

function inlineFileName(value: string): string | undefined {
  const text = value.trim();
  if (!text || text.length > 240 || /\s/.test(text)) return undefined;

  const withoutLocation = text.replace(
    /(?::\d+(?::\d+)?|#L\d+(?:-L\d+)?)$/,
    "",
  );
  const fileName = withoutLocation.split(/[/\\]/).filter(Boolean).pop();
  if (!fileName || !/^[\w%@+().-]+$/.test(fileName)) return undefined;

  if (isExtensionlessFileName(fileName)) {
    return fileName;
  }

  const extension = fileName.includes(".")
    ? fileName.split(".").pop()
    : undefined;
  return extension && /^[a-z][a-z0-9+-]{0,11}$/i.test(extension)
    ? fileName
    : undefined;
}

function mermaidFence(code: string): string {
  const fence = "```";
  return `${fence}mermaid\n${code.replace(/\r?\n$/, "")}\n${fence}`;
}
