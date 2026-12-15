import { createRoot } from "react-dom/client";
import { useState, type ReactElement } from "react";
import { Matrix } from "./Matrix";
import { Provider } from "./Provider";
import { Inspector } from "./Inspector";
import {
  field,
  label,
  on,
  projects,
  providers,
  scope,
  seed,
  type Action,
  type Entry,
} from "./shared";
import { Modal } from "../../src/shared/ui/Modal";
import { SecondaryButton as Button } from "../../src/shared/ui/SecondaryButton";
import { SegmentedSwitch } from "../../src/shared/ui/SegmentedSwitch";
import { Folder, Plus, Search, RotateCcw } from "../../src/shared/ui/icons";
import "../../src/styles/index.css";
import "./preview.css";
import "./picker.css";

const variants = [Matrix, Provider, Inspector];
function App({ i, version }: { i: number; version: number }): ReactElement {
  const [entries, save] = useState(seed),
    [project, setProject] = useState(0),
    [p, setP] = useState(1);
  const [q, search] = useState(""),
    [selectedFilter, show] = useState("All"),
    [action, open] = useState<Action>();
  const Variant = variants[i];
  const filter =
    i !== 1 && selectedFilter === "Available" ? "All" : selectedFilter;
  const names = [...new Set(entries.map((e) => e.name))].filter((n) =>
    n.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const active = (n: string): boolean =>
    entries.some(
      (e) => e.name === n && (i !== 1 || e.p === p) && on(e, project),
    );
  const state = (n: string): string =>
    active(n)
      ? "On"
      : entries.some((e) => e.name === n && (i !== 1 || e.p === p))
        ? "Off"
        : "Available";
  const rows = names.filter((n) => filter === "All" || filter === state(n));
  if (i === 1)
    rows.sort(
      (a, b) =>
        Number(state(a) === "Available") - Number(state(b) === "Available"),
    );
  function toggle(e: Entry): void {
    save(
      entries.map((r) =>
        r !== e
          ? r
          : {
              ...r,
              enabled: r.enabled.map((b, j) =>
                j === (r.p < 2 ? project : 0) ? !b : b,
              ),
            },
      ),
    );
  }
  const current = entries.find(
    (e) => e.name === action?.name && e.p === action.p,
  );
  const close = (): void => open(undefined);
  return (
    <main className="mx-auto flex h-full max-w-[1024px] flex-col gap-4 px-4 pt-6 pb-20 text-[13px] sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-xl font-semibold">MCP servers</h1>
          <label className="flex items-center gap-2 rounded-md bg-content/5 px-2.5 py-1.5">
            <Folder className="size-4 text-accent" />
            <select
              aria-label="Project"
              value={project}
              onChange={(e) => setProject(+e.target.value)}
            >
              {projects.map((s, j) => (
                <option key={s} value={j}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              save(seed());
              search("");
              show("All");
              setProject(0);
              setP(1);
            }}
          >
            <RotateCcw className="size-3.5" />
            Reset demo
          </Button>
          <Button onClick={() => open({ kind: "Add", name: "", p })}>
            <Plus className="size-3.5" />
            Add server
          </Button>
        </div>
      </header>
      <p className="-mt-2 text-content/65">
        {
          [
            "Switch each connection independently. Use ••• to edit or delete a connection.",
            "Choose a provider to manage its connections. Available servers can be connected here.",
            "Select a server to manage its connections across providers.",
          ][i]
        }
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedSwitch
          ariaLabel="Server status"
          value={filter}
          onChange={show}
          options={["All", "On", "Off", ...(i === 1 ? ["Available"] : [])].map(
            (id) => ({
              id,
              label:
                i === 1
                  ? id
                  : id === "On"
                    ? "Any on"
                    : id === "Off"
                      ? "All off"
                      : id,
              count: names.filter((n) => id === "All" || state(n) === id)
                .length,
            }),
          )}
        />
        <label className={field + " flex items-center gap-2 max-sm:w-full"}>
          <Search className="size-4 text-content/50" />
          <input
            type="search"
            placeholder="Search servers"
            className="w-full outline-none sm:w-56"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      <Variant
        key={version}
        {...{ entries, project, p, setP, rows, open, toggle }}
      />
      {!rows.length && (
        <div className="flex flex-col items-center gap-3 py-6 text-content/65">
          No matching servers
          <Button
            onClick={() => {
              show("All");
              search("");
            }}
          >
            Clear filters
          </Button>
        </div>
      )}
      {action && (
        <Modal
          size="sm"
          title={action.kind + " " + (action.name || "server")}
          onClose={close}
          description={
            action.kind === "Add"
              ? "Choose where to add this server."
              : label(action.p) +
                " · " +
                (action.kind !== "Connect" ? "All projects" : scope(action.p))
          }
        >
          <form
            className="flex flex-col gap-4 p-5 text-[13px]"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const name = action.name || String(form.get("name")).trim(),
                command = String(form.get("command")).trim();
              if (action.kind === "Delete")
                save(entries.filter((e) => e !== current));
              else if (current)
                save(
                  entries.map((e) => (e === current ? { ...e, command } : e)),
                );
              else {
                save([
                  {
                    name,
                    p: action.p,
                    command,
                    enabled: projects.map(
                      (_, j) => j === (action.p < 2 ? project : 0),
                    ),
                  },
                  ...entries,
                ]);
                setP(action.p);
                show("All");
                search("");
              }
              close();
            }}
          >
            {action.kind === "Delete" ? (
              <p>
                Remove <b>{action.name}</b> from {label(action.p)} in every
                project? Other providers will keep their connections.
              </p>
            ) : (
              <>
                {action.kind === "Add" && (
                  <>
                    <label>
                      Provider
                      <select
                        className={field + " mt-1 block w-full"}
                        value={action.p}
                        onChange={(e) =>
                          open({ ...action, p: +e.target.value })
                        }
                      >
                        {providers.map((s, j) => (
                          <option key={s} value={j}>
                            {label(j)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Server name
                      <input
                        autoFocus
                        required
                        pattern="[A-Za-z0-9._\-]+"
                        className={field + " mt-1 w-full"}
                        name="name"
                        placeholder="sentry"
                        onInput={(e) =>
                          e.currentTarget.setCustomValidity(
                            entries.some(
                              (r) =>
                                r.p === action.p &&
                                r.name === e.currentTarget.value,
                            )
                              ? "Already connected to this provider"
                              : "",
                          )
                        }
                        key={action.p}
                      />
                    </label>
                  </>
                )}
                <label>
                  Command or URL
                  <input
                    name="command"
                    required
                    pattern=".*\S.*"
                    className={field + " mt-1 w-full"}
                    defaultValue={
                      current?.command ??
                      entries.find((e) => e.name === action.name)?.command
                    }
                    placeholder="https://mcp.sentry.dev/mcp"
                  />
                </label>
                <p className="text-content/65">
                  {action.kind === "Edit"
                    ? "Command changes apply to all projects for this provider."
                    : "Enabled for " +
                      (action.p < 2 ? projects[project] : "all projects") +
                      "."}
                </p>
              </>
            )}
            <div className="flex justify-end gap-2">
              {action.kind === "Edit" && (
                <div className="mr-auto">
                  <Button
                    danger
                    onClick={() => open({ ...action, kind: "Delete" })}
                  >
                    Delete
                  </Button>
                </div>
              )}
              <Button onClick={close}>Cancel</Button>
              <Button type="submit" danger={action.kind === "Delete"}>
                {action.kind === "Edit" ? "Save" : action.kind}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  );
}

const root = createRoot(document.getElementById("root")!);
const picker = document.querySelector<HTMLElement>(".proto-picker")!;
const highlight = picker.querySelector<HTMLElement>(".proto-picker-highlight")!;
const items = [
  ...picker.querySelectorAll<HTMLElement>(
    ".proto-picker-item:not(.proto-picker-replay)",
  ),
];
let current = 0,
  version = 0;
function moveHighlight(): void {
  const el = items[current];
  highlight.style.width = el.offsetWidth + "px";
  highlight.style.transform = "translateX(" + el.offsetLeft + "px)";
}
function mount(i: number): void {
  root.render(<App i={i} version={++version} />);
}
function setActive(i: number): void {
  current = i;
  items.forEach((el, j) => {
    el.toggleAttribute("data-active", i === j);
    if (i === j) el.setAttribute("aria-current", "true");
    else el.removeAttribute("aria-current");
  });
  moveHighlight();
  const url = new URL(location.href);
  url.searchParams.set("v", String(i + 1));
  history.replaceState(null, "", url);
  mount(i);
}
items.forEach((el, i) => (el.onclick = () => setActive(i)));
picker
  .querySelector(".proto-picker-replay")!
  .addEventListener("click", () => mount(current));
window.addEventListener("resize", moveHighlight);
document.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  if (
    /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) ||
    t.isContentEditable ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.shiftKey
  )
    return;
  if (/^[123]$/.test(e.key)) setActive(+e.key - 1);
  else if (e.key === "ArrowRight") setActive((current + 1) % 3);
  else if (e.key === "ArrowLeft") setActive((current + 2) % 3);
  else if (e.key.toLowerCase() === "r") mount(current);
});
const requested = Number(new URLSearchParams(location.search).get("v"));
setActive([1, 2, 3].includes(requested) ? requested - 1 : 0);
requestAnimationFrame(() =>
  requestAnimationFrame(() => picker.setAttribute("data-ready", "")),
);
