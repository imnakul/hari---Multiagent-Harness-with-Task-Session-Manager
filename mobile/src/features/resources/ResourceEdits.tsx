import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

import { ActionRow, Field, Label, PrimaryButton, TextButton } from "@/features/learn/LearnParts";
import { Markdown } from "@/features/sessions/Markdown";
import { showNotice } from "@/ui/notices";
import { themedStyles } from "@/ui/theme";

import { editResource } from "./resourceStore";
import { cleanTags, type Resource } from "./shared/resourceModel";

type Part = {
  /** What is being typed; null while only reading. */
  draft: string | null;
  start: () => void;
  type: (text: string) => void;
  cancel: () => void;
  save: () => void;
};

/** One text of an item, to read and to edit. Going back while typing saves it too. */
function usePart(saved: string, write: (text: string) => void): Part {
  const [draft, setDraft] = useState<string | null>(null);
  const save = (): void => {
    if (draft === null) return;
    try {
      if (draft !== saved) write(draft);
      setDraft(null);
    } catch (reason) {
      showNotice("Couldn’t save", reason instanceof Error ? reason.message : String(reason), "error");
    }
  };
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => () => latest.current(), []);
  return { draft, start: () => setDraft(saved), type: setDraft, cancel: () => setDraft(null), save };
}

function EditButtons({ part }: { part: Part }) {
  return (
    <ActionRow>
      <TextButton label="Cancel" onPress={part.cancel} />
      <PrimaryButton label="Save" onPress={part.save} />
    </ActionRow>
  );
}

/** Fork (Hari, L-579): the item's own notes, in Markdown. */
export function ResourceNotes({ resource: { id, notes } }: { resource: Resource }) {
  const styles = useStyles();
  const part = usePart(notes, (text) => editResource(id, { notes: text }));
  return (
    <View style={styles.section}>
      <ActionRow left={<Label>Notes</Label>}>
        {part.draft === null ? <TextButton label={notes.trim() ? "Edit" : "Add"} onPress={part.start} /> : null}
      </ActionRow>
      {part.draft !== null ? (
        <>
          <Field
            multiline
            autoFocus
            minHeight={140}
            accessibilityLabel="Notes"
            placeholder="Why you saved it, what to use it for…"
            value={part.draft}
            onChangeText={part.type}
          />
          <EditButtons part={part} />
        </>
      ) : notes.trim() ? (
        <Markdown text={notes} />
      ) : null}
    </View>
  );
}

export function ResourceTags({ resource: { id, tags } }: { resource: Resource }) {
  const styles = useStyles();
  const part = usePart(tags.join(", "), (text) => editResource(id, { tags: cleanTags(text.split(",")) }));
  return (
    <View style={styles.section}>
      <ActionRow left={<Label>Tags</Label>}>
        {part.draft === null ? <TextButton label={tags.length ? "Edit" : "Add"} onPress={part.start} /> : null}
      </ActionRow>
      {part.draft !== null ? (
        <>
          <Field
            autoFocus
            autoCapitalize="none"
            accessibilityLabel="Tags, separated by commas"
            placeholder="design, pricing, to read"
            returnKeyType="done"
            value={part.draft}
            onChangeText={part.type}
            onSubmitEditing={part.save}
          />
          <EditButtons part={part} />
        </>
      ) : tags.length ? (
        <View style={styles.tags}>
          {tags.map((tag) => (
            <Text key={tag} style={styles.tag}>
              #{tag}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  section: { gap: 8 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tag: { color: colors.content, fontSize: 15, lineHeight: 21 },
}));
