import { type ReactElement } from "react";
import { ProviderIcon } from "../../src/features/settings/ui/McpAddServerModal";
import { MCP_PROVIDER_LABELS } from "../../src/features/settings/model/mcp";
import { Toggle } from "../../src/shared/ui/Toggle";
import {
  Pencil,
  Trash2,
  Plus,
  MoreHorizontal,
} from "../../src/shared/ui/icons";

export const providers = [
  "claude",
  "codex",
  "opencode",
  "antigravity-cli",
] as const;
export const projects = ["mono-clone-personal", "hari-mobile", "hari-landing"];
export const label = (p: number): string => MCP_PROVIDER_LABELS[providers[p]];
export const scope = (p: number): string =>
  p < 2 ? "This project" : "All projects";
export type Entry = {
  name: string;
  p: number;
  command: string;
  enabled: boolean[];
};
export type Action = {
  name: string;
  p: number;
  kind: "Add" | "Edit" | "Delete" | "Connect";
};
export type View = {
  rows: string[];
  entries: Entry[];
  project: number;
  open: (a: Action) => void;
  toggle: (e: Entry) => void;
  p: number;
  setP: (p: number) => void;
};
export const glass =
  "overflow-auto rounded-xl border border-content/10 bg-content/[.035] backdrop-blur-md";
export const field =
  "rounded-md border border-content/10 bg-content/5 px-3 py-1.5 text-[13px] outline-accent";
export const find = (v: View, name: string, p: number): Entry | undefined =>
  v.entries.find((e) => e.name === name && e.p === p);
export const on = (e: Entry, j: number): boolean => e.enabled[e.p < 2 ? j : 0];
export const transport = (e: Entry): string =>
  /^https?:/.test(e.command) ? "http" : "stdio";
export function seed(): Entry[] {
  return [
    "aside 2112",
    "browsentic 0011",
    "chrome-devtools-mcp 0001",
    "clickup 0221",
    "figma-console 1211",
    "notion 0112",
    "sequential-thinking 0002",
    "aside-cu 2000",
    "gitnexus 2210",
    "mobile-mcp 1000",
    "playwright 1100",
    "posthog 1200",
    "tabularis 1000",
    "node_repl 0200",
    "second-brain 0100",
    "tabularis-monocode 0100",
    "context7 2200",
    "linear 1010",
  ].flatMap((s, i) => {
    const [name, mask] = s.split(" ");
    return [...mask].flatMap((bit, p) =>
      bit === "0"
        ? []
        : [
            {
              name,
              p,
              command: ["posthog", "notion", "linear", "second-brain"].includes(
                name,
              )
                ? "https://mcp." + name + ".com/mcp"
                : "npx -y " + name + " mcp",
              enabled: [bit === "2", i % 3 === p, i % 4 === 1],
            },
          ],
    );
  });
}
export function ProviderName({ p }: { p: number }): ReactElement {
  return (
    <span className="inline-flex items-center gap-2 font-medium">
      <ProviderIcon provider={providers[p]} />
      {label(p)}
    </span>
  );
}
export function Cell({
  v,
  name,
  p,
  compact = false,
}: {
  v: View;
  name: string;
  p: number;
  compact?: boolean;
}): ReactElement {
  const e = find(v, name, p),
    title = name + " · " + label(p),
    btn =
      "rounded-md p-1.5 text-content/55 hover:bg-content/10 hover:text-content";
  return (
    <div className="flex shrink-0 items-center justify-center gap-1">
      {e ? (
        <>
          <Toggle
            label={title + " · " + scope(p)}
            on={on(e, v.project)}
            onChange={() => v.toggle(e)}
          />
          <button
            className={btn}
            title={"Edit " + title}
            onClick={() => v.open({ name, p, kind: "Edit" })}
          >
            {compact ? (
              <MoreHorizontal className="size-4" />
            ) : (
              <Pencil className="size-4" />
            )}
          </button>
          {!compact && (
            <button
              className={btn + " hover:text-red-400!"}
              title={"Delete " + title}
              onClick={() => v.open({ name, p, kind: "Delete" })}
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </>
      ) : (
        <button
          aria-label={"Connect " + title}
          title={"Connect " + title}
          className={btn + " flex items-center gap-1 text-xs"}
          onClick={() => v.open({ name, p, kind: "Connect" })}
        >
          <Plus className="size-3.5" />
          Connect
        </button>
      )}
    </div>
  );
}
