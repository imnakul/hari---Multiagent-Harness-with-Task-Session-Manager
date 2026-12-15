import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MenuRow } from "@/ui/ChoiceMenu";
import { GlassSheet } from "@/ui/GlassSheet";
import { CircleButton } from "@/ui/CircleButton";
import { Icon } from "@/ui/Icon";
import { themedStyles, useColors } from "@/ui/theme";

import { formatRunAt, STATUS_LABEL, type Schedule } from "./scheduleModel";

/**
 * Fork (Hari, L-499): one schedule in full, in the app's glass sheet: when,
 * its status, the whole prompt and where it goes. Edit (while it waits) and
 * Delete sit at the top right. `schedule` is read live from the list, so the
 * sheet follows a run that starts or ends while it's open, and closes when
 * the schedule is gone.
 */
export function ScheduleSheet({
  schedule,
  onClose,
  onEdit,
  onDelete,
  onOpenChat,
  onDismiss,
}: {
  schedule: Schedule | null;
  onClose: () => void;
  /** Once it has slid away: a screen opened from it opens then. */
  onDismiss?: () => void;
  onEdit: (schedule: Schedule) => void;
  onDelete: (schedule: Schedule) => void;
  onOpenChat: (schedule: Schedule) => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  // The last one shown stays drawn while the sheet slides away.
  const [shown, setShown] = useState(schedule);
  if (schedule && schedule !== shown) setShown(schedule);
  if (!shown) return null;

  const canEdit = shown.status === "waiting" && shown.pending !== "delete";
  const canDelete = shown.status !== "running";
  const statusColor =
    shown.status === "failed"
      ? colors.deletions
      : shown.status === "sent"
        ? colors.muted
        : colors.accent;
  const effort = shown.modelSettings?.effort ?? shown.modelSettings?.reasoningEffort;
  const rows: { label: string; value: string }[] = [
    { label: "Project", value: shown.projectName },
    { label: "Chat", value: shown.sessionTitle ?? "New chat" },
    { label: "Model", value: shown.model ?? "Computer’s default" },
    ...(effort ? [{ label: "Effort", value: effort }] : []),
    ...(shown.finishedAt
      ? [{ label: shown.status === "failed" ? "Tried" : "Sent", value: formatRunAt(shown.finishedAt) }]
      : []),
  ];

  return (
    <GlassSheet
      open={schedule != null}
      title="Scheduled prompt"
      onClose={onClose}
      onDismiss={onDismiss}
      accessory={
        <>
          {canEdit ? (
            <CircleButton icon="edit" label="Edit schedule" size={40} onPress={() => onEdit(shown)} />
          ) : null}
          {canDelete ? (
            <CircleButton
              icon="trash"
              label="Delete schedule"
              size={40}
              onPress={() => onDelete(shown)}
            />
          ) : null}
        </>
      }
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 16 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.when}>
          <Icon name="clock" size={18} color={colors.muted} />
          <Text style={styles.whenText}>{formatRunAt(shown.runAt)}</Text>
          <Text style={[styles.status, { color: statusColor }]}>{STATUS_LABEL[shown.status]}</Text>
        </View>
        {shown.pending ? (
          <Text style={styles.note}>
            {shown.pending === "delete" ? "Deletes" : "Saves"} on your computer when it’s next
            reachable.
          </Text>
        ) : null}
        {shown.status === "failed" && shown.error ? (
          <Text style={[styles.note, { color: colors.deletions }]}>{shown.error}</Text>
        ) : null}
        <View style={styles.card}>
          <Text selectable style={styles.prompt}>
            {shown.text.trim()}
          </Text>
        </View>
        <View style={styles.card}>
          {rows.map((row, index) => (
            <View key={row.label}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.row}>
                <Text style={styles.label}>{row.label}</Text>
                <Text numberOfLines={2} style={styles.value}>
                  {row.value}
                </Text>
              </View>
            </View>
          ))}
        </View>
        {shown.resultSessionId ? (
          <View style={styles.card}>
            <MenuRow
              action={{ label: "Open the chat", icon: "chat", onPress: () => onOpenChat(shown) }}
              onPress={() => onOpenChat(shown)}
            />
          </View>
        ) : null}
      </ScrollView>
    </GlassSheet>
  );
}

// The card, row and divider of ChoiceSheet's menu.
const useStyles = themedStyles((colors) => ({
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: 16, paddingTop: 4, gap: 12 },
  when: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  whenText: { flex: 1, color: colors.content, fontSize: 17, fontWeight: "600" },
  status: { fontSize: 15, fontWeight: "600" },
  note: { color: colors.muted, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  card: { borderRadius: 26, backgroundColor: colors.surfaceRaised, overflow: "hidden" },
  prompt: { color: colors.content, fontSize: 16, lineHeight: 23, padding: 16 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  label: { color: colors.muted, fontSize: 15 },
  value: { flex: 1, minWidth: 0, color: colors.content, fontSize: 15, textAlign: "right" },
  divider: { height: 0.5, backgroundColor: colors.stroke, marginHorizontal: 16 },
}));
