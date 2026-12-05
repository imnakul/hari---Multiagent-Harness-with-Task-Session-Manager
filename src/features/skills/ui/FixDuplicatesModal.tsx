import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal } from "../../../shared/ui/Modal";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { readTextFile } from "../../../platform/tauri/fs";
import { SkillDocumentPreview } from "./SkillDocumentPreview";
import {
  keepSkill,
  setSkillEnabled,
  type DuplicateGroup,
  type DuplicateReport,
} from "../model/skills";
import { similarGroupKey } from "../model/skillSteps";

export type SimilarEntry = { name: string; path: string };

type Pending =
  | { kind: "copy"; group: string; keep: string; drops: string[] }
  | { kind: "similar"; group: string; keep: SimilarEntry; drops: SimilarEntry[] };

/** The app's primary button look (see `.primary-action` in index.css). */
const primaryButton =
  "primary-action flex shrink-0 items-center rounded-md border border-transparent px-2.5 py-1 text-[12px] focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default";

/**
 * Turns the dropped skills off one after another. Each move rewrites the
 * shared off-list, so they must not run at the same time.
 */
export async function turnOffInOrder(
  paths: readonly string[],
  turnOff: (path: string) => Promise<unknown> = (path) => setSkillEnabled(path, false),
): Promise<void> {
  for (const path of paths) await turnOff(path);
}

function CopyLine({ copy }: { copy: DuplicateGroup["copies"][number] }): ReactNode {
  return (
    <span className="min-w-0 flex-1 break-all text-[11px] text-content/55">
      <span className="font-medium text-content/75">{copy.source}</span>
      {" · "}
      {copy.scope === "user" ? "Personal" : "Project"}
      {" · "}
      {copy.path}
    </span>
  );
}

