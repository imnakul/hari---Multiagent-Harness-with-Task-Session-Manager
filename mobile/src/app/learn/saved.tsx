import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { EmptyBox, dayLabel, Label, LearnPage, SaveButton, showQuestion, TextButton, useBank } from "@/features/learn/LearnParts";
import { useLearnState } from "@/features/learn/learnStore";
import type { LearnSavedKind } from "@/features/learn/shared/types";
import { Segments } from "@/features/pc/ComputerParts";
import { Markdown } from "@/features/sessions/Markdown";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { radii, themedStyles, withAlpha } from "@/ui/theme";

const KIND_LABEL: Record<LearnSavedKind, string> = {
  question: "Questions",
  term: "Terms",
  feedback: "Feedback",
  reply: "Replies",
};
const KINDS = Object.keys(KIND_LABEL) as LearnSavedKind[];

/** Fork (Hari, L-565): the questions, terms, feedback and replies kept with the bookmark. */
export default function LearnSavedScreen() {
  const styles = useStyles();
  usePlaceSwipes(() => router.back());
  const bank = useBank();
  const saved = [...useLearnState().tables.saved.values()].sort((a, b) => b.createdAt - a.createdAt);
  const [picked, setPicked] = useState<LearnSavedKind | "all">("all");
  const kinds = KINDS.filter((kind) => saved.some((item) => item.kind === kind));
  // Removing the last item of a kind takes its filter away too.
  const filter = picked !== "all" && kinds.includes(picked) ? picked : "all";
  if (!saved.length) {
    return (
      <LearnPage>
        <EmptyBox
          title="Nothing saved yet"
          text="Use the bookmark on a question, term, feedback or reply to keep it here."
        />
      </LearnPage>
    );
  }
  return (
    <LearnPage>
      <View style={styles.list}>
        {kinds.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Segments
              label="Kind"
              value={filter}
              onChange={setPicked}
              options={[
                { value: "all", label: "All" },
                ...kinds.map((kind) => ({ value: kind, label: KIND_LABEL[kind] })),
              ]}
            />
          </ScrollView>
        ) : null}
        {saved
          .filter((item) => filter === "all" || item.kind === filter)
          .map((item) => {
            const { questionId } = item;
            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.head}>
                  <View style={styles.title}>
                    <Label>
                      {KIND_LABEL[item.kind]} · {dayLabel(item.createdAt)}
                    </Label>
                    <Text style={styles.titleText}>{item.title}</Text>
                  </View>
                  <SaveButton item={item} />
                </View>
                {item.body ? <Markdown text={item.body} /> : null}
                {questionId && bank.some((question) => question.id === questionId) ? (
                  <TextButton label="Open question" onPress={() => showQuestion(questionId)} />
                ) : null}
              </View>
            );
          })}
      </View>
    </LearnPage>
  );
}

const useStyles = themedStyles((colors) => ({
  list: { gap: 10 },
  card: { gap: 8, padding: 14, borderRadius: radii.row, backgroundColor: withAlpha(colors.content, 0.05) },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  title: { flex: 1, gap: 4 },
  titleText: { color: colors.content, fontSize: 16, lineHeight: 22, fontWeight: "500" },
}));
