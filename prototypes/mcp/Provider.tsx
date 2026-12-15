import type { ReactElement } from "react";
import {
  Cell,
  find,
  glass,
  providers,
  ProviderName,
  scope,
  on,
  type View,
} from "./shared";
export function Provider(v: View): ReactElement {
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {providers.map((id, p) => {
          const entries = v.entries.filter((e) => e.p === p);
          return (
            <button
              key={id}
              aria-pressed={v.p === p}
              onClick={() => v.setP(p)}
              className={
                "rounded-xl border px-4 py-3 text-left " +
                (v.p === p
                  ? "border-accent/50 bg-accent/15"
                  : "border-content/10 bg-content/5 hover:bg-content/10")
              }
            >
              <ProviderName p={p} />
              <div className="mt-1 text-xs text-content/60">
                {entries.filter((e) => on(e, v.project)).length} of{" "}
                {entries.length} on
              </div>
            </button>
          );
        })}
      </div>
      <div className={glass}>
        <div className="sticky top-0 z-10 flex justify-between bg-background-base/75 px-4 py-3 text-xs text-content/70 backdrop-blur-xl">
          <span>Server & command</span>
          <span>{scope(v.p)}</span>
        </div>
        {v.rows.map((name) => {
          const e = find(v, name, v.p);
          return (
            <div
              key={name}
              className="flex items-center justify-between gap-4 border-t border-stroke px-4 py-2.5 hover:bg-content/5"
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{name}</div>
                <div className="truncate text-xs text-content/55">
                  {e?.command ?? "Available from another provider"}
                </div>
              </div>
              <Cell v={v} name={name} p={v.p} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
