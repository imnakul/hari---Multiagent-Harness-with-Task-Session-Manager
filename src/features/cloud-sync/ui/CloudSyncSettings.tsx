import QRCode from "qrcode";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { copyText } from "../../../platform/tauri/clipboard";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { SegmentedSwitch, type SegmentedOption } from "../../../shared/ui/SegmentedSwitch";
import { Toggle } from "../../../shared/ui/Toggle";
import { Group, Row } from "../../settings/ui/SettingsView";
import { CLOUD_SPACES, type CloudSpace } from "../model/cloudSpaces";
import {
  connectCloudSync,
  disconnectCloudSync,
  readCloudCode,
  runCloudSync,
  setCloudSpace,
  spaceStatus,
  useCloudLabel,
  useCloudSync,
  type CloudSyncCode,
  type CloudSyncStatus,
} from "../model/cloudSync";

const PANEL = "flex flex-col gap-4 border-b border-content/5 px-4 py-4 last:border-b-0";
const NOTE = "text-[12px] leading-relaxed text-pretty text-content/55";
const LABEL = "flex flex-col gap-1.5 text-[12px] text-content/70";
const FIELD =
  "w-full rounded-md border border-content/10 bg-content/[0.03] px-3 py-2 text-[13px] text-content outline-none placeholder:text-content/35 focus:border-content/25";
const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

type Start = "new" | "code";
const STARTS: readonly SegmentedOption<Start>[] = [
  { id: "new", label: "Start a new online copy" },
  { id: "code", label: "I have a recovery code" },
];

function Problem({ children }: { children: string }): ReactNode {
  return children ? (
    <p role="alert" className="text-[12px] leading-relaxed text-red-400">
      {children}
    </p>
  ) : null;
}

/** Runs one action at a time and keeps what went wrong. */
function useAction(): { busy: boolean; problem: string; act: (work: () => Promise<void>) => Promise<void> } {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const act = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setProblem("");
    try {
      await work();
    } catch (reason) {
      setProblem(why(reason));
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, act };
}

