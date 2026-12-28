import { useMemo, useState, type ReactNode } from "react";
import { CheckCircle, CircleDashed, Download, Loader } from "../../../shared/ui/icons";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import { dontFetch, fetchAgain, fetchQueue, stopFetching } from "../model/resourceFetch";
import { canFetch, contentName, isVideoLink, type Resource, type ResourceContent } from "../model/resourceModel";
import { useResources } from "../model/resourceStore";
import { SECTION_BUTTON } from "./ResourceAnalysisSection";
import { useOnline } from "./ResourceFetchButton";
import { ResourceVideoRow } from "./ResourceVideoRow";

const SECTION = "flex flex-col gap-2 rounded-lg border border-content/10 bg-content/5 px-3 py-2.5";
const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
/** Folded text shows its start; a whole book is only laid out when asked for. */
const PREVIEW = 1_600;

function publishedOn(published: string | undefined): string {
  if (!published) return "";
  const at = Date.parse(published);
  return Number.isNaN(at) ? published : DATE.format(at);
}

/** The first paragraphs, up to about `PREVIEW` characters. */
function startOf(text: string): string {
  if (text.length <= PREVIEW) return text;
  const edge = text.lastIndexOf("\n\n", PREVIEW);
  return text.slice(0, edge > PREVIEW / 3 ? edge : PREVIEW);
}

function SavedText({ content, dir }: { content: ResourceContent; dir: string | null }): ReactNode {
  const [open, setOpen] = useState(false);
  const text = content.text ?? "";
  const start = useMemo(() => startOf(text), [text]);
  const long = start !== text;
  const folder = dir?.replace(/\\/g, "/");
  return (
    <>
      <div
        className={`min-w-0 text-[13px] leading-relaxed text-content/85 ${
          long && !open
            ? "[mask-image:linear-gradient(to_bottom,black_60%,transparent)]"
            : ""
        }`}
      >
        <AgentMarkdown
          text={open ? text : start}
          {...(folder ? { cwd: folder, documentPath: `${folder}/item.json` } : {})}
          hardBreaks={content.kind === "post"}
        />
      </div>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="self-start rounded text-[12px] text-content/55 underline-offset-2 outline-none hover:text-content hover:underline focus-visible:ring-1 focus-visible:ring-accent"
        >
          {open ? "Show less" : content.kind === "video" ? "Show the whole transcript" : `Show the whole ${contentName(content)}`}
        </button>
      ) : null}
      {content.partial ? (
        <p className="text-[12px] text-content/50">
          {content.kind === "post"
            ? "X gives out only part of this post. Open it in Chrome and save it with Save to Hari for the whole post and its pictures."
            : `This ${content.kind === "video" ? "transcript" : "page"} is very long, so only its start is saved.`}
        </p>
      ) : null}
    </>
  );
}

/**
 * What the saved link says (L-580): the post or article, who wrote it and
 * when, with Fetch, Try again and Fetch again; and its video (L-581). Reads
 * the live item, so it fills in while the detail is open.
 */
export function ResourceContentSection({ resource }: { resource: Resource }): ReactNode {
  const store = useResources(false);
  const live = store.own.find((item) => item.id === resource.id) ?? resource;
  const queue = fetchQueue.use();
  const online = useOnline();
  const { content } = live;
  const kept = content?.status === "done" ? content : null;
  const about = [content?.author, publishedOn(content?.published)].filter(Boolean).join(" · ");
  if (isVideoLink(live) || content?.kind === "video") {
    return (
      <section aria-label="Video" className={SECTION}>
        <ResourceVideoRow resource={live} />
        {about ? <p className="truncate text-[12px] text-content/55">{about}</p> : null}
        {kept?.text ? <SavedText key={kept.at} content={kept} dir={live.dir} /> : null}
      </section>
    );
  }
  if (!kept && !canFetch(live)) return null;

  const state = fetchQueue.statusOf(live.id, queue) ?? content?.status;
  const status =
    state === "running"
      ? "Fetching the full text…"
      : state === "queued"
        ? online
          ? "Waiting to be fetched"
          : "Waiting for the internet"
        : kept
          ? ["Full text", about].filter(Boolean).join(" · ")
          : state === "failed"
            ? "The full text couldn’t be fetched"
            : "Full text not fetched yet";
  const working = state === "running" || state === "queued";

  return (
    <section aria-label="Full text" className={SECTION}>
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px] text-content/55">
          {state === "running" ? (
            <Loader aria-hidden className="size-3.5 shrink-0 text-accent motion-safe:animate-spin" />
          ) : kept ? (
            <CheckCircle aria-hidden className="size-3.5 shrink-0" strokeWidth={1.7} />
          ) : (
            <CircleDashed aria-hidden className="size-3.5 shrink-0" strokeWidth={1.7} />
          )}
          <span className="truncate" role="status" aria-live="polite">
            {status}
          </span>
        </span>
        {working ? (
          <button
            type="button"
            onClick={() => (state === "running" ? stopFetching() : dontFetch(live.id))}
            className={SECTION_BUTTON}
          >
            {state === "running" ? "Stop" : "Remove from queue"}
          </button>
        ) : canFetch(live) ? (
          <button
            type="button"
            disabled={!online}
            title={online ? undefined : "You’re offline"}
            onClick={() => fetchAgain(live.id)}
            className={SECTION_BUTTON}
          >
            <Download aria-hidden className="size-3.5" strokeWidth={1.7} />
            {kept ? "Fetch again" : state === "failed" ? "Try again" : "Fetch"}
          </button>
        ) : null}
      </div>
      {content?.error && !working ? (
        <p className="text-[12px] text-amber-400/80 [text-wrap:pretty]">{content.error}</p>
      ) : null}
      {kept ? <SavedText key={kept.at} content={kept} dir={live.dir} /> : null}
      {content?.video ? <ResourceVideoRow resource={live} /> : null}
    </section>
  );
}
