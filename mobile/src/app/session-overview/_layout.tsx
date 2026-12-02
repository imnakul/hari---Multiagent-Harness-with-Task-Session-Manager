import { router, Stack, useNavigation, type NativeStackNavigationOptions } from "expo-router";
import { Platform } from "react-native";

import { HeaderButton, modalStackOptions, sheetScreenLayout } from "@/features/files/codeScreen";
import { ModalSheet } from "@/ui/ModalSheet";
import { useColors } from "@/ui/theme";

// In Android's sheet the header starts at the sheet's top edge, under its
// handle, as the task editor's does.
const SHEET_HEADER: NativeStackNavigationOptions =
  Platform.OS === "android"
    ? {
        unstable_nativeProps: { headerConfig: { disableTopInsetApplication: true } },
        headerTitleAlign: "center",
        headerBackVisible: false,
      }
    : {};

// Fork (Hari, L-452): a chat's Session overview, read-only, in the sheet that
// slides up over the chat (as the task editor opens).
export default function SessionOverviewLayout() {
  const colors = useColors();
  const navigation = useNavigation();
  return (
    <ModalSheet onClose={() => navigation.goBack()}>
      <Stack
        screenOptions={{ ...modalStackOptions(colors), ...SHEET_HEADER }}
        screenLayout={sheetScreenLayout(colors.sheet)}
      >
        <Stack.Screen
          name="index"
          options={{
            title: "Overview",
            headerLeft: () => (
              <HeaderButton icon="close" label="Close" round onPress={() => router.back()} />
            ),
          }}
        />
      </Stack>
    </ModalSheet>
  );
}
