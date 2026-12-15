import { useState, type ReactElement } from "react";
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
export function Inspector(v: View): ReactElement {
  const [choice, select] = useState("aside");
  const name = v.rows.includes(choice) ? choice : v.rows[0];
  return (
    <div className="grid min-h-0 gap-4 sm:grid-cols-[32%_1fr] max-sm:grid-rows-[25%_1fr]">
      <div className={glass}>
        {v.rows.map((n) => (
          <button
            key={n}
            aria-pressed={name === n}
            onClick={() => select(n)}
            className={
              "flex w-full items-center justify-between gap-2 border-b border-stroke px-4 py-3 text-left " +
              (n === name ? "bg-accent/20" : "hover:bg-content/5")
            }
          >
            <span className="truncate">{n}</span>
            <span className="shrink-0 text-xs text-content/60">
              {v.entries.filter((e) => e.name === n && on(e, v.project)).length}{" "}
              on
            </span>
          </button>
        ))}
      </div>
      {name && (
        <div key={name} className={glass + " detail self-start max-h-full"}>
          <h2 className="break-all px-5 py-4 text-base font-semibold">
            {name}
          </h2>
          {providers.map((id, p) => {
            const e = find(v, name, p);
            return (
              <div key={id} className="border-t border-stroke p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ProviderName p={p} />
                  <Cell v={v} name={name} p={p} />
                </div>
                <div className="mt-1 text-xs text-content/60">{scope(p)}</div>
                {e && (
                  <code className="mt-3 block select-text break-all rounded-md bg-black/15 px-3 py-2 text-xs text-content/75">
                    {e.command}
                  </code>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
