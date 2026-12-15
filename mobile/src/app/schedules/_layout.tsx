import { router, Stack } from "expo-router";

import { HeaderButton, HeaderButtons, modalStackOptions, sheetScreenLayout } from "@/features/files/codeScreen";
import { PlaceCloseButton, SidebarButton } from "@/features/workspace/PlaceHeader";
import { useColors } from "@/ui/theme";

// Fork (Hari, L-494): scheduled prompts, a place (L-346) with its own stack:
// the list, and the form that adds or changes one.
//
// Fork (Hari, L-508): the form is a bottom sheet over the list (it slides
// itself in and out), so its screen is see-through, with no header,
// wallpaper or animation of its own. A screen it opens (the model picker)
// still shows above it.
export default function SchedulesLayout() {
  const colors = useColors();
  const sheetLayout = sheetScreenLayout(colors.sheet);
  return (
    <Stack
      screenOptions={modalStackOptions(colors)}
      screenLayout={(props) => (props.route.name === "edit" ? <>{props.children}</> : sheetLayout(props))}
    >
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
      <Stack.Screen
        name="edit"
        options={{
          presentation: "transparentModal",
          animation: "none",
          headerShown: false,
          gestureEnabled: false,
          contentStyle: { backgroundColor: "transparent" },
        }}
      />
    </Stack>
  );
}
