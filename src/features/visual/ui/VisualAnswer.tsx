/**
 * Fork (L-478): draws an agent's `openui` block as UI. Loaded lazily by
 * AgentMarkdown the first time such a block appears.
 *
 * It renders text, shapes and numbers from a whitelisted tree (`parseVisual`):
 * no HTML, links, images or network, and nothing the agent wrote runs. The
 * only interaction is our own: ticking a Checklist (saved on this computer),
 * switching Tabs, opening a Collapsible and copying a path or code sample.
 */
import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import { copyText } from "../../../platform/tauri/clipboard";
import { SegmentedSwitch } from "../../../shared/ui/SegmentedSwitch";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code,
  Copy,
  DashboardSquare,
  File,
  Folder,
  Lock,
} from "../../../shared/ui/icons";
import { checklistKey, readChecks, writeChecks } from "../model/visualChecks";
import {
  parseVisual,
  type VisualField,
  type VisualNode,
  type VisualTone,
  type VisualTreeEntry,
} from "../model/visualLibrary";

const TONE_CLASSES: Record<VisualTone, string> = {
  neutral: "bg-content/8 text-content/75",
  info: "bg-sky-500/15 text-sky-700 dark:bg-sky-400/10 dark:text-sky-200/90",
  success: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200/90",
  warning: "bg-amber-500/15 text-amber-700 dark:bg-amber-400/10 dark:text-amber-200/90",
  danger: "bg-red-500/15 text-red-700 dark:bg-red-400/10 dark:text-red-200/90",
};

/** Shown with a word, so the change is not read from color alone. */
const CHANGE_DOWN = /^\s*[-−]/;

const METHOD_TONES: Record<string, VisualTone> = {
  GET: "info",
  POST: "success",
  PUT: "warning",
  PATCH: "warning",
  DELETE: "danger",
};

const BOX = "rounded-xl border border-content/10 bg-content/5";

function CopyButton({ text, label }: { text: string; label: string }): ReactElement {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    copyText(text).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => setCopied(false),
    );
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-content/45 transition-colors hover:bg-content/10 hover:text-content/80"
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    </button>
  );
}

