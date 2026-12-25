import { router, Stack } from "expo-router";
import { useState } from "react";

import { HeaderButton, HeaderButtons, modalStackOptions, sheetScreenLayout } from "@/features/files/codeScreen";
import { useLearnState } from "@/features/learn/learnStore";
import { waitingAttempts } from "@/features/learn/shared/stats";
import { PlaceCloseButton, SidebarButton } from "@/features/workspace/PlaceHeader";
import { androidBackHeader } from "@/ui/AndroidHeader";
import { ChoiceSheet } from "@/ui/ChoiceMenu";
import { useColors } from "@/ui/theme";

const PAGES = {
  waiting: "Waiting for feedback",
  history: "History",
  saved: "Saved",
  examples: "My examples",
  more: "Make more questions",
  teacher: "Who answers",
  sync: "Sync",
} as const;

// Fork (Hari, L-565): Learn, a place (L-346) with its own stack: the practice
// page, and the lists its header menu opens.
export default function LearnLayout() {
  const colors = useColors();
  const [menu, setMenu] = useState(false);
  const { attempt } = useLearnState().tables;
  const waiting = waitingAttempts([...attempt.values()]).length;
  return (
    <>
      <Stack screenOptions={modalStackOptions(colors)} screenLayout={sheetScreenLayout(colors.sheet)}>
        <Stack.Screen
          name="index"
          options={{
            title: "Learn",
            headerLeft: () => <PlaceCloseButton />,
            headerRight: () => (
              <HeaderButtons>
                <HeaderButton icon="more" label="History, Saved and more" round onPress={() => setMenu(true)} />
                <SidebarButton />
              </HeaderButtons>
            ),
          }}
        />
        {Object.entries(PAGES).map(([name, title]) => (
          <Stack.Screen key={name} name={name} options={{ title, ...androidBackHeader(title) }} />
        ))}
      </Stack>
      <ChoiceSheet
        open={menu}
        title="Learn"
        onClose={() => setMenu(false)}
        sections={[
          [
            {
              label: waiting ? `Waiting for feedback (${waiting})` : "Waiting for feedback",
              icon: "clock",
              onPress: () => router.push("/learn/waiting"),
            },
            { label: "History", icon: "recent", onPress: () => router.push("/learn/history") },
            { label: "Saved", icon: "bookmark", onPress: () => router.push("/learn/saved") },
          ],
          [
            { label: "My examples", icon: "edit", onPress: () => router.push("/learn/examples") },
            { label: "Make more questions", icon: "add", onPress: () => router.push("/learn/more") },
            { label: "Who answers", icon: "sparkle", onPress: () => router.push("/learn/teacher") },
            { label: "Sync", icon: "refresh", onPress: () => router.push("/learn/sync") },
          ],
        ]}
      />
    </>
  );
}
