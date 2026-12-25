import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { makeCommandId } from "@/features/connection/nativeLink";
import {
  ActionRow,
  confirmDelete,
  Field,
  forget,
  IconAction,
  keep,
  LearnPage,
  PrimaryButton,
} from "@/features/learn/LearnParts";
import { useLearnState } from "@/features/learn/learnStore";
import { PROFILE_SETTING } from "@/features/learn/shared/types";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { showNotice } from "@/ui/notices";
import { radii, themedStyles, withAlpha } from "@/ui/theme";

function Heading({ title, note }: { title: string; note: string }) {
  const styles = useStyles();
  return (
    <View style={styles.heading}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.note}>{note}</Text>
    </View>
  );
}

function AboutYou({ stored }: { stored: string }) {
  const styles = useStyles();
  const [text, setText] = useState(stored);
  const next = text.trim();
  const save = () => {
    if (next && !keep({ kind: "setting", value: { id: PROFILE_SETTING, text: next } })) return;
    if (!next) forget("setting", PROFILE_SETTING);
    showNotice("Saved");
  };
  return (
    <View style={styles.section}>
      <Heading
        title="About you"
        note="The teacher reads this before every reply: who you are, what you’re aiming for, how you like things explained."
      />
      <Field
        value={text}
        onChangeText={setText}
        multiline
        minHeight={110}
        accessibilityLabel="About you"
        placeholder="I design and build product features. I know what feels right, but not always the term for it…"
      />
      <ActionRow>
        <PrimaryButton label="Save" disabled={next === stored} onPress={save} />
      </ActionRow>
    </View>
  );
}

function AddExample() {
  const styles = useStyles();
  const [title, setTitle] = useState("");
  const [story, setStory] = useState("");
  const add = () => {
    const value = { id: makeCommandId(), title: title.trim(), story: story.trim(), createdAt: Date.now() };
    if (!keep({ kind: "example", value })) return;
    setTitle("");
    setStory("");
  };
  return (
    <View style={styles.form}>
      <Field
        value={title}
        onChangeText={setTitle}
        accessibilityLabel="Example title"
        placeholder="Title, like “Made the lead list faster”"
      />
      <Field
        value={story}
        onChangeText={setStory}
        multiline
        minHeight={90}
        accessibilityLabel="Example story"
        placeholder="What was wrong, what you did, and what changed. Add a number if you have one."
      />
      <ActionRow>
        <PrimaryButton label="Add example" disabled={!title.trim() || !story.trim()} onPress={add} />
      </ActionRow>
    </View>
  );
}

/** Fork (Hari, L-565): who the learner is, and stories of their own work to back answers up. */
export default function LearnExamplesScreen() {
  const styles = useStyles();
  usePlaceSwipes(() => router.back());
  const { example, setting } = useLearnState().tables;
  const examples = [...example.values()].sort((a, b) => b.createdAt - a.createdAt);
  const profile = setting.get(PROFILE_SETTING)?.text ?? "";
  return (
    <LearnPage>
      <View style={styles.page}>
        {/* Starts again when the computer sends a newer one. */}
        <AboutYou key={profile} stored={profile} />
        <View style={styles.section}>
          <Heading
            title="My examples"
            note="Short stories from your own work. Feedback suggests which one backs up an answer. They’re saved on this phone and your computer, and encrypted in your online copy if sync is on. Only the model you pick reads them."
          />
          <AddExample />
          {examples.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.note} selectable>
                  {item.story}
                </Text>
              </View>
              <IconAction
                icon="trash"
                label="Delete example"
                onPress={() => confirmDelete("Delete this example?", item.title, "example", item.id)}
              />
            </View>
          ))}
        </View>
      </View>
    </LearnPage>
  );
}

const useStyles = themedStyles((colors) => ({
  page: { gap: 32 },
  section: { gap: 12 },
  heading: { gap: 4 },
  title: { color: colors.content, fontSize: 17, fontWeight: "600" },
  note: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  form: { gap: 10 },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
    padding: 14,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  cardText: { flex: 1, gap: 4 },
  cardTitle: { color: colors.content, fontSize: 15, fontWeight: "600" },
}));