function ChecklistView({ items, title }: { items: string[]; title?: string }): ReactElement {
  const key = checklistKey(title, items);
  const [ticked, setTicked] = useState<{ key: string; indexes: number[] }>(() => ({
    key,
    indexes: readChecks(key),
  }));
  // The same checklist drawn again with new items (streaming) reads its own ticks.
  const indexes = ticked.key === key ? ticked.indexes : readChecks(key);
  const toggle = (index: number) => {
    const next = indexes.includes(index) ? indexes.filter((i) => i !== index) : [...indexes, index];
    writeChecks(key, next);
    setTicked({ key, indexes: next });
  };
  const done = items.filter((_, index) => indexes.includes(index)).length;
  return (
    <section className={`flex flex-col gap-1 p-2 ${BOX}`}>
      <div className="flex items-center justify-between px-1 pb-0.5 text-[0.85em]">
        <span className="font-medium text-content">{title ?? "Checklist"}</span>
        <span className="tabular-nums text-content/50">
          {done} / {items.length}
        </span>
      </div>
      <ul className="flex flex-col">
        {items.map((item, index) => {
          const checked = indexes.includes(index);
          return (
            <li key={index}>
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggle(index)}
                className="flex w-full items-start gap-2 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-content/5"
              >
                <span
                  className={`mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors ${
                    checked ? "border-accent bg-accent text-white" : "border-content/30"
                  }`}
                >
                  {checked ? <Check size={12} aria-hidden="true" /> : null}
                </span>
                <span
                  className={`leading-snug transition-colors ${
                    checked ? "text-content/45 line-through" : "text-content/85"
                  }`}
                >
                  {item}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TabsView({ tabs }: { tabs: { label: string; panel: VisualNode }[] }): ReactElement {
  const [picked, setSelected] = useState("0");
  // A tab that went away while streaming falls back to the first.
  const selected = Number(picked) < tabs.length ? picked : "0";
  const current = tabs[Number(selected)];
  return (
    <div className="flex flex-col gap-2">
      <div className="max-w-full overflow-x-auto">
        <SegmentedSwitch
          ariaLabel="Sections"
          options={tabs.map((tab, index) => ({ id: String(index), label: tab.label }))}
          value={selected}
          onChange={setSelected}
        />
      </div>
      {current ? <Visual node={current.panel} /> : null}
    </div>
  );
}

function FieldsView({ rows }: { rows: VisualField[] }): ReactElement {
  return (
    <div className="overflow-x-auto rounded-xl border border-content/10">
      <table className="w-full border-collapse text-left text-[0.9em]">
        <thead className="bg-content/5 text-content/60">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Field</th>
            <th scope="col" className="px-3 py-2 font-medium">Type</th>
            <th scope="col" className="px-3 py-2 font-medium">Note</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-content/10 align-top">
              <td className="px-3 py-2">
                <span className="font-mono text-[0.9em] text-content">{row.name}</span>
                {row.required ? (
                  <span className={`ml-1.5 rounded-full px-1.5 py-px text-[0.75em] ${TONE_CLASSES.warning}`}>
                    required
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2 font-mono text-[0.9em] text-content/60">{row.type}</td>
              <td className="px-3 py-2 text-content/80">{row.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TreeLevel({ entries }: { entries: VisualTreeEntry[] }): ReactElement {
  return (
    <ul className="flex flex-col">
      {entries.map((entry, index) => {
        const folder = entry.children.length > 0;
        const Icon = folder ? Folder : File;
        return (
          <li key={index}>
            <span className="flex items-center gap-1.5 py-0.5">
              <Icon size={14} className={folder ? "text-accent/80" : "text-content/45"} aria-hidden="true" />
              <span className={folder ? "text-content" : "text-content/80"}>{entry.name}</span>
            </span>
            {folder ? (
              <div className="ml-[7px] border-l border-content/10 pl-3">
                <TreeLevel entries={entry.children} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Visual({ node }: { node: VisualNode }): ReactElement {
  switch (node.kind) {
    case "stack":
      return (
        <div className={node.direction === "row" ? "flex flex-wrap items-start gap-2" : "flex flex-col gap-2.5"}>
          {node.children.map((child, index) =>
            node.direction === "row" ? (
              // Badges keep their own width; everything else shares the row.
              <div key={index} className={child.kind === "badge" ? "flex-none" : "min-w-[9rem] flex-1"}>
                <Visual node={child} />
              </div>
            ) : (
              <Visual key={index} node={child} />
            ),
          )}
        </div>
      );
    case "card":
      return (
        <section className="flex flex-col gap-2 rounded-xl border border-content/10 bg-content/5 p-3">
          {node.title ? (
            <h4 className="text-[0.95em] font-medium text-content">{node.title}</h4>
          ) : null}
          {node.children.map((child, index) => (
            <Visual key={index} node={child} />
          ))}
        </section>
      );
    case "heading":
      return <h4 className="text-[1.05em] font-semibold text-content">{node.text}</h4>;
    case "text":
      return (
        <p className={`leading-relaxed ${node.muted ? "text-content/60" : "text-content/85"}`}>
          {node.text}
        </p>
      );
    case "stat":
      return (
        <div className="flex flex-col gap-0.5 rounded-xl border border-content/10 bg-content/5 px-3 py-2.5">
          <span className="text-[0.8em] text-content/55">{node.label}</span>
          <span className="text-[1.5em] font-semibold leading-tight tabular-nums text-content">
            {node.value}
          </span>
          {node.change ? (
            <span
              className={`text-[0.8em] tabular-nums ${
                CHANGE_DOWN.test(node.change)
                  ? "text-red-700 dark:text-red-300/90"
                  : "text-emerald-700 dark:text-emerald-300/90"
              }`}
            >
              {node.change}
            </span>
          ) : null}
        </div>
      );
    case "badge":
      return (
        <span
          className={`inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[0.8em] font-medium ${TONE_CLASSES[node.tone]}`}
        >
          {node.text}
        </span>
      );
    case "callout":
      return (
        <p className={`rounded-lg px-3 py-2 leading-relaxed ${TONE_CLASSES[node.tone]}`}>{node.text}</p>
      );
    case "list": {
      const items = node.items.map((item, index) => <li key={index}>{item}</li>);
      return node.ordered ? (
        <ol className="list-decimal space-y-1 pl-5 text-content/85">{items}</ol>
      ) : (
        <ul className="list-disc space-y-1 pl-5 text-content/85">{items}</ul>
      );
    }
    case "flow": {
      const row = node.direction === "row";
      const Arrow = row ? ChevronRight : ChevronDown;
      return (
        <ol className={`flex gap-1.5 ${row ? "flex-wrap items-center" : "flex-col items-start"}`}>
          {node.steps.map((step, index) => (
            <li key={index} className={`flex gap-1.5 ${row ? "items-center" : "flex-col items-start"}`}>
              {/* Before the step, so a wrapped line never ends on a loose arrow. */}
              {index > 0 ? <Arrow size={14} className="text-content/40" aria-hidden="true" /> : null}
              <span className="rounded-lg border border-content/10 bg-content/5 px-2.5 py-1.5 text-content/85">
                {step}
              </span>
            </li>
          ))}
        </ol>
      );
    }
    case "table":
      return (
        <div className="overflow-x-auto rounded-xl border border-content/10">
          <table className="w-full border-collapse text-left text-[0.9em]">
            <thead className="bg-content/5 text-content/60">
              <tr>
                {node.columns.map((column, index) => (
                  <th key={index} scope="col" className="px-3 py-2 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-content/85">
              {node.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-content/10">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="px-3 py-2 tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "bars": {
      const top = Math.max(...node.bars.map((bar) => bar.value), 0);
      return (
        <ul className="flex flex-col gap-1.5">
          {node.bars.map((bar, index) => (
            <li key={index} className="grid grid-cols-[minmax(5rem,30%)_1fr] items-center gap-2 text-[0.9em]">
              <span className="truncate text-content/70" title={bar.label}>
                {bar.label}
              </span>
              <span className="flex items-center gap-2">
                <span
                  className="h-2.5 rounded-full bg-accent/80"
                  style={{ width: `${top > 0 ? Math.max(0, (bar.value / top) * 85) : 0}%` }}
                />
                <span className="shrink-0 tabular-nums text-content/75">
                  {bar.value.toLocaleString()}
                  {node.unit ? ` ${node.unit}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      );
    }
    case "progress": {
      const share = Math.min(1, Math.max(0, node.value / node.max));
      return (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-[0.85em]">
            <span className="text-content/70">{node.label}</span>
            <span className="tabular-nums text-content/60">
              {node.value.toLocaleString()} / {node.max.toLocaleString()}
            </span>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-content/10"
            role="meter"
            aria-label={node.label}
            aria-valuemin={0}
            aria-valuemax={node.max}
            aria-valuenow={node.value}
          >
            <div
              className="h-full origin-left rounded-full bg-accent/80"
              style={{ transform: `scaleX(${share})` }}
            />
          </div>
        </div>
      );
    }
    case "checklist":
      return <ChecklistView items={node.items} title={node.title} />;
    case "tabs":
      return <TabsView tabs={node.tabs} />;
    case "collapsible":
      return (
        <details className={`group ${BOX}`}>
          <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-xl px-3 py-2 font-medium text-content transition-colors hover:bg-content/5 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              size={14}
              className="shrink-0 text-content/45 transition-transform group-open:rotate-90 motion-reduce:transition-none"
              aria-hidden="true"
            />
            {node.title}
          </summary>
          <div className="flex flex-col gap-2 px-3 pb-3">
            {node.children.map((child, index) => (
              <Visual key={index} node={child} />
            ))}
          </div>
        </details>
      );
    case "endpoint":
      return (
        <div className={`flex flex-col gap-1 px-3 py-2 ${BOX}`}>
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[0.75em] font-semibold ${
                TONE_CLASSES[METHOD_TONES[node.method] ?? "neutral"]
              }`}
            >
              {node.method}
            </span>
            <code className="min-w-0 flex-1 truncate font-mono text-[0.9em] text-content" title={node.path}>
              {node.path}
            </code>
            {node.auth ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-[0.8em] text-content/55">
                <Lock size={12} aria-hidden="true" />
                {node.auth}
              </span>
            ) : null}
            <CopyButton text={node.path} label="Copy path" />
          </div>
          {node.summary ? <p className="text-[0.9em] text-content/65">{node.summary}</p> : null}
        </div>
      );
    case "fields":
      return <FieldsView rows={node.rows} />;
    case "code":
      return (
        <div className={`flex flex-col ${BOX}`}>
          <div className="flex items-center justify-between border-b border-content/10 py-1 pl-3 pr-1 text-[0.8em] text-content/50">
            <span>{node.language ?? "code"}</span>
            <CopyButton text={node.code} label="Copy code" />
          </div>
          <pre className="max-h-80 overflow-auto px-3 py-2 font-mono text-[0.85em] leading-relaxed text-content/85">
            <code>{node.code}</code>
          </pre>
        </div>
      );
    case "keyValue":
      return (
        <dl className={`grid grid-cols-[minmax(6rem,max-content)_1fr] gap-x-4 gap-y-1.5 px-3 py-2.5 text-[0.9em] ${BOX}`}>
          {node.pairs.map((pair, index) => (
            <div key={index} className="contents">
              <dt className="text-content/55">{pair.key}</dt>
              <dd className="min-w-0 break-words text-content/90">{pair.value}</dd>
            </div>
          ))}
        </dl>
      );
    case "tree":
      return (
        <div className={`px-3 py-2 font-mono text-[0.85em] ${BOX}`}>
          <TreeLevel entries={node.entries} />
        </div>
      );
    case "timeline":
      return (
        <ol className="flex flex-col">
          {node.items.map((item, index) => (
            <li key={index} className="grid grid-cols-[auto_1fr] gap-x-3">
              <span className="flex flex-col items-center">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent/80" aria-hidden="true" />
                {index < node.items.length - 1 ? (
                  <span className="w-px flex-1 bg-content/15" aria-hidden="true" />
                ) : null}
              </span>
              <span className="flex flex-col pb-3">
                <span className="text-[0.8em] tabular-nums text-content/50">{item.when}</span>
                <span className="text-content/85">{item.what}</span>
              </span>
            </li>
          ))}
        </ol>
      );
  }
}

/**
 * The visual, or `codeView` when the block has nothing drawable (yet). A small
 * button switches to the source so it can still be read and copied.
 */
export default function VisualAnswer({
  code,
  codeView,
}: {
  code: string;
  codeView: ReactNode;
}): ReactElement {
  const tree = useMemo(() => parseVisual(code), [code]);
  const [showCode, setShowCode] = useState(false);
  if (!tree) return <>{codeView}</>;
  return (
    <div className="my-3 flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[0.8em] text-content/45">
        <span className="inline-flex items-center gap-1.5">
          <DashboardSquare size={14} aria-hidden="true" />
          Visual
        </span>
        <button
          type="button"
          aria-pressed={showCode}
          onClick={() => setShowCode((shown) => !shown)}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-content/10 hover:text-content/75"
        >
          <Code size={14} aria-hidden="true" />
          {showCode ? "Show visual" : "Show code"}
        </button>
      </div>
      {showCode ? codeView : <Visual node={tree} />}
    </div>
  );
}
