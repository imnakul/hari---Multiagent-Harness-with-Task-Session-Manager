import { useRef, useState, type ReactNode } from "react";
import { FilePlus, Trash2 } from "../../../shared/ui/icons";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { parseLearnImport } from "../model/importFile";
import { getLearnState, useLearnState } from "../model/learnStore";
import { PROFILE_SETTING } from "../model/types";
import { useLearnPage } from "./learnPage";
import { ActionRow, FIELD, IconAction, PanelHeading, PrimaryButton } from "./parts";

function AboutYou(): ReactNode {
  const { save, notify } = useLearnPage();
  const stored = useLearnState().tables.setting.get(PROFILE_SETTING)?.text ?? "";
  /** Null while it matches what is saved, so an import shows up here. */
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? stored;
  const onSave = async (): Promise<void> => {
    if (await save({ kind: "setting", value: { id: PROFILE_SETTING, text: text.trim() } })) {
      setDraft(null);
      notify({ text: "Saved" });
    }
  };
  return (
    <section className="flex flex-col gap-3">
      <PanelHeading
        title="About you"
        note="The teacher reads this before every reply: who you are, what you're aiming for, how you like things explained."
      />
      <textarea
        value={text}
        rows={4}
        aria-label="About you"
        placeholder="I design and build product features. I know what feels right, but not always the term for it…"
        onChange={(event) => setDraft(event.target.value)}
        className={`${FIELD} field-sizing-content max-h-72 min-h-24 resize-none`}
      />
      {text !== stored ? (
        <ActionRow>
          <PrimaryButton onClick={() => void onSave()}>Save</PrimaryButton>
        </ActionRow>
      ) : null}
    </section>
  );
}

function AddExample(): ReactNode {
  const { save } = useLearnPage();
  const [title, setTitle] = useState("");
  const [story, setStory] = useState("");
  const [saving, setSaving] = useState(false);
  const ready = title.trim() !== "" && story.trim() !== "" && !saving;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        setSaving(true);
        void save({
          kind: "example",
          value: {
            id: crypto.randomUUID(),
            title: title.trim(),
            story: story.trim(),
            createdAt: Date.now(),
          },
        }).then((saved) => {
          setSaving(false);
          if (!saved) return;
          setTitle("");
          setStory("");
        });
      }}
    >
      <input
        value={title}
        aria-label="Example title"
        placeholder="Title, like “Made the lead list faster”"
        onChange={(event) => setTitle(event.target.value)}
        className={FIELD}
      />
      <textarea
        value={story}
        rows={3}
        aria-label="Example story"
        placeholder="What was wrong, what you did, and what changed. Add a number if you have one."
        onChange={(event) => setStory(event.target.value)}
        className={`${FIELD} field-sizing-content max-h-60 min-h-20 resize-none`}
      />
      <ActionRow>
        <PrimaryButton type="submit" disabled={!ready}>
          Add example
        </PrimaryButton>
      </ActionRow>
    </form>
  );
}

function ImportFile(): ReactNode {
  const { save, notify } = useLearnPage();
  const input = useRef<HTMLInputElement>(null);
  const onFile = async (file: File): Promise<void> => {
    try {
      const found = parseLearnImport(await file.text(), getLearnState().tables);
      if (!found.writes.length) {
        notify({ text: "Everything in this file is already here" });
        return;
      }
      if (!(await save(...found.writes))) return;
      notify({ text: `Imported ${found.attempts} answers and ${found.examples} examples` });
    } catch (error) {
      notify({ text: error instanceof Error ? error.message : String(error) });
    }
  };
  return (
    <>
      <SecondaryButton onClick={() => input.current?.click()}>
        <FilePlus aria-hidden className="size-3.5" strokeWidth={1.75} />
        Import file
      </SecondaryButton>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared, so picking the same file again still counts as a change.
          event.target.value = "";
          if (file) void onFile(file);
        }}
      />
    </>
  );
}

export function ExamplesPanel(): ReactNode {
  const { remove } = useLearnPage();
  const examples = [...useLearnState().tables.example.values()].sort((a, b) => b.createdAt - a.createdAt);
  return (
    <div className="flex flex-col gap-8">
      <AboutYou />
      <section className="flex flex-col gap-4">
        <PanelHeading
          title="My examples"
          note="Short stories from your own work. Feedback suggests which one backs up an answer. They’re saved on this computer, and encrypted in your online copy if sync is on. Only the model you pick reads them."
        >
          <ImportFile />
        </PanelHeading>
        <AddExample />
        {examples.length ? (
          <ul className="flex flex-col divide-y divide-stroke">
            {examples.map((example) => (
              <li key={example.id} className="flex items-start gap-2 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-content">{example.title}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-content/70">
                    {example.story}
                  </p>
                </div>
                <IconAction
                  icon={Trash2}
                  label="Delete example"
                  onClick={() => remove({ kind: "example", value: example }, "Example deleted")}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
