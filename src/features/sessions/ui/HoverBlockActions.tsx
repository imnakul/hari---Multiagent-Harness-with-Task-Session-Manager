import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { copyFormattedText } from "../../../platform/tauri/clipboard";
import { BlockActions } from "./BlockActions";
import { MarkdownTableContext } from "./markdownBlockContext";
import {
  altClickContent,
  hoverTargetAt,
  listContent,
  sectionContent,
  type HoverTarget,
} from "./hoverBlockTargets";

const HOST_ATTRIBUTE = "data-hover-actions-host";
const ROOT_ATTRIBUTE = "data-hover-actions-root";
/** Space between the row and the start of the faded text. */
const FADE_GAP_PX = 8;
const ROW_VARS = ["--hover-actions-width", "--hover-actions-band"] as const;
const COPIED_ATTRIBUTE = "data-block-copied";
const COPIED_MS = 900;

/**
 * Fork (L-401): one floating action row per agent reply. Hovering a heading
 * offers its section (the heading and everything under it); hovering a list
 * offers the whole list. Alt+click copies one paragraph or list item. Code,
 * tables, quotes, diagrams and images keep their own rows (L-197).
 *
 * The row is portalled into the reply's Markdown root (L-550), placed over the
 * hovered element's end edge. It slides in from that edge while the text
 * under it fades out (a CSS mask on the hovered element), so the buttons
 * never sit on top of readable text. Being outside the element keeps the row
 * itself out of the mask.
 */
export function HoverBlockActions({
  rootRef,
  source,
}: {
  /** Element around the Streamdown root; events are delegated from here. */
  rootRef: RefObject<HTMLElement | null>;
  /** The reply's Markdown, read at click time. */
  source: string;
}): ReactElement | null {
  const { streaming } = useContext(MarkdownTableContext);
  const [target, setTarget] = useState<HoverTarget | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const anchor = useRef<HTMLElement | null>(null);
  anchor.current = target?.element ?? null;
  const rowRef = useRef<HTMLDivElement | null>(null);
  const shown = !!target && !streaming && target.element.isConnected;

  useEffect(() => {
    const wrapper = rootRef.current;
    if (!wrapper) return;
    const markdownRoot = (): HTMLElement | null => wrapper.querySelector<HTMLElement>(".agent-markdown");
    const onOver = (event: PointerEvent): void => {
      if (event.pointerType !== "mouse") return;
      const root = markdownRoot();
      if (!root || !(event.target instanceof Element)) return;
      // Moving onto the row itself keeps it.
      if (event.target.closest("[data-hover-actions]")) return;
      const next = hoverTargetAt(event.target, root);
      setTarget((current) =>
        current?.element === next?.element && current?.kind === next?.kind ? current : next,
      );
    };
    const onLeave = (): void => setTarget(null);
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const onClick = (event: MouseEvent): void => {
      if (!event.altKey || event.button !== 0) return;
      const root = markdownRoot();
      if (!root || !(event.target instanceof Element)) return;
      const hit = altClickContent(event.target, root);
      if (!hit) return;
      event.preventDefault();
      event.stopPropagation();
      const { element, content } = hit;
      void copyFormattedText(content.text, content.html ?? content.text).then(
        () => {
          setAnnouncement(element.tagName === "LI" ? "List item copied" : "Paragraph copied");
          element.removeAttribute(COPIED_ATTRIBUTE);
          // A reflow restarts the flash when the same block is copied twice.
          void element.offsetWidth;
          element.setAttribute(COPIED_ATTRIBUTE, "");
          const timer = setTimeout(() => {
            element.removeAttribute(COPIED_ATTRIBUTE);
            timers.delete(timer);
          }, COPIED_MS);
          timers.add(timer);
        },
        (failure: unknown) =>
          setAnnouncement(`Could not copy. ${failure instanceof Error ? failure.message : String(failure)}`),
      );
    };
    wrapper.addEventListener("pointerover", onOver);
    wrapper.addEventListener("pointerleave", onLeave);
    wrapper.addEventListener("click", onClick, true);
    return () => {
      wrapper.removeEventListener("pointerover", onOver);
      wrapper.removeEventListener("pointerleave", onLeave);
      wrapper.removeEventListener("click", onClick, true);
      for (const timer of timers) clearTimeout(timer);
    };
  }, [rootRef]);

  // Place the row over the hovered element's end edge and fade the text under
  // it. The mark and sizes go when the row moves on or hides.
  useLayoutEffect(() => {
    if (!shown || !target) return;
    const host = target.element;
    const root = host.closest<HTMLElement>(".agent-markdown");
    const row = rowRef.current;
    if (!root || !row) return;
    const rtl = getComputedStyle(host).direction === "rtl";
    const place = (): void => {
      const hostBox = host.getBoundingClientRect();
      const rootBox = root.getBoundingClientRect();
      const rowHeight = row.offsetHeight;
      const centred = target.kind === "section";
      const top = hostBox.top - rootBox.top + (centred ? (hostBox.height - rowHeight) / 2 : 0);
      row.style.top = `${Math.round(top)}px`;
      row.style.left = rtl ? `${Math.round(hostBox.left - rootBox.left)}px` : "";
      row.style.right = rtl ? "" : `${Math.round(rootBox.right - hostBox.right)}px`;
      root.style.setProperty("--hover-actions-width", `${row.offsetWidth + FADE_GAP_PX}px`);
      // A heading fades across its whole height; a list only beside the row.
      root.style.setProperty(
        "--hover-actions-band",
        `${Math.ceil(centred ? hostBox.height : rowHeight + 2)}px`,
      );
    };
    place();
    root.setAttribute(ROOT_ATTRIBUTE, "");
    host.setAttribute(HOST_ATTRIBUTE, rtl ? `${target.kind}-rtl` : target.kind);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    resize?.observe(root);
    resize?.observe(host);
    return () => {
      resize?.disconnect();
      host.removeAttribute(HOST_ATTRIBUTE);
      root.removeAttribute(ROOT_ATTRIBUTE);
      for (const name of ROW_VARS) root.style.removeProperty(name);
    };
  }, [shown, target]);

  // Only after an Alt+click copy: a live region in every reply would crowd the
  // transcript's own status messages.
  const status = announcement ? (
    <span role="status" className="sr-only">
      {announcement}
    </span>
  ) : null;
  if (!shown || !target) return status;
  const { kind, element } = target;
  const root = element.closest<HTMLElement>(".agent-markdown");
  if (!root) return status;
  return (
    <>
      {status}
      {createPortal(
        <div
          // A new key per element replays the slide-in when the row moves on.
          key={rowKey(element)}
          ref={rowRef}
          data-hover-actions=""
          className="markdown-hover-actions"
        >
          <BlockActions
            label={kind}
            bookmarkKind={kind === "list" ? "list" : undefined}
            anchor={anchor}
            className="rounded-lg border border-content/10 bg-surface p-0.5 shadow-sm"
            content={() => {
              const root = rootRef.current?.querySelector<HTMLElement>(".agent-markdown");
              if (!root || !element.isConnected) return null;
              return kind === "section"
                ? sectionContent(element, root, sourceRef.current)
                : listContent(element);
            }}
          />
        </div>,
        root,
      )}
    </>
  );
}

const rowKeys = new WeakMap<Element, number>();
let nextRowKey = 0;

function rowKey(element: Element): number {
  let key = rowKeys.get(element);
  if (key === undefined) {
    key = nextRowKey++;
    rowKeys.set(element, key);
  }
  return key;
}
