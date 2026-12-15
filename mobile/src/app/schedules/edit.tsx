import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { useSessionChoice } from "@/features/models/sessionChoice";
import { type ScheduleInput } from "@/features/schedules/scheduleModel";
import { saveSchedule, schedulesFor } from "@/features/schedules/scheduleStore";
import { ChoiceMenu, type MenuAction } from "@/ui/ChoiceMenu";
import { CircleButton } from "@/ui/CircleButton";
import { RouteGlassSheet } from "@/ui/GlassSheet";
import { Icon, type IconName } from "@/ui/Icon";
import { showNotice } from "@/ui/notices";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_AHEAD = 14;
const SESSIONS_SHOWN = 30;
const TEXT_MAX = 100_000;
const why = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

/** The next five-minute mark at least ten minutes away. */
function defaultRunAt(now = Date.now()): number {
  const step = 5 * 60 * 1000;
  return Math.ceil((now + 10 * 60 * 1000) / step) * step;
}

function newId(): string {
  return `p${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function startOfDay(time: number): number {
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

function dayLabel(dayStart: number, today: number): string {
  const offset = Math.round((dayStart - today) / DAY_MS);
  if (offset === 0) return "Today";
  if (offset === 1) return "Tomorrow";
  return new Date(dayStart).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

const hourLabel = (hour: number) =>
  new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: "numeric" });

/**
 * Fork (Hari, L-494): adds a scheduled prompt, or changes one still waiting:
 * project, a new chat (with its model) or an existing one, the day and time,
 * and the prompt. Saved on the computer when it answers, else queued with the
 * phone's alarm set either way.
 *
 * Fork (Hari, L-508): in the app's glass bottom sheet, over the list, not a
 * page of its own: it opens part way and drags up (or rises with the
 * keyboard) to near the top; dragged down or Back, it slides away. Save is
 * at its top right too, so it stays in reach above the keyboard.
 */
export default function ScheduleEditScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { pairing, catalog, command, connected } = useConnection();
  const fingerprint = pairing?.desktop.fingerprint ?? null;
  const existing = useMemo(
    () => (id && fingerprint ? schedulesFor(fingerprint).find((item) => item.id === id) : undefined),
    [id, fingerprint],
  );

  const [projectId, setProjectId] = useState(existing?.projectId ?? catalog.projects[0]?.id ?? "");
  const [sessionId, setSessionId] = useState<string | undefined>(existing?.sessionId);
  const [runAt, setRunAt] = useState(() => existing?.runAt ?? defaultRunAt());
  // The day the form opened on: the day list starts there.
  const [today] = useState(() => startOfDay(Date.now()));
  const [text, setText] = useState(existing?.text ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const project = catalog.projects.find((item) => item.id === projectId);
  const { chosen, accounts, startAccess } = useSessionChoice(project, undefined);
  // A pick made here (not one left from the composer) replaces the schedule's model.
  const [chosenAtOpen] = useState(chosen);
  const modelPicked = !existing || chosen !== chosenAtOpen || projectId !== existing.projectId;

  const sessions = useMemo(
    () =>
      catalog.sessions
        .filter((session) => session.projectId === projectId)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, SESSIONS_SHOWN),
    [catalog.sessions, projectId],
  );
  const session = sessionId ? catalog.sessions.find((item) => item.id === sessionId) : undefined;
  const sessionTitle = session?.label ?? session?.title ?? existing?.sessionTitle;

  const modelName = modelPicked
    ? (chosen?.name ?? project?.defaultModelName ?? project?.defaultModel ?? "Computer’s default")
    : (existing?.model ?? "Computer’s default");

  const day = startOfDay(runAt);
  const when = new Date(runAt);
  const setTime = (dayStart: number, hour: number, minute: number) => {
    const next = new Date(dayStart);
    next.setHours(hour, minute, 0, 0);
    setRunAt(next.getTime());
  };
  const dayActions: MenuAction[] = Array.from({ length: DAYS_AHEAD }, (_, offset) => {
    const start = startOfDay(today + offset * DAY_MS + DAY_MS / 2);
    return {
      label: dayLabel(start, today),
      selected: start === day,
      onPress: () => setTime(start, when.getHours(), when.getMinutes()),
    };
  });
  const hourActions: MenuAction[] = Array.from({ length: 24 }, (_, hour) => ({
    label: hourLabel(hour),
    selected: hour === when.getHours(),
    onPress: () => setTime(day, hour, when.getMinutes()),
  }));
  const minuteActions: MenuAction[] = Array.from({ length: 12 }, (_, index) => ({
    label: `:${String(index * 5).padStart(2, "0")}`,
    selected: index * 5 === when.getMinutes(),
    onPress: () => setTime(day, when.getHours(), index * 5),
  }));

  const projectActions: MenuAction[] = catalog.projects.map((item) => ({
    label: item.name,
    selected: item.id === projectId,
    onPress: () => {
      setProjectId(item.id);
      setSessionId(undefined);
    },
  }));
  const sessionActions: MenuAction[] = [
    { label: "New chat", icon: "compose", selected: !sessionId, onPress: () => setSessionId(undefined) },
    ...sessions.map((item) => ({
      label: item.label ?? item.title,
      selected: item.id === sessionId,
      onPress: () => setSessionId(item.id),
    })),
  ];

  const save = async () => {
    if (!fingerprint || saving) return;
    if (!project) return setError("Choose a project.");
    if (!text.trim()) return setError("Write the prompt to send.");
    if (text.length > TEXT_MAX) return setError("Keep the prompt under 100,000 characters.");
    if (runAt < Date.now() + 60 * 1000) return setError("Pick a time at least a minute from now.");
    const accountId = chosen ? accounts[chosen.pick.harness] : undefined;
    const schedule: ScheduleInput = {
      id: existing?.id ?? newId(),
      runAt,
      projectId: project.id,
      projectName: project.name,
      text,
      createdOn: existing?.createdOn ?? "phone",
      ...(sessionId
        ? { sessionId, ...(sessionTitle ? { sessionTitle } : {}) }
        : modelPicked
          ? {
              ...(chosen ? { harness: chosen.pick.harness, model: chosen.pick.model, modelSettings: chosen.pick.modelSettings } : {}),
              ...(accountId ? { providerAccountId: accountId } : {}),
              ...(startAccess ? { runtimeMode: startAccess } : {}),
            }
          : {
              ...(existing?.harness ? { harness: existing.harness } : {}),
              ...(existing?.model ? { model: existing.model } : {}),
              ...(existing?.modelSettings ? { modelSettings: existing.modelSettings } : {}),
              ...(existing?.providerAccountId ? { providerAccountId: existing.providerAccountId } : {}),
              ...(existing?.runtimeMode ? { runtimeMode: existing.runtimeMode } : {}),
            }),
    };
    setSaving(true);
    setError(null);
    try {
      const outcome = await saveSchedule(fingerprint, command, schedule, connected);
      router.back();
      // Fork (Hari, L-506): the app's notice, not a black Android alert.
      if (outcome === "queued")
        showNotice(
          "Saved on this phone",
          "Your computer isn’t reachable now. Hari sends this to it when it is, or wakes it at the set time.",
        );
    } catch (reason) {
      setError(why(reason));
    } finally {
      setSaving(false);
    }
  };

  if (id && !existing) {
    return (
      <FormSheet title="Edit schedule">
        <Text style={styles.empty}>This schedule is gone. It may have been deleted on your computer.</Text>
      </FormSheet>
    );
  }
  if (existing && existing.status !== "waiting") {
    return (
      <FormSheet title="Edit schedule">
        <Text style={styles.empty}>This schedule has already run, so it can’t be changed.</Text>
      </FormSheet>
    );
  }

  return (
    <FormSheet
      title={existing ? "Edit schedule" : "Schedule a prompt"}
      accessory={
        catalog.projects.length ? (
          <CircleButton
            icon="check"
            label={existing ? "Save changes" : "Schedule"}
            size={40}
            on
            onPress={() => void save()}
          />
        ) : null
      }
    >
      {!catalog.projects.length ? (
        <Text style={styles.empty}>Add a project in Settings → Workspace to schedule a prompt for it.</Text>
      ) : (
        <View style={styles.form}>
          <Field label="Project">
            <Choice icon="folder" value={project?.name ?? "Choose a project"} title="Project" actions={projectActions} />
          </Field>
          <Field label="Send in">
            <Choice icon="chat" value={sessionId ? (sessionTitle ?? "Chat") : "New chat"} title="Send in" actions={sessionActions} />
          </Field>
          {!sessionId ? (
            <Field label="Model">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Model: ${modelName}`}
                disabled={!project}
                onPress={() => project && router.push({ pathname: "/models", params: { projectId: project.id } })}
                style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
              >
                <Icon name="sparkle" size={16} color={colors.muted} />
                <Text style={styles.chipText} numberOfLines={1}>
                  {modelName}
                </Text>
                <Icon name="chevronRight" size={16} color={colors.faint} />
              </Pressable>
            </Field>
          ) : null}
          <Field label="When">
            <View style={styles.timeRow}>
              <Choice icon="clock" value={dayLabel(day, today)} title="Day" actions={dayActions} />
              <Choice value={hourLabel(when.getHours())} title="Hour" actions={hourActions} />
              <Choice value={`:${String(when.getMinutes()).padStart(2, "0")}`} title="Minute" actions={minuteActions} />
            </View>
          </Field>
          <Field label="Prompt">
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="What should the agent do?"
              placeholderTextColor={colors.faint}
              multiline
              scrollEnabled={false}
              textAlignVertical="top"
              accessibilityLabel="Prompt"
              style={styles.prompt}
            />
          </Field>
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: saving, busy: saving }}
            disabled={saving}
            onPress={() => void save()}
            style={({ pressed }) => [styles.save, (pressed || saving) && styles.pressed]}
          >
            <Text style={styles.saveText}>{saving ? "Saving…" : existing ? "Save changes" : "Schedule"}</Text>
          </Pressable>
          <Text style={styles.hint}>
            Runs once. If your computer is asleep at the set time, Hari wakes it first and keeps the monitor off.
          </Text>
        </View>
      )}
    </FormSheet>
  );
}

