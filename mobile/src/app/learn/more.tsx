import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { makeMore, stopLearnJob, useLearnJobs } from "@/features/learn/learnJobs";
import { ActionRow, Field, forget, keep, Label, LearnPage, PrimaryButton, TextButton } from "@/features/learn/LearnParts";
import { useLearnState } from "@/features/learn/learnStore";
import { useLearnView } from "@/features/learn/learnView";
import { DEFAULT_MAKE_MORE, MAKE_MORE_COUNT, makeMoreJob } from "@/features/learn/shared/jobKeys";
import { LEARN_TRACKS, MAKE_MORE_SETTING, TRACK_LABEL } from "@/features/learn/shared/types";
import { Chip, Segments } from "@/features/pc/ComputerParts";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { Shimmer } from "@/ui/Shimmer";
import { themedStyles } from "@/ui/theme";

const TRACKS = LEARN_TRACKS.map((track) => ({ value: track, label: TRACK_LABEL[track] }));

/** Fork (Hari, L-565): asks for new questions, with instructions the learner can edit. */
export default function LearnMoreScreen() {
  const styles = useStyles();
  usePlaceSwipes(() => router.back());
  const view = useLearnView();
  const [track, setTrack] = useState(view.track);
  const stored = useLearnState().tables.setting.get(MAKE_MORE_SETTING)?.text;
  const [text, setText] = useState(stored ?? DEFAULT_MAKE_MORE);
  const key = makeMoreJob(track);
  const job = useLearnJobs().get(key);

  const noun = track === "terminology" ? "cards" : "questions";

  const start = () => {
    const instructions = text.trim();
    if (!instructions || instructions === DEFAULT_MAKE_MORE) {
      if (stored !== undefined) forget("setting", MAKE_MORE_SETTING);
    } else if (
      instructions !== stored &&
      !keep({ kind: "setting", value: { id: MAKE_MORE_SETTING, text: instructions } })
    ) {
      return;
    }
    void makeMore(track);
  };

  return (
    <LearnPage>
      <View style={styles.page}>
        <View style={styles.subject}>
          <Segments label="Subject" value={track} options={TRACKS} onChange={setTrack} />
        </View>
        <View style={styles.field}>
          <Label>{`How to write the ${noun}`}</Label>
          <Field
            value={text}
            onChangeText={setText}
            multiline
            minHeight={200}
            accessibilityLabel={`How to write the ${noun}`}
          />
        </View>
        <Text style={styles.note}>
          Makes about {MAKE_MORE_COUNT} {noun} for {TRACK_LABEL[track]}, leaning on your weak topics. They are
          marked Unverified.
        </Text>
        {job?.state === "running" ? (
          <ActionRow left={<Shimmer style={styles.note}>{`Writing ${noun}…`}</Shimmer>}>
            <Chip label="Stop" onPress={() => stopLearnJob(key)} />
          </ActionRow>
        ) : (
          <>
            {job ? (
              <Text style={styles.failed} accessibilityRole="alert">
                {job.message}
              </Text>
            ) : null}
            <ActionRow
              left={
                text === DEFAULT_MAKE_MORE ? null : (
                  <TextButton label="Reset instructions" onPress={() => setText(DEFAULT_MAKE_MORE)} />
                )
              }
            >
              <PrimaryButton label={job ? "Try again" : `Make ${noun}`} onPress={start} />
            </ActionRow>
          </>
        )}
      </View>
    </LearnPage>
  );
}

const useStyles = themedStyles((colors) => ({
  page: { gap: 14 },
  subject: { alignItems: "flex-start" },
  field: { gap: 6 },
  note: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  failed: { color: colors.deletions, fontSize: 14, lineHeight: 20 },
}));
