import { useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { Chip } from "@/features/pc/ComputerParts";
import { Markdown } from "@/features/sessions/Markdown";
import { showNotice } from "@/ui/notices";
import { Shimmer } from "@/ui/Shimmer";
import { radii, themedStyles, withAlpha } from "@/ui/theme";

import { sendTalk, stopLearnJob, useLearnJobs } from "./learnJobs";
import { ActionRow, Field, IconAction, SaveButton } from "./LearnParts";
import { useLearnState } from "./learnStore";
import { talkJob } from "./shared/jobKeys";
import type { LearnAttempt, LearnQuestion, LearnTalk } from "./shared/types";

const TITLE_LENGTH = 90;

export function TalkMessages({
  talk,
  animateFrom,
}: {
  talk: LearnTalk;
  /** Messages from this index on fade in; older ones are simply there. */
  animateFrom: number;
}) {
  const styles = useStyles();
  return (
    <View style={styles.messages}>
      {talk.messages.map((message, index) => {
        const entering = index >= animateFrom ? FadeIn.duration(180) : undefined;
        return message.role === "you" ? (
          <Animated.View key={`${message.at}-${index}`} entering={entering} style={styles.mine}>
            <Text style={styles.mineText} selectable>
              {message.text}
            </Text>
          </Animated.View>
        ) : (
          <Animated.View key={`${message.at}-${index}`} entering={entering} style={styles.reply}>
            <View style={styles.replyText}>
              <Markdown text={message.text} />
            </View>
            <SaveButton
              item={{
                id: `reply-${talk.id}-${message.at}`,
                kind: "reply",
                title: (talk.messages[index - 1]?.text ?? talk.prompt).slice(0, TITLE_LENGTH),
                body: message.text,
                questionId: talk.id,
              }}
            />
          </Animated.View>
        );
      })}
    </View>
  );
}

/** Fork (Hari, L-565): a short chat about one question. Before the answer is shown it only gives hints. */
export function Discussion({
  question,
  attempt,
  answerShown,
}: {
  question: LearnQuestion;
  attempt?: LearnAttempt;
  answerShown: boolean;
}) {
  const styles = useStyles();
  const talk = useLearnState().tables.talk.get(question.id);
  const key = talkJob(question.id);
  const job = useLearnJobs().get(key);
  const running = job?.state === "running";
  const [text, setText] = useState("");
  const [animateFrom] = useState(talk?.messages.length ?? 0);

  const send = (message?: string) => {
    try {
      sendTalk({ question, text: message, attemptId: attempt?.id, answerShown });
      if (message) setText("");
    } catch (reason) {
      showNotice("Couldn’t save your message", reason instanceof Error ? reason.message : undefined, "error");
    }
  };

  return (
    <View style={styles.discussion}>
      {talk?.messages.length ? <TalkMessages talk={talk} animateFrom={animateFrom} /> : null}
      {running ? (
        <ActionRow left={<Shimmer style={styles.note}>Writing a reply…</Shimmer>}>
          <Chip label="Stop" onPress={() => stopLearnJob(key)} />
        </ActionRow>
      ) : job ? (
        <View style={styles.failure}>
          <Text style={styles.failed} accessibilityLiveRegion="polite">
            {job.message}
          </Text>
          <Chip label="Try again" onPress={() => send()} />
        </View>
      ) : null}
      <View style={styles.composer}>
        <Field
          value={text}
          onChangeText={setText}
          multiline
          accessibilityLabel="Ask about this question"
          placeholder={answerShown ? "Ask anything about this…" : "Stuck? Ask for a hint…"}
          style={styles.input}
        />
        <IconAction icon="send" label="Send" disabled={running || !text.trim()} onPress={() => send(text)} />
      </View>
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  discussion: { gap: 12 },
  messages: { gap: 14 },
  mine: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderBottomRightRadius: 6,
    backgroundColor: withAlpha(colors.content, 0.1),
  },
  mineText: { color: colors.content, fontSize: 15, lineHeight: 21 },
  reply: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  replyText: { flex: 1 },
  note: { color: colors.muted, fontSize: 14 },
  failure: { flexDirection: "row", alignItems: "center", gap: 12 },
  failed: { flex: 1, color: colors.deletions, fontSize: 14, lineHeight: 20 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 4 },
  input: { flex: 1, borderRadius: radii.row, paddingVertical: 10 },
}));