/** The form's sheet and its scroll, which keeps the focused field above the keyboard. */
function FormSheet({ title, accessory, children }: { title: string; accessory?: ReactNode; children: ReactNode }) {
  const styles = useStyles();
  const { bottom } = useSafeAreaInsets();
  return (
    <RouteGlassSheet title={title} closeLabel="Close" accessory={accessory} expandable>
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: bottom + 24 }]}
      >
        {children}
      </KeyboardAwareScrollView>
    </RouteGlassSheet>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function Choice({
  icon,
  value,
  title,
  actions,
}: {
  icon?: IconName;
  value: string;
  title: string;
  actions: MenuAction[];
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <ChoiceMenu label={`${title}: ${value}`} title={title} actions={actions} style={styles.chip}>
      {icon ? <Icon name={icon} size={16} color={colors.muted} /> : null}
      <Text style={styles.chipText} numberOfLines={1}>
        {value}
      </Text>
      <Icon name="chevronDown" size={16} color={colors.faint} />
    </ChoiceMenu>
  );
}

const useStyles = themedStyles((colors) => ({
  scroll: { paddingHorizontal: 20, paddingTop: 4 },
  form: { gap: 16 },
  field: { gap: 6 },
  label: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
    minHeight: 40,
    maxWidth: "100%",
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.content, 0.06),
  },
  chipText: { color: colors.content, fontSize: 15, flexShrink: 1 },
  pressed: { opacity: 0.6 },
  timeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  prompt: {
    color: colors.content,
    fontSize: 16,
    lineHeight: 23,
    minHeight: 160,
    padding: 12,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  error: { color: colors.deletions, fontSize: 14 },
  save: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
  saveText: { color: colors.onAccent, fontSize: 16, fontWeight: "600" },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: "center" },
  empty: { color: colors.muted, fontSize: 15, lineHeight: 21, textAlign: "center", marginTop: 32 },
}));
