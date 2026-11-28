import { router, useNavigation } from "expo-router";
import type { ReactElement } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { MONOS_ENABLED } from "@/features/connection/selection";
import { beginTabSwitch, TabScreen } from "@/features/tabs/TabScreen";
import * as Haptics from "@/ui/haptics";
import { Icon, type IconName } from "@/ui/Icon";
import { LiquidView } from "@/ui/LiquidView";
import { themedStyles, useColors, withAlpha } from "@/ui/theme";

type Destination = "monos" | "/tasks" | "/notes" | "/notifications" | "/settings";

const ITEMS: { label: string; icon: IconName; to: Destination }[] = [
  ...(MONOS_ENABLED ? [{ label: "Monos", icon: "sparkle" as const, to: "monos" as const }] : []),
  { label: "Tasks", icon: "tasks", to: "/tasks" },
  { label: "Notes", icon: "note", to: "/notes" },
  { label: "Notifications", icon: "notifications", to: "/notifications" },
  { label: "Settings", icon: "settings", to: "/settings" },
];

/**
 * Fork (Hari, L-422): the Tabs layout's More tab, which took the side menu's
 * place. Monos opens as its own tab (More stays lit on the bar); the rest are
 * pushed over the tabs as full screens.
 */
export default function MoreTab(): ReactElement {
  const styles = useStyles();
  const colors = useColors();
  const navigation = useNavigation();

  const open = (to: Destination) => {
    void Haptics.selectionAsync();
    if (to === "monos") {
      beginTabSwitch("monos");
      navigation.navigate("monos" as never);
    } else router.push(to);
  };

  return (
    <TabScreen tab="more" title="More">
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LiquidView borderRadius={24} row={false} innerStyle={styles.card}>
          {ITEMS.map((item, index) => (
            <View key={item.to}>
              {index > 0 ? <View style={styles.separator} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => open(item.to)}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <Icon name={item.icon} size={22} color={colors.content} />
                <Text style={styles.label}>{item.label}</Text>
                <Icon name="chevronRight" size={18} color={colors.muted} />
              </Pressable>
            </View>
          ))}
        </LiquidView>
      </ScrollView>
    </TabScreen>
  );
}

const useStyles = themedStyles((colors) => ({
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 120 },
  // LiquidView centres its children; the rows run the card's full width,
  // so their icons and labels line up on the left.
  card: { paddingVertical: 6, paddingHorizontal: 6, alignSelf: "stretch", alignItems: "stretch" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 52,
    paddingHorizontal: 10,
    borderRadius: 18,
  },
  rowPressed: { backgroundColor: colors.selection },
  label: { flex: 1, color: colors.content, fontSize: 16 },
  // From the label's start, as a grouped list's rows are divided.
  separator: { height: 1, marginLeft: 10 + 22 + 14, marginRight: 10, backgroundColor: withAlpha(colors.content, 0.1) },
}));
