import Storage from "expo-sqlite/kv-store";
import { useEffect, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";

import {
  allowScheduleBackground,
  openAutostart,
  scheduleBackground,
  type ScheduleBackground,
} from "@/features/liveUpdates/nativeLive";
import { Icon } from "@/ui/Icon";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

const AUTOSTART_KEY = "hari.scheduleAutostart.v1";

function autostartOpened(): boolean {
  try {
    return Storage.getItemSync(AUTOSTART_KEY) === "opened";
  } catch {
    return false;
  }
}

/**
 * Fork (Hari, L-500): what Android needs so a schedule's alarm can start
 * Hari while it is closed. Read again each time Hari comes back to the front
 * (the person returns from the system's page). Xiaomi's Autostart can't be
 * read, so its row goes once it has been opened.
 */
export function BackgroundAccess() {
  const styles = useStyles();
  const colors = useColors();
  const [access, setAccess] = useState<ScheduleBackground | null>(scheduleBackground);
  const [opened, setOpened] = useState(autostartOpened);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setAccess(scheduleBackground());
    });
    return () => subscription.remove();
  }, []);

  if (!access) return null;
  const needsBattery = !access.unrestricted;
  const needsAutostart = access.autostart && !opened;
  if (!needsBattery && !needsAutostart) return null;

  const turnOnAutostart = () => {
    if (!openAutostart()) return;
    try {
      Storage.setItemSync(AUTOSTART_KEY, "opened");
    } catch (error) {
      console.warn("Scheduled prompts: could not remember Autostart", error);
    }
    setOpened(true);
  };

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <Icon name="clock" size={18} color={colors.accent} />
        <Text style={styles.title}>Let schedules run while Hari is closed</Text>
      </View>
      <Text style={styles.body}>
        {needsBattery
          ? "Android may stop Hari from starting at the set time. Then the prompt waits until you open Hari."
          : "On this phone, Autostart must be on, or the prompt waits until you open Hari."}
      </Text>
      <View style={styles.actions}>
        {needsBattery ? (
          <Action label="Allow in the background" onPress={() => void allowScheduleBackground()} />
        ) : null}
        {needsAutostart ? <Action label="Turn on Autostart" onPress={turnOnAutostart} /> : null}
      </View>
    </View>
  );
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      android_ripple={{ color: colors.selection, borderless: false }}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const useStyles = themedStyles((colors) => ({
  card: {
    gap: 8,
    padding: 14,
    marginBottom: 12,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  heading: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: colors.content, fontSize: 15, fontWeight: "600" },
  body: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
  action: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: withAlpha(colors.accent, 0.16),
  },
  pressed: { transform: [{ scale: 0.96 }] },
  actionLabel: { color: colors.accent, fontSize: 14, fontWeight: "600" },
}));
