import { Linking, Text, View } from "react-native";

import { showNotice } from "@/ui/notices";
import { themedStyles } from "@/ui/theme";

import { Label } from "./LearnParts";
import { FACT_LABEL, type Fact } from "./shared/cards/facts";

/** Fork (Hari, L-571): usual values and findings, each saying how sure it is and where it is from. */
export function TermFacts({ facts }: { facts: readonly Fact[] }) {
  const styles = useStyles();
  if (!facts.length) return null;
  return (
    <View style={styles.list}>
      <Label>Facts and usual values</Label>
      {facts.map(({ text, kind, source }) => (
        <View key={text} style={styles.fact}>
          <Text style={styles.text}>{text}</Text>
          {source ? (
            <Text
              accessibilityRole="link"
              style={styles.from}
              onPress={() => {
                Linking.openURL(source.url).catch(() => showNotice("Couldn’t open the link", source.url, "error"));
              }}
            >
              {FACT_LABEL[kind]} · <Text style={styles.link}>{source.label}</Text>
            </Text>
          ) : (
            <Text style={styles.from}>{FACT_LABEL[kind]}</Text>
          )}
        </View>
      ))}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  list: { gap: 8 },
  fact: { gap: 2 },
  text: { color: colors.content, fontSize: 15, lineHeight: 21 },
  from: { color: colors.muted, fontSize: 13, lineHeight: 18, paddingVertical: 4 },
  link: { textDecorationLine: "underline" },
}));
