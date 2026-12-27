import { Stack } from "expo-router";

import { modalStackOptions, sheetScreenLayout } from "@/features/files/codeScreen";
import { PlaceCloseButton } from "@/features/workspace/PlaceHeader";
import { androidBackHeader } from "@/ui/AndroidHeader";
import { useColors } from "@/ui/theme";

// Fork (Hari, L-579): the Resources library, a place (L-346) with its own
// stack: the list, and an item pushed inside it.
export default function ResourcesLayout() {
  const colors = useColors();
  return (
    <Stack screenOptions={modalStackOptions(colors)} screenLayout={sheetScreenLayout(colors.sheet)}>
      <Stack.Screen name="index" options={{ title: "Resources", headerLeft: () => <PlaceCloseButton /> }} />
      <Stack.Screen name="[resourceId]" options={{ title: "", ...androidBackHeader("Resources") }} />
      <Stack.Screen name="sync" options={{ title: "Sync", ...androidBackHeader("Sync") }} />
    </Stack>
  );
}