/** Three groups: same name with different text, same job, and identical copies. */
export function FixDuplicatesModal({
  report,
  similar,
  onClose,
  onChanged,
  onDismiss,
  onError,
}: {
  report: DuplicateReport;
  similar: SimilarEntry[][];
  onClose: () => void;
  /** Called after any change on disk, so the page rescans. */
  onChanged: (message: string) => void;
  onDismiss: (key: string) => void;
  onError: (message: string) => void;
}): ReactNode {
  const [pending, setPending] = useState<Pending | null>(null);
  const [working, setWorking] = useState(false);
  const confirmButton = useRef<HTMLButtonElement>(null);
  // Move focus into the question when it opens, so keyboard users land on it.
  useEffect(() => {
    if (pending) confirmButton.current?.focus();
  }, [pending]);
  const [compare, setCompare] = useState<{
    group: string;
    texts: Array<{ path: string; text: string }>;
  } | null>(null);

  const openCompare = (group: DuplicateGroup, other: string): void => {
    const first = group.copies[0].path;
    void Promise.all([readTextFile(first), readTextFile(other)])
      .then(([a, b]) =>
        setCompare({
          group: group.name,
          texts: [
            { path: first, text: a },
            { path: other, text: b },
          ],
        }),
      )
      .catch((err: unknown) =>
        onError(
          `Could not read the copies. ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
  };

  const confirm = (): void => {
    if (!pending) return;
    setWorking(true);
    const run =
      pending.kind === "copy"
        ? keepSkill(pending.keep, pending.drops).then(
            () => `Kept one copy of ${pending.group}. The others are in backups.`,
          )
        : turnOffInOrder(pending.drops.map((entry) => entry.path)).then(
            () => `Kept ${pending.keep.name} and turned the rest off.`,
          );
    void run
      .then((message) => {
        setPending(null);
        onChanged(message);
      })
      .catch((err: unknown) =>
        onError(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setWorking(false));
  };

  const confirmBar =
    pending === null ? null : (
      <div
        role="alertdialog"
        aria-label="Confirm keep one"
        className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-content/15 px-3 py-2 text-[12px] text-content/80"
      >
        <span className="min-w-0 flex-1">
          {pending.kind === "copy"
            ? `Keep this copy of ${pending.group}? ${pending.drops.length} other ${pending.drops.length === 1 ? "copy moves" : "copies move"} to ~/.monocode/skill-backups. Nothing is deleted.`
            : `Keep ${pending.keep.name}? ${pending.drops.map((entry) => entry.name).join(", ")} will be turned off, not deleted.`}
        </span>
        <SecondaryButton disabled={working} onClick={() => setPending(null)}>
          Cancel
        </SecondaryButton>
        <button
          type="button"
          ref={confirmButton}
          className={primaryButton}
          disabled={working}
          onClick={confirm}
        >
          {working ? "Working…" : "Confirm"}
        </button>
      </div>
    );

  return (
    <Modal title="Fix duplicates" size="lg" fitViewport onClose={onClose}>
      <div className="space-y-6 px-5 pb-5 pt-1">
        <section aria-label="Same name, different text" className="space-y-2">
          <h3 className="text-[13px] font-semibold text-content">
            Same name, different text
          </h3>
          {report.different.length === 0 ? (
            <p className="text-[12px] text-content/45">None.</p>
          ) : (
            report.different.map((group) => (
              <div
                key={group.name}
                className="rounded-lg border border-content/10 p-3"
              >
                <p className="pb-1 text-[12px] font-medium text-content">
                  {group.name}
                </p>
                <ul className="space-y-1">
                  {group.copies.map((copy, index) => (
                    <li key={copy.path} className="flex items-center gap-2">
                      <CopyLine copy={copy} />
                      {index > 0 ? (
                        <SecondaryButton
                          disabled={working}
                          aria-label={`Compare ${group.name} ${copy.source}`}
                          onClick={() => openCompare(group, copy.path)}
                        >
                          Compare
                        </SecondaryButton>
                      ) : null}
                      <SecondaryButton
                        disabled={working}
                        aria-label={`Keep ${group.name} from ${copy.source} ${copy.scope}`}
                        onClick={() =>
                          setPending({
                            kind: "copy",
                            group: group.name,
                            keep: copy.path,
                            drops: group.copies
                              .filter((item) => item.path !== copy.path)
                              .map((item) => item.path),
                          })
                        }
                      >
                        Keep this one
                      </SecondaryButton>
                    </li>
                  ))}
                </ul>
                {compare?.group === group.name ? (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {compare.texts.map((side) => (
                      <div
                        key={side.path}
                        className="min-w-0 overflow-auto rounded-md border border-content/10"
                      >
                        <p className="break-all border-b border-content/10 px-2 py-1 text-[11px] text-content/50">
                          {side.path}
                        </p>
                        <SkillDocumentPreview text={side.text} />
                      </div>
                    ))}
                  </div>
                ) : null}
                {pending?.kind === "copy" && pending.group === group.name
                  ? confirmBar
                  : null}
              </div>
            ))
          )}
        </section>

        <section aria-label="Same job, different names" className="space-y-2">
          <h3 className="text-[13px] font-semibold text-content">
            Same job, different names
          </h3>
          {similar.length === 0 ? (
            <p className="text-[12px] text-content/45">None.</p>
          ) : (
            similar.map((entries) => {
              const key = similarGroupKey(entries.map((entry) => entry.name));
              return (
                <div
                  key={key}
                  className="rounded-lg border border-content/10 p-3"
                >
                  <p className="pb-1 text-[12px] font-medium text-content">
                    {entries.map((entry) => entry.name).join(" · ")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {entries.map((entry) => (
                      <SecondaryButton
                        key={entry.path}
                        disabled={working}
                        onClick={() =>
                          setPending({
                            kind: "similar",
                            group: key,
                            keep: entry,
                            drops: entries.filter((item) => item.path !== entry.path),
                          })
                        }
                      >
                        Keep {entry.name}, turn the rest off
                      </SecondaryButton>
                    ))}
                    <SecondaryButton
                      disabled={working}
                      onClick={() => onDismiss(key)}
                    >
                      Keep all
                    </SecondaryButton>
                  </div>
                  {pending?.kind === "similar" && pending.group === key
                    ? confirmBar
                    : null}
                </div>
              );
            })
          )}
        </section>

        <section aria-label="Identical copies" className="space-y-2">
          <h3 className="text-[13px] font-semibold text-content">
            Identical copies
          </h3>
          {report.identical.length === 0 ? (
            <p className="text-[12px] text-content/45">None.</p>
          ) : (
            <>
              <p className="text-[12px] text-content/45">
                These copies match word for word. Nothing to fix.
              </p>
              {report.identical.map((group) => (
                <p key={group.name} className="text-[12px] text-content/65">
                  <span className="font-medium text-content">{group.name}</span>
                  {" in "}
                  {group.copies.map((copy) => copy.source).join(", ")}
                </p>
              ))}
            </>
          )}
        </section>
      </div>
    </Modal>
  );
}
