import { router } from "expo-router";
import { useRef, useState, useSyncExternalStore } from "react";
import { Alert, Pressable, Text, View } from "react-native";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { scheduleAlarmsAvailable } from "@/features/liveUpdates/nativeLive";
import { BackgroundAccess } from "@/features/schedules/BackgroundAccess";
import {
  formatRunAt,
  orderSchedules,
  promptPreview,
  STATUS_LABEL,
  type Schedule,
} from "@/features/schedules/scheduleModel";
import { ScheduleSheet } from "@/features/schedules/ScheduleSheet";
import {
  deleteSchedule,
  refreshSchedules,
  schedulesFor,
  subscribeSchedules,
} from "@/features/schedules/scheduleStore";
import { SettingsPage } from "@/features/settings/SettingsUI";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { showNotice } from "@/ui/notices";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

const NONE: Schedule[] = [];
const why = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

/**
 * Fork (Hari, L-494): the prompts waiting to be sent, and the last ones that
 * ran. Made here or on the computer; the phone keeps a copy, so the list
 * shows (and changes queue) while the computer is asleep.
 */
export default function SchedulesScreen() {
  const styles = useStyles();
  const { pairing, connected, catalog, command } = useConnection();
  const fingerprint = pairing?.desktop.fingerprint ?? null;
  const schedules = useSyncExternalStore(subscribeSchedules, () =>
    fingerprint ? schedulesFor(fingerprint) : NONE,
  );
  const [refreshing, setRefreshing] = useState(false);
  // Fork (Hari, L-499): the schedule open in its sheet, read live from the list.
  const [openId, setOpenId] = useState<string | null>(null);
  // Fork (Hari, L-508): a screen opened from the sheet, opened once it has slid away.
  const afterSheet = useRef<(() => void) | null>(null);
  usePlaceSwipes();

  const outdated = connected && !catalog.schedules;
  const noAlarms = !scheduleAlarmsAvailable();
  const ordered = orderSchedules(schedules);
  const opened = ordered.find((schedule) => schedule.id === openId) ?? null;

  const remove = (schedule: Schedule) => {
    if (!fingerprint) return;
    Alert.alert("Delete this schedule?", promptPreview(schedule.text), [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          setOpenId(null);
          // Fork (Hari, L-506): the app's notice, not a black Android alert.
          void deleteSchedule(fingerprint, command, schedule.id, connected).catch((reason: unknown) =>
            showNotice("Couldn’t delete the schedule", why(reason), "error"),
          );
        },
      },
    ]);
  };

  return (
    <SettingsPage
      refreshing={refreshing}
      onRefresh={
        fingerprint && connected && catalog.schedules
          ? () => {
              setRefreshing(true);
              refreshSchedules(fingerprint, command)
                .catch((reason: unknown) => showNotice("Couldn’t refresh", why(reason), "error"))
                .finally(() => setRefreshing(false));
            }
          : undefined
      }
    >
      {outdated ? (
        <Text style={styles.notice}>Update MonoCode on your computer to schedule prompts from here.</Text>
      ) : null}
      {noAlarms ? (
        <Text style={styles.notice}>
          This version of Hari can’t wake your computer at the set time. Update Hari to send scheduled prompts from
          the phone; the computer still sends them while it’s on.
        </Text>
      ) : null}
      {fingerprint && !noAlarms && ordered.some((schedule) => schedule.status === "waiting") ? (
        <BackgroundAccess />
      ) : null}
      {!fingerprint ? (
        <Text style={styles.empty}>Pair a computer to schedule prompts.</Text>
      ) : ordered.length ? (
        <View style={styles.list}>
          {ordered.map((schedule) => (
            <ScheduleRow key={schedule.id} schedule={schedule} onOpen={() => setOpenId(schedule.id)} />
          ))}
        </View>
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>Nothing scheduled</Text>
          <Text style={styles.empty}>
            Tap + to send a prompt later. If your computer is asleep then, Hari wakes it first.
          </Text>
        </View>
      )}
      <ScheduleSheet
        schedule={opened}
        onClose={() => setOpenId(null)}
        onDismiss={() => {
          const next = afterSheet.current;
          afterSheet.current = null;
          next?.();
        }}
        onEdit={(schedule) => {
          afterSheet.current = () => router.push({ pathname: "/schedules/edit", params: { id: schedule.id } });
          setOpenId(null);
        }}
        onDelete={remove}
        onOpenChat={(schedule) => {
          const sessionId = schedule.resultSessionId;
          if (sessionId)
            afterSheet.current = () =>
              router.push({
                pathname: "/project/[projectId]/session/[sessionId]",
                params: { projectId: schedule.projectId, sessionId },
              });
          setOpenId(null);
        }}
      />
    </SettingsPage>
  );
}

/** Fork (Hari, L-499): the whole row opens the schedule; Edit and Delete are in its sheet. */
function ScheduleRow({ schedule, onOpen }: { schedule: Schedule; onOpen: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const statusColor =
    schedule.status === "failed" ? colors.deletions : schedule.status === "sent" ? colors.muted : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${formatRunAt(schedule.runAt)}, ${STATUS_LABEL[schedule.status]}: ${promptPreview(schedule.text)}`}
      accessibilityHint="Opens the schedule"
      onPress={onOpen}
      android_ripple={{ color: colors.selection }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text style={styles.when}>{formatRunAt(schedule.runAt)}</Text>
          <Text style={[styles.status, { color: statusColor }]}>{STATUS_LABEL[schedule.status]}</Text>
        </View>
        <Text style={styles.preview} numberOfLines={2}>
          {promptPreview(schedule.text)}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {schedule.projectName} · {schedule.sessionTitle ?? "New chat"}
        </Text>
        {schedule.pending ? (
          <Text style={styles.pending}>
            {schedule.pending === "delete" ? "Deletes" : "Saves"} on your computer when it’s next reachable
          </Text>
        ) : null}
        {schedule.status === "failed" && schedule.error ? (
          <Text style={styles.error}>{schedule.error}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const useStyles = themedStyles((colors) => ({
  list: { gap: 10 },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 14,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
    overflow: "hidden",
  },
  pressed: { opacity: 0.7 },
  rowBody: { flex: 1, gap: 4 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  when: { color: colors.content, fontSize: 15, fontWeight: "600" },
  status: { fontSize: 13, fontWeight: "600" },
  preview: { color: colors.content, fontSize: 15, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 13 },
  pending: { color: colors.muted, fontSize: 13, fontStyle: "italic" },
  error: { color: colors.deletions, fontSize: 13 },
  notice: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    padding: 12,
    marginBottom: 12,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  emptyBox: { alignItems: "center", gap: 6, marginTop: 40, paddingHorizontal: 24 },
  emptyTitle: { color: colors.content, fontSize: 17, fontWeight: "600" },
  empty: { color: colors.muted, fontSize: 15, lineHeight: 21, textAlign: "center" },
}));
