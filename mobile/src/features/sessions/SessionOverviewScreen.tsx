import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { Markdown } from "@/features/sessions/Markdown";
import { SettingsPage } from "@/features/settings/SettingsUI";
import { Icon } from "@/ui/Icon";
import { SegmentedSwitch } from "@/ui/SegmentedSwitch";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

import { useSessionOverview, type OverviewBookmark, type SessionOverview } from "./sessionOverview";

export type OverviewTab = "summary" | "timeline" | "bookmarks" | "files" | "tasks" | "notes";

const TASK_STATUS: Record<string, string> = {
  todo: "Todo",
  in_progress: "Progress",
  blocked: "Blocked",
  review: "Verify",
  completed: "Completed",
};
const POINT_LABEL = { event: "Event", decision: "Decision", found: "Found" } as const;
const BOOKMARK_LABEL: Record<OverviewBookmark["kind"], string> = {
  quote: "Quote",
  reply: "Reply",
  table: "Table",
  list: "List",
  code: "Code",
  image: "Image",
};

function dayLabel(time: number, now = new Date()): string {
  if (!time) return "Earlier";
  const day = new Date(time);
  const same = (other: Date) => day.toDateString() === other.toDateString();
  if (same(now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (same(yesterday)) return "Yesterday";
  return day.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Fork (Hari, L-452): the desktop's Session overview, read-only: the saved
 * summary, timeline, bookmarks, the files the chat changed, and its tasks and
 * notes. Pull down to read it again; writing stays on the desktop.
 */
export function SessionOverviewScreen({
  conversationId,
  initialTab,
}: {
  conversationId: string;
  initialTab: OverviewTab;
}): ReactNode {
  const styles = useStyles();
  const colors = useColors();
  const [tab, setTab] = useState<OverviewTab>(initialTab);
  const { state, reload } = useSessionOverview(conversationId);
  const iconFor = (name: Parameters<typeof Icon>[0]["name"]) => (
    <Icon name={name} size={16} color={colors.content} />
  );

  return (
    <SettingsPage
      onRefresh={reload}
      header={
        <View style={styles.tabs}>
          <SegmentedSwitch
            value={tab}
            onChange={setTab}
            segments={[
              { value: "summary", label: "Summary", icon: iconFor("sparkle") },
              { value: "timeline", label: "Timeline", icon: iconFor("recent") },
              { value: "bookmarks", label: "Bookmarks", icon: iconFor("bookmark") },
              { value: "files", label: "Files", icon: iconFor("file") },
              { value: "tasks", label: "Tasks", icon: iconFor("tasks") },
              { value: "notes", label: "Notes", icon: iconFor("note") },
            ]}
          />
        </View>
      }
    >
      {state.status === "loading" ? (
        <ActivityIndicator color={colors.muted} style={styles.loading} />
      ) : state.status === "error" ? (
        <View style={styles.center}>
          <Text style={styles.empty}>Couldn’t load the overview. {state.message}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={reload}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <TabBody tab={tab} overview={state.overview} />
      )}
    </SettingsPage>
  );
}

function Empty({ children }: { children: string }) {
  const styles = useStyles();
  return <Text style={styles.empty}>{children}</Text>;
}

function TabBody({ tab, overview }: { tab: OverviewTab; overview: SessionOverview }) {
  const styles = useStyles();
  const colors = useColors();

  if (tab === "summary") {
    const { leftOff, groups } = overview.summary;
    if (!leftOff && groups.length === 0)
      return <Empty>No summary yet. Make one from the Overview on your computer.</Empty>;
    return (
      <View style={styles.list}>
        {overview.label ? <Text style={styles.label}>{overview.label}</Text> : null}
        {leftOff ? (
          <View style={styles.card}>
            <Text style={styles.kicker}>Where it left off</Text>
            <Markdown text={leftOff} />
          </View>
        ) : null}
        {groups.map((group, index) => (
          <View key={`${group.heading}:${index}`} style={styles.card}>
            {group.heading ? <Text style={styles.kicker}>{group.heading}</Text> : null}
            {group.body ? <Markdown text={group.body} /> : null}
          </View>
        ))}
      </View>
    );
  }

  if (tab === "timeline") {
    if (overview.timeline.length === 0)
      return <Empty>No timeline yet. Build it from the Overview on your computer.</Empty>;
    return (
      <View style={styles.list}>
        {overview.timeline.map((day) => (
          <View key={day.key || String(day.time)} style={styles.group}>
            <Text style={styles.kicker}>{dayLabel(day.time)}</Text>
            <View style={styles.card}>
              {day.points.map((point) => (
                <View key={point.id} style={styles.point}>
                  <View
                    style={[
                      styles.dot,
                      {
                        backgroundColor:
                          point.kind === "decision"
                            ? colors.accent
                            : point.kind === "found"
                              ? colors.caution
                              : colors.muted,
                      },
                    ]}
                  />
                  <View style={styles.pointBody}>
                    <Text style={styles.meta}>{POINT_LABEL[point.kind]}</Text>
                    <Text style={styles.body}>{point.text}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
    );
  }

  if (tab === "bookmarks") {
    if (overview.bookmarks.length === 0)
      return <Empty>No bookmarks. Bookmark a reply on your computer to keep it here.</Empty>;
    const ordered = [...overview.bookmarks].sort(
      (left, right) => Number(right.pinned) - Number(left.pinned) || right.at - left.at,
    );
    return (
      <View style={styles.list}>
        {ordered.map((bookmark) => (
          <View key={bookmark.id} style={styles.card}>
            <View style={styles.row}>
              <Icon
                name={bookmark.pinned ? "pin" : "bookmark"}
                size={14}
                color={bookmark.pinned ? colors.accent : colors.muted}
              />
              <Text style={styles.meta}>
                {BOOKMARK_LABEL[bookmark.kind]}
                {bookmark.pinned ? " · Pinned" : ""}
              </Text>
            </View>
            {bookmark.kind === "image" ? (
              <Text style={styles.body}>{bookmark.text}</Text>
            ) : (
              <Markdown text={bookmark.text} />
            )}
          </View>
        ))}
      </View>
    );
  }

  if (tab === "files") {
    if (overview.files.length === 0) return <Empty>This chat hasn’t changed any files.</Empty>;
    return (
      <View style={[styles.card, styles.list]}>
        {overview.files.map((file) => {
          const name = file.path.split(/[\\/]/).pop() ?? file.path;
          return (
            <View key={file.path} style={styles.row}>
              <Icon name="file" size={16} color={colors.muted} />
              <View style={styles.pointBody}>
                <Text style={styles.body} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.meta} numberOfLines={1} ellipsizeMode="head">
                  {file.path}
                </Text>
              </View>
              <Text style={styles.meta}>
                {file.edits} {file.edits === 1 ? "edit" : "edits"}
              </Text>
            </View>
          );
        })}
      </View>
    );
  }

  if (tab === "tasks") {
    if (overview.tasks.length === 0) return <Empty>No tasks from this chat.</Empty>;
    return (
      <View style={[styles.card, styles.list]}>
        {overview.tasks.map((task) => {
          const done = task.status === "completed";
          return (
            <View key={task.id} style={styles.row}>
              <Icon name={done ? "circleDone" : "circle"} size={16} color={done ? colors.accent : colors.muted} />
              <Text style={[styles.body, styles.grow, done && styles.done]} numberOfLines={2}>
                {task.title}
              </Text>
              {TASK_STATUS[task.status] ? <Text style={styles.meta}>{TASK_STATUS[task.status]}</Text> : null}
            </View>
          );
        })}
      </View>
    );
  }

  if (overview.notes.length === 0) return <Empty>No notes from this chat.</Empty>;
  return (
    <View style={styles.list}>
      {overview.notes.map((note) => (
        <View key={note.id} style={styles.card}>
          <Text style={styles.kicker}>{note.title}</Text>
          {note.body.trim() ? <Markdown text={note.body} /> : null}
        </View>
      ))}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  tabs: { alignItems: "center", paddingBottom: 12 },
  loading: { marginTop: 32 },
  center: { alignItems: "center", gap: 12, marginTop: 32 },
  empty: { color: colors.muted, fontSize: 15, textAlign: "center", marginTop: 32, paddingHorizontal: 16 },
  retry: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.content, 0.08),
  },
  retryText: { color: colors.content, fontSize: 15, fontWeight: "600" },
  pressed: { opacity: 0.6 },
  list: { gap: 10 },
  group: { gap: 6 },
  label: { color: colors.accent, fontSize: 20, fontWeight: "700", paddingHorizontal: 4 },
  card: {
    gap: 8,
    padding: 14,
    borderRadius: radii.card,
    borderCurve: "continuous",
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  kicker: { color: colors.content, fontSize: 15, fontWeight: "600" },
  meta: { color: colors.muted, fontSize: 13 },
  body: { color: colors.content, fontSize: 15, lineHeight: 21 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 32 },
  grow: { flex: 1 },
  done: { color: colors.muted, textDecorationLine: "line-through" },
  point: { flexDirection: "row", gap: 10 },
  pointBody: { flex: 1, gap: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
}));
