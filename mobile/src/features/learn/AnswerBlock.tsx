import { Linking, Text, View } from "react-native";

import { Markdown } from "@/features/sessions/Markdown";
import { Icon } from "@/ui/Icon";
import { showNotice } from "@/ui/notices";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

import { Label, SaveButton } from "./LearnParts";
import { trustLabel } from "./shared/bank";
import type { LearnQuestion } from "./shared/types";

const TERM_PARTS = [
  ["say", "What you’d say"],
  ["term", "The term"],
  ["ask", "What to ask for"],
] as const;

export function Trust({ question }: { question: LearnQuestion }) {
  const styles = useStyles();
  const trust = trustLabel(question);
  const { source } = question;
  if (trust === "source" && source) {
    return (
      <Text
        accessibilityRole="link"
        style={[styles.trust, styles.link]}
        onPress={() => {
          Linking.openURL(source.url).catch(() => showNotice("Couldn’t open the link", source.url, "error"));
        }}
      >
        Source: {source.label}
      </Text>
    );
  }
  return trust === "unverified" ? (
    <Text style={[styles.trust, styles.unverified]}>Unverified: check facts before you quote them</Text>
  ) : (
    <Text style={styles.trust}>Common practice</Text>
  );
}

/** Saves a term with its wording and examples. */
export function SaveTerm({ question }: { question: LearnQuestion }) {
  const { term, examples = [] } = question;
  if (!term) return null;
  return (
    <SaveButton
      item={{
        id: `term-${question.id}`,
        kind: "term",
        title: term.term,
        body: [
          `**What you'd say:** ${term.say}`,
          `**What to ask for:** ${term.ask}`,
          ...(examples.length ? [`**Examples:**\n\n${examples.map((example) => `- ${example}`).join("\n")}`] : []),
        ].join("\n\n"),
        questionId: question.id,
      }}
    />
  );
}

/** Fork (Hari, L-565): the model answer, what a full one covers, and where it comes from. */
export function AnswerBlock({ question }: { question: LearnQuestion }) {
  const styles = useStyles();
  const colors = useColors();
  const { term, examples = [] } = question;
  const exampleList = examples.map((example) => `- ${example}`).join("\n");
  return (
    <View style={styles.card}>
      {term ? (
        <View style={styles.termRow}>
          <View style={styles.term}>
            {TERM_PARTS.map(([key, label]) => (
              <View key={key} style={styles.part}>
                <Label>{label}</Label>
                <Text style={[styles.text, key === "term" && styles.strong]} selectable>
                  {term[key]}
                </Text>
              </View>
            ))}
          </View>
          <SaveTerm question={question} />
        </View>
      ) : null}
      <Markdown text={question.answer} />
      {exampleList ? (
        <View style={styles.part}>
          <Label>Examples</Label>
          <Markdown text={exampleList} />
        </View>
      ) : null}
      {question.checklist.length ? (
        <View style={styles.part}>
          <Label>A full answer covers</Label>
          {question.checklist.map((point) => (
            <View key={point} style={styles.point}>
              <View style={styles.tick}>
                <Icon name="check" size={14} color={colors.faint} />
              </View>
              <Text style={styles.pointText}>{point}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <Trust question={question} />
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  card: {
    gap: 14,
    padding: 14,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  termRow: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  term: { flex: 1, gap: 10 },
  part: { gap: 4 },
  text: { color: colors.content, fontSize: 15, lineHeight: 22 },
  strong: { fontWeight: "600" },
  point: { flexDirection: "row", gap: 8 },
  tick: { height: 21, justifyContent: "center" },
  pointText: { flex: 1, color: colors.muted, fontSize: 14, lineHeight: 21 },
  trust: { color: colors.muted, fontSize: 13 },
  link: { textDecorationLine: "underline" },
  unverified: { color: colors.caution },
}));
