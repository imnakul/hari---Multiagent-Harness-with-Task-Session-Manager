import { useHeaderHeight } from "expo-router/react-navigation";
import type { ReactNode } from "react";
import { Platform } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Fork (Hari, L-565): a page with fields: under the header, and with the focused one above the keyboard. */
export function KeyboardPage({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const android = Platform.OS === "android";
  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      // As SettingsPage: Android has no automatic insets under a see-through header.
      contentInsetAdjustmentBehavior={android ? "never" : "automatic"}
      contentContainerStyle={{
        paddingHorizontal: 20,
        paddingTop: android ? headerHeight + 12 : 12,
        paddingBottom: bottom + 40,
      }}
    >
      {children}
    </KeyboardAwareScrollView>
  );
}