function SetUp({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }): ReactNode {
  const [url, setUrl] = useState("");
  const [start, setStart] = useState<Start>("new");
  const [code, setCode] = useState("");
  const [off, setOff] = useState<readonly string[]>([]);
  const { busy, problem, act } = useAction();

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const spaces = CLOUD_SPACES.map(({ id }) => id).filter((id) => !off.includes(id));
    void act(async () => {
      await connectCloudSync(url, start === "code" ? code : null, spaces);
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className={PANEL}>
      <label className={LABEL}>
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
      <div className="flex">
        <SegmentedSwitch<Start> ariaLabel="Online copy" options={STARTS} value={start} onChange={setStart} />
      </div>
      {start === "code" ? (
        <label className={LABEL}>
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
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-[12px] text-content/70">What to sync</legend>
        {CLOUD_SPACES.map(({ id, label }) => (
          <div key={id} className="flex items-center justify-between gap-4 text-[13px] text-content">
            {label}
            <Toggle
              label={`Sync ${label}`}
              on={!off.includes(id)}
              onChange={(on) => setOff(on ? off.filter((entry) => entry !== id) : [...off, id])}
            />
          </div>
        ))}
      </fieldset>
      <Problem>{problem}</Problem>
      <div className="flex justify-end gap-2">
        <SecondaryButton disabled={busy} onClick={onCancel}>
          Cancel
        </SecondaryButton>
        <SecondaryButton type="submit" disabled={busy || !url.trim() || (start === "code" && !code.trim())}>
          {busy ? "Turning on…" : "Turn on sync"}
        </SecondaryButton>
      </div>
    </form>
  );
}

/** The recovery code and the code a phone scans. Both open the online copy. */
function Secrets(): ReactNode {
  const [secrets, setSecrets] = useState<CloudSyncCode | null>(null);
  const [image, setImage] = useState("");
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const next = await readCloudCode();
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
    <div className={PANEL}>
      <section className="flex flex-col gap-2">
        <h3 className="text-[13px] font-medium text-content">Recovery code</h3>
        <p className={NOTE}>
          Save it in your password manager. It’s the only way to open your online copy if you lose your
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
            In Hari on your phone, open Settings → Online sync and scan this code. Once is enough, for every
            feature. In an older Hari it’s in Learn, in the menu at the top → Sync.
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

/** One feature: what of it goes online, how fresh it is, and its switch. */
function SpaceRow({ space, cloud }: { space: CloudSpace; cloud: CloudSyncStatus }): ReactNode {
  const status = spaceStatus(cloud, space.id);
  const label = useCloudLabel(status);
  // The connection's own trouble is said once, above.
  const own = status.error === cloud.error ? "" : status.error;
  const { busy, problem, act } = useAction();
  return (
    <Row label={space.label} description={problem || own || space.description}>
      {status.on ? (
        <span role="status" className="text-[12px] tabular-nums text-content/50">
          {label}
        </span>
      ) : null}
      <Toggle
        label={`Sync ${space.label}`}
        on={status.on}
        disabled={busy}
        onChange={(on) => void act(() => setCloudSpace(space.id, on))}
      />
    </Row>
  );
}

function Manage({ cloud, fresh }: { cloud: CloudSyncStatus; fresh: boolean }): ReactNode {
  const [shown, setShown] = useState(fresh);
  const [erasing, setErasing] = useState(false);
  const { busy, problem, act } = useAction();
  const syncing = cloud.spaces.some((space) => space.syncing);

  return (
    <>
      <Row label="Your Convex project" description={cloud.url}>
        <SecondaryButton disabled={syncing || busy} onClick={() => void act(() => runCloudSync())}>
          {syncing ? "Syncing…" : "Sync now"}
        </SecondaryButton>
      </Row>
      {problem || cloud.error ? (
        <div className={PANEL}>
          <Problem>{problem || cloud.error}</Problem>
        </div>
      ) : null}
      {CLOUD_SPACES.map((space) => (
        <SpaceRow key={space.id} space={space} cloud={cloud} />
      ))}
      <Row
        label="Recovery code and phone link"
        description="Opens your online copy on a phone or another computer. Keep it to yourself."
      >
        <SecondaryButton aria-expanded={shown} onClick={() => setShown(!shown)}>
          {shown ? "Hide" : "Show"}
        </SecondaryButton>
      </Row>
      {shown ? <Secrets /> : null}
      <Row
        label="Turn off"
        description="Turning it off here keeps the online copy. Deleting the online copy stops sync on every device; what is on them stays."
      >
        <SecondaryButton disabled={busy} onClick={() => void act(() => disconnectCloudSync(false))}>
          Turn off on this computer
        </SecondaryButton>
        <SecondaryButton danger disabled={busy || erasing} onClick={() => setErasing(true)}>
          Delete online copy…
        </SecondaryButton>
      </Row>
      {erasing ? (
        <div role="group" aria-label="Confirm deleting the online copy" className={PANEL}>
          <p className={NOTE}>
            Delete the online copy of {CLOUD_SPACES.map(({ label }) => label).join(" and ")}? Sync stops on every
            device. What’s already on your computer and phone stays there.
          </p>
          <div className="flex justify-end gap-2">
            <SecondaryButton disabled={busy} onClick={() => setErasing(false)}>
              Keep it
            </SecondaryButton>
            <SecondaryButton danger disabled={busy} onClick={() => void act(() => disconnectCloudSync(true))}>
              {busy ? "Deleting…" : "Delete online copy"}
            </SecondaryButton>
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * Settings → Connections → Online sync (fork, L-578): set up the one
 * connection, choose which features use it, and link other devices.
 */
export function CloudSyncSettings(): ReactNode {
  const cloud = useCloudSync();
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState(false);
  return (
    <Group
      id="online-sync"
      title="Online sync"
      description="Keeps your computer and phone the same through your own Convex project, even when the other one is off. Everything is encrypted before it leaves this computer, so Convex can’t read it."
    >
      {cloud.on ? (
        <Manage cloud={cloud} fresh={fresh} />
      ) : open ? (
        <SetUp
          onCancel={() => setOpen(false)}
          onDone={() => {
            setFresh(true);
            setOpen(false);
          }}
        />
      ) : (
        <Row
          label="Not set up"
          description={cloud.error || "Needs a free Convex project. The steps are in cloud/sync/README.md."}
        >
          <SecondaryButton onClick={() => setOpen(true)}>Set up</SecondaryButton>
        </Row>
      )}
    </Group>
  );
}
