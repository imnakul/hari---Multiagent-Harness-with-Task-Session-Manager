import { router, Stack } from "expo-router";

import { HeaderButton, HeaderButtons, modalStackOptions, sheetScreenLayout } from "@/features/files/codeScreen";
import { PlaceCloseButton, SidebarButton } from "@/features/workspace/PlaceHeader";
import { useColors } from "@/ui/theme";

// Fork (Hari, L-494): scheduled prompts, a place (L-346) with its own stack:
// the list, and the form that adds or changes one.
export default function SchedulesLayout() {
  const colors = useColors();
  return (
    <Stack screenOptions={modalStackOptions(colors)} screenLayout={sheetScreenLayout(colors.sheet)}>
      <Stack.Screen
        name="index"
        options={{
          title: "Scheduled",
          headerLeft: () => <PlaceCloseButton />,
          headerRight: () => (
            <HeaderButtons>
              <HeaderButton icon="add" label="Schedule a prompt" round onPress={() => router.push("/schedules/edit")} />
              <SidebarButton />
            </HeaderButtons>
          ),
        }}
      />
      <Stack.Screen name="edit" options={{ title: "Schedule a prompt" }} />
    </Stack>
  );
}
