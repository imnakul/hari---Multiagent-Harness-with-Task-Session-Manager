import QRCode from "qrcode";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { copyText } from "../../../platform/tauri/clipboard";
import { Cloud, RefreshCw } from "../../../shared/ui/icons";
import { Modal } from "../../../shared/ui/Modal";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import {
  connectLearnCloud,
  disconnectLearnCloud,
  readLearnCloudCode,
  refreshLearnCloud,
  syncLearnCloud,
  useCloudLabel,
  useLearnCloud,
  type LearnCloudCode,
  type LearnCloudStatus,
} from "../model/learnCloud";
import { FIELD, FilterChips, FOCUS_RING, IconAction, PrimaryButton } from "./parts";

const TITLE = "Learn sync";
const NOTE = "text-[12px] leading-relaxed text-content/55";
const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

type Start = "new" | "code";
const STARTS = [
  { id: "new", label: "Start a new online copy" },
  { id: "code", label: "I have a recovery code" },
] as const;

function Problem({ children }: { children: string }): ReactNode {
  return children ? (
    <p role="alert" className="text-[12px] leading-relaxed text-red-400">
      {children}
    </p>
  ) : null;
}

function SetUp({ onDone }: { onDone: () => void }): ReactNode {
  const [url, setUrl] = useState("");
  const [start, setStart] = useState<Start>("new");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      await connectLearnCloud(url, start === "code" ? code : null);
      onDone();
    } catch (reason) {
      setProblem(why(reason));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4 px-4 pb-4 pt-3">
      <p className={NOTE}>
        Keeps Learn the same on your computer and phone through your own Convex project, even when the
        other one is off. Everything is encrypted here first, so Convex can’t read it.
      </p>
      <label className="flex flex-col gap-1.5 text-[12px] text-content/70">
        Convex project address
        <input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://happy-otter-123.convex.site"
          autoComplete="off"
          spellCheck={false}
          className={FIELD}
        />
      </label>
      <FilterChips<Start> ariaLabel="Online copy" options={STARTS} value={start} onChange={setStart} />
      {start === "code" ? (
        <label className="flex flex-col gap-1.5 text-[12px] text-content/70">
          Recovery code
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            autoComplete="off"
            spellCheck={false}
            className={`${FIELD} font-mono`}
          />
        </label>
      ) : null}
      <Problem>{problem}</Problem>
      <div className="flex justify-end">
        <PrimaryButton type="submit" disabled={busy || !url.trim() || (start === "code" && !code.trim())}>
          {busy ? "Turning on…" : "Turn on sync"}
        </PrimaryButton>
      </div>
    </form>
  );
}

/** The recovery code and the code a phone scans. Both open the online copy. */
function Secrets(): ReactNode {
  const [secrets, setSecrets] = useState<LearnCloudCode | null>(null);
  const [image, setImage] = useState("");
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const next = await readLearnCloudCode();
        const picture = await QRCode.toDataURL(next.link, { width: 480, margin: 2, errorCorrectionLevel: "M" });
        if (gone) return;
        setSecrets(next);
        setImage(picture);
      } catch (reason) {
        if (!gone) setProblem(why(reason));
      }
    })();
    return () => {
      gone = true;
    };
  }, []);

  const copy = async (): Promise<void> => {
    if (!secrets) return;
    try {
      await copyText(secrets.code);
      setCopied(true);
    } catch (reason) {
      setProblem(why(reason));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <h3 className="text-[13px] font-medium text-content">Recovery code</h3>
        <p className={NOTE}>
          Save it in your password manager. It’s the only way to open your online copy if you lose both
          devices, and nobody can reset it.
        </p>
        <div className="flex items-start gap-2">
          <code className="min-h-[52px] min-w-0 flex-1 select-text break-words rounded-md bg-content/[0.05] px-3 py-2 text-[12px] leading-relaxed text-content">
            {secrets?.code}
          </code>
          <SecondaryButton disabled={!secrets} onClick={() => void copy()}>
            {copied ? "Copied" : "Copy"}
          </SecondaryButton>
        </div>
      </section>
      <section className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-medium text-content">Link your phone</h3>
          <p className={`mt-2 ${NOTE}`}>
            In Hari on your phone, open Learn, then the menu at the top → Sync, and scan this code. Once is
            enough.
          </p>
        </div>
        {/* Its size is kept while it loads, so nothing jumps. White, as cameras read it best. */}
        <div className="size-40 shrink-0 overflow-hidden rounded-lg bg-white">
          {image ? <img src={image} alt="Code that links your phone" className="size-full" /> : null}
        </div>
      </section>
      <Problem>{problem}</Problem>
    </div>
  );
}

