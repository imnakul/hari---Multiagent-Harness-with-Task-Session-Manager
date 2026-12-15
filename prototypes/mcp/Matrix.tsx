import type { ReactElement } from "react";
import {
  Cell,
  glass,
  providers,
  ProviderName,
  scope,
  transport,
  type View,
} from "./shared";
export function Matrix(v: View): ReactElement {
  return (
    <div className={glass}>
      <table className="w-full min-w-[680px] text-center text-[13px]">
        <thead className="sticky top-0 z-10 bg-background-base/75 backdrop-blur-xl">
          <tr>
            <th className="px-4 text-left font-medium">Server</th>
            {providers.map((id, p) => (
              <th key={id} className="w-[18%] py-3">
                <ProviderName p={p} />
                <div className="text-[11px] font-normal text-content/60">
                  {scope(p)}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {v.rows.map((name) => (
            <tr
              key={name}
              className="border-t border-stroke hover:bg-content/5"
            >
              <td className="px-4 py-2 text-left font-medium">
                {name}
                <div className="text-[11px] font-normal text-content/50">
                  {transport(v.entries.find((e) => e.name === name)!)}
                </div>
              </td>
              {providers.map((id, p) => (
                <td key={id}>
                  <Cell compact v={v} name={name} p={p} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
