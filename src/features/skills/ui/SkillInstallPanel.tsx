import { useEffect, useRef, useState, type ReactNode } from "react";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import {
  cancelSkillInstall,
  installSkill,
  onSkillInstallExit,
  onSkillInstallLog,
  previewSkillInstall,
  type SkillInstallLine,
} from "../model/skills";

/** Enough to read what happened without holding a whole npm log in memory. */
const MAX_LINES = 500;

const errorText = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

/**
 * Fork (L-522): install a skill from inside MonoCode. Runs the Skills CLI
 * (`npx skills add`) with its audit on, shows the exact command first, and
 * streams its output here instead of sending the user to a terminal.
 */
export function SkillInstallPanel({
  busy,
  onDone,
  onClose,
}: {
  busy: boolean;
  /** A run that ended well: the page rescans. */
  onDone: (message: string) => void;
  onClose: () => void;
}): ReactNode {
  const [source, setSource] = useState("");
  const [command, setCommand] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [lines, setLines] = useState<SkillInstallLine[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
  }, []);

  // Listeners are set up once, so output from a run started here always lands.
  useEffect(() => {
    let stop: Array<() => void> = [];
    let gone = false;
    void (async () => {
      const unlisten = await Promise.all([
        onSkillInstallLog((line) =>
          setLines((current) =>
            [...current, line].slice(-MAX_LINES),
          ),
        ),
        onSkillInstallExit((code) => {
          setRunning(false);
          if (code === 0) onDone("Skills CLI finished. Rescanned your skills.");
          else if (code === -2) setError("Stopped.");
          else setError(`The Skills CLI stopped with code ${code}.`);
        }),
      ]);
      if (gone) unlisten.forEach((off) => off());
      else stop = unlisten;
    })();
    return () => {
      gone = true;
      stop.forEach((off) => off());
    };
  }, [onDone]);

  useEffect(() => {
    const box = log.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [lines]);

  // The command line is built in Rust, so what is shown is what will run.
  useEffect(() => {
    const trimmed = source.trim();
    if (!trimmed) {
      setCommand("");
      setPreview(null);
      return;
    }
    let cancelled = false;
    void previewSkillInstall(trimmed, false)
      .then((line) => {
        if (cancelled) return;
        setCommand(line);
        setPreview(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCommand("");
        setPreview(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [source]);

  const start = (update: boolean): void => {
    setError(null);
    setLines([]);
    setRunning(true);
    void installSkill(update ? "" : source.trim(), update).catch(
      (err: unknown) => {
        setRunning(false);
        setError(errorText(err));
      },
    );
  };

  return (
    <section
      aria-label="Install a skill"
      className="mb-4 space-y-3 rounded-lg border border-content/10 bg-content/[0.03] p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-content/10 px-2 py-1 focus-within:border-content/20">
          <span className="shrink-0 text-[12px] text-content/45">Source</span>
          <input
            ref={field}
            value={source}
            onChange={(event) => setSource(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && source.trim() && !running) {
                event.preventDefault();
                start(false);
              }
            }}
            placeholder="owner/repo, a git URL, or a folder"
            aria-label="Skill source"
            spellCheck={false}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/35"
          />
        </label>
        {running ? (
          <SecondaryButton danger onClick={() => void cancelSkillInstall()}>
            Stop
          </SecondaryButton>
        ) : (
          <button
            type="button"
            disabled={busy || !source.trim() || !command}
            onClick={() => start(false)}
            className="primary-action flex shrink-0 items-center rounded-md border border-transparent px-2.5 py-1 text-[12px] focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-40"
          >
            Install
          </button>
        )}
        <SecondaryButton
          disabled={busy || running}
          title="Update every skill the Skills CLI installed"
          onClick={() => start(true)}
        >
          Update all
        </SecondaryButton>
        <SecondaryButton onClick={onClose}>Close</SecondaryButton>
      </div>

      <p className="text-[12px] leading-relaxed text-content/45">
        MonoCode runs the Skills CLI for you, with its own safety check on, and
        installs into <span className="font-mono">~/.agents/skills</span> so
        every provider sees the skill. It needs Node and network access.
      </p>

      {command ? (
        <p className="truncate font-mono text-[11px] text-content/55" title={command}>
          {command}
        </p>
      ) : null}
      {preview ? (
        <p role="alert" className="text-[12px] text-red-400">
          {preview}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-[12px] text-red-400">
          {error}
        </p>
      ) : null}

      {lines.length > 0 ? (
        <div
          ref={log}
          role="log"
          aria-label="Skills CLI output"
          className="max-h-60 overflow-y-auto overscroll-none rounded-md bg-content/[0.04] p-2 font-mono text-[11px] leading-relaxed"
        >
          {lines.map((line, index) => (
            <div
              key={index}
              className={line.stream === "err" ? "text-red-300/80" : "text-content/60"}
            >
              {line.line}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