function Manage({ cloud, fresh, onClose }: { cloud: LearnCloudStatus; fresh: boolean; onClose: () => void }): ReactNode {
  const label = useCloudLabel(cloud);
  const [shown, setShown] = useState(fresh);
  const [erasing, setErasing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const act = async (work: () => Promise<void>, done?: () => void): Promise<void> => {
    setBusy(true);
    setProblem("");
    try {
      await work();
      done?.();
    } catch (reason) {
      setProblem(why(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 px-4 pb-4 pt-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p role="status" className="text-[13px] text-content">
            {label}
          </p>
          <p className="truncate text-[12px] text-content/50">{cloud.url}</p>
        </div>
        <SecondaryButton disabled={cloud.syncing || busy} onClick={() => void act(syncLearnCloud)}>
          Sync now
        </SecondaryButton>
      </div>
      <Problem>{problem || cloud.error}</Problem>
      {shown ? (
        <Secrets />
      ) : (
        <SecondaryButton onClick={() => setShown(true)}>Show recovery code and phone link</SecondaryButton>
      )}
      {erasing ? (
        <div role="group" aria-label="Confirm deleting the online copy" className="flex flex-col gap-3 border-t border-content/10 pt-4">
          <p className={NOTE}>
            Delete the online copy? Sync stops on every device. What’s already on your computer and phone
            stays there.
          </p>
          <div className="flex justify-end gap-2">
            <SecondaryButton disabled={busy} onClick={() => setErasing(false)}>
              Keep it
            </SecondaryButton>
            <SecondaryButton danger disabled={busy} onClick={() => void act(() => disconnectLearnCloud(true), onClose)}>
              {busy ? "Deleting…" : "Delete online copy"}
            </SecondaryButton>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2 border-t border-content/10 pt-4">
          <SecondaryButton danger disabled={busy} onClick={() => setErasing(true)}>
            Delete online copy…
          </SecondaryButton>
          <SecondaryButton disabled={busy} onClick={() => void act(() => disconnectLearnCloud(false), onClose)}>
            Turn off on this computer
          </SecondaryButton>
        </div>
      )}
    </div>
  );
}

export function LearnCloudDialog({ onClose }: { onClose: () => void }): ReactNode {
  const cloud = useLearnCloud();
  const [fresh, setFresh] = useState(false);
  return (
    <Modal title={TITLE} onClose={onClose} fitViewport>
      {cloud.on ? (
        <Manage cloud={cloud} fresh={fresh} onClose={onClose} />
      ) : (
        <>
          {cloud.error ? <p className={`px-4 pt-3 ${NOTE}`}>{cloud.error}</p> : null}
          <SetUp onDone={() => setFresh(true)} />
        </>
      )}
    </Modal>
  );
}

/** The control on Settings' Learn sync row. */
export function LearnCloudSetting(): ReactNode {
  const cloud = useLearnCloud();
  const label = useCloudLabel(cloud);
  const [open, setOpen] = useState(false);
  return (
    <>
      {cloud.on ? <span className="text-[12px] text-content/50">{label}</span> : null}
      <SecondaryButton onClick={() => setOpen(true)}>{cloud.on ? "Manage" : "Set up"}</SecondaryButton>
      {open ? <LearnCloudDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** In Learn's own bar: how fresh it is, and a sync on click; set up while it is off. */
export function LearnCloudButton({ active }: { active: boolean }): ReactNode {
  const cloud = useLearnCloud();
  const label = useCloudLabel(cloud);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!active || !cloud.on) return;
    const refresh = (): void => refreshLearnCloud();
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [active, cloud.on]);

  return (
    <>
      {cloud.on ? (
        <button
          type="button"
          title={cloud.error || "Sync now"}
          disabled={cloud.syncing}
          onClick={() => void syncLearnCloud().catch(() => undefined)}
          className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[11px] tabular-nums transition-[transform,color,background-color] duration-150 hover:bg-content/10 hover:text-content active:scale-[0.97] disabled:cursor-default ${
            cloud.error ? "text-amber-500" : "text-content/55"
          } ${FOCUS_RING}`}
        >
          <RefreshCw
            aria-hidden
            className={`size-3.5 ${cloud.syncing ? "motion-safe:animate-spin" : ""}`}
            strokeWidth={1.75}
          />
          {label}
        </button>
      ) : (
        <IconAction icon={Cloud} label="Set up sync with your phone" onClick={() => setOpen(true)} />
      )}
      {open ? <LearnCloudDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}
