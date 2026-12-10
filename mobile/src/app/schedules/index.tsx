import { router } from "expo-router";
import { useState, useSyncExternalStore } from "react";
import { Alert, Text, View } from "react-native";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { scheduleAlarmsAvailable } from "@/features/liveUpdates/nativeLive";
import {
  formatRunAt,
  orderSchedules,
  promptPreview,
  STATUS_LABEL,
  type Schedule,
} from "@/features/schedules/scheduleModel";
import {
  deleteSchedule,
  refreshSchedules,
  schedulesFor,
  subscribeSchedules,
} from "@/features/schedules/scheduleStore";
import { SettingsPage } from "@/features/settings/SettingsUI";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { ChoiceMenu, type MenuAction } from "@/ui/ChoiceMenu";
import { Icon } from "@/ui/Icon";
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
  usePlaceSwipes();

  const outdated = connected && !catalog.schedules;
  const noAlarms = !scheduleAlarmsAvailable();
  const ordered = orderSchedules(schedules);

  const remove = (schedule: Schedule) => {
    if (!fingerprint) return;
    Alert.alert("Delete this schedule?", promptPreview(schedule.text), [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          void deleteSchedule(fingerprint, command, schedule.id, connected).catch((reason: unknown) =>
            Alert.alert("Couldn’t delete the schedule", why(reason)),
          ),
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
                .catch((reason: unknown) => Alert.alert("Couldn’t refresh", why(reason)))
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
      {!fingerprint ? (
        <Text style={styles.empty}>Pair a computer to schedule prompts.</Text>
      ) : ordered.length ? (
        <View style={styles.list}>
          {ordered.map((schedule) => (
            <ScheduleRow
              key={schedule.id}
              schedule={schedule}
              onEdit={() => router.push({ pathname: "/schedules/edit", params: { id: schedule.id } })}
              onDelete={() => remove(schedule)}
            />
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
    </SettingsPage>
  );
}

function ScheduleRow({
  schedule,
  onEdit,
  onDelete,
}: {
  schedule: Schedule;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const waiting = schedule.status === "waiting";
  const actions: MenuAction[] = [
    ...(waiting ? [{ label: "Edit", icon: "edit" as const, onPress: onEdit }] : []),
    {
      label: "Delete",
      icon: "trash",
      destructive: true,
      disabled: schedule.status === "running",
      onPress: onDelete,
    },
  ];
  const statusColor =
    schedule.status === "failed" ? colors.deletions : schedule.status === "sent" ? colors.muted : colors.accent;
  return (
    <View style={styles.row}>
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
      <ChoiceMenu label="Schedule actions" title={promptPreview(schedule.text)} actions={actions} style={styles.more}>
        <Icon name="more" size={18} color={colors.muted} />
      </ChoiceMenu>
    </View>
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
  },
  rowBody: { flex: 1, gap: 4 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  when: { color: colors.content, fontSize: 15, fontWeight: "600" },
  status: { fontSize: 13, fontWeight: "600" },
  preview: { color: colors.content, fontSize: 15, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 13 },
  pending: { color: colors.muted, fontSize: 13, fontStyle: "italic" },
  error: { color: colors.deletions, fontSize: 13 },
  more: { padding: 6, marginRight: -6, marginTop: -4 },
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
