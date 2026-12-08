import { router, useScrollToTop } from "expo-router";
import { useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { useRecentCount, useRecentHidden } from "@/features/settings/appLayout";
import { AllFace, ProjectFace } from "@/features/tabs/ArcFaces";
import { TerminalSpinner } from "@/features/sessions/TerminalSpinner";
import { usePlaceIcons } from "@/features/tabs/placeIcons";
import { useFinishedRuns } from "@/features/tabs/finishedRuns";
import {
  groupOf,
  RECENT_GROUPS,
  recentRows,
  type RecentGroup,
  type RunningRow,
} from "@/features/tabs/runningRows";
import { TabScreen } from "@/features/tabs/TabScreen";
import { relativeTime } from "@/features/workspace/relativeTime";
import { useWorkspace } from "@/features/workspace/WorkspaceProvider";
import { ChoiceSheet } from "@/ui/ChoiceMenu";
import { Icon } from "@/ui/Icon";
import { LiquidView } from "@/ui/LiquidView";
import { themedStyles, useColors, withAlpha } from "@/ui/theme";

const FACE = 36;
const MARK = 14;
const CARD_RADIUS = 24;
// Rows slide between groups as their state changes (L-486).
const MOVE = LinearTransition.duration(260);
const SHOW = FadeIn.duration(200);
const HIDE = FadeOut.duration(150);

const GROUP_LABEL: Record<RecentGroup, string> = {
  needs: "Needs attention",
  running: "Running",
  done: "Done",
  other: "Others",
};
const ROW_INSET = 8;

/**
 * Fork (Hari, L-427): the Recent tab, which took the Running tab's place. The
 * most recently active sessions and Sakhas (as many as Settings → Recent tab
 * shows), with any at work or waiting kept even past that, in one glass card.
 * Fork (L-486): the card is grouped into Needs attention, Running, Done
 * (finished, not opened yet) and Others, each headed by its mark, name and
 * count; a row slides to its new group when its state changes. Tapping a
 * header folds or opens its group.
 * Long-press a session to hide its project from here (L-479); Settings lists
 * the hidden ones.
 * The route keeps the name `running`, so a phone's remembered tab still opens.
 */
export default function RecentTab(): ReactElement {
  const styles = useStyles();
  const fingerprint = useConnection().pairing?.desktop.fingerprint ?? "";
  const icons = usePlaceIcons(fingerprint);
  const { sessions, sakhas, projects } = useWorkspace();
  const [count] = useRecentCount();
  const [hidden, setHidden] = useRecentHidden();
  const finished = useFinishedRuns();
  // Groups folded by tapping their header; while Recent stays open (L-486).
  const [folded, setFolded] = useState<ReadonlySet<RecentGroup>>(() => new Set());
  const toggle = (group: RecentGroup) =>
    setFolded((current) => {
      const next = new Set(current);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  // The session row whose project the hide sheet is about.
  const [menuFor, setMenuFor] = useState<{ projectId: string; name: string } | null>(null);
  const listRef = useRef<ScrollView>(null);
  useScrollToTop(listRef);
  const rows = useMemo(() => {
    const byId = new Map(projects.map((project) => [project.id, project]));
    return recentRows(sessions, sakhas, byId, count, new Set(hidden), finished);
  }, [sessions, sakhas, projects, count, hidden, finished]);
  const groups = RECENT_GROUPS.map((group) => ({
    group,
    rows: rows.filter((row) => groupOf(row) === group),
  })).filter((entry) => entry.rows.length > 0);

  const open = (row: RunningRow) => {
    if (row.kind === "sakha") router.push({ pathname: "/sakha/[sakhaId]", params: { sakhaId: row.sakha.id } });
    else
      router.push({
        pathname: "/project/[projectId]/session/[sessionId]",
        params: { projectId: row.session.projectId, sessionId: row.session.id },
      });
  };

  return (
    <TabScreen tab="running">
      <ScrollView ref={listRef} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No recent sessions</Text>
            <Text style={styles.emptyText}>Sessions you start or open show here.</Text>
          </View>
        ) : (
          <>
            {/* The card grows and shrinks with its rows (as QueueStrip's), the
                glass laid behind, so folding the last group glides too. */}
            <Animated.View layout={MOVE} style={styles.card}>
              <LiquidView fill row={false} borderRadius={CARD_RADIUS} style={StyleSheet.absoluteFill}>
                <View />
              </LiquidView>
              {/* One flat list of keyed siblings, so a row that changes group
                  slides to its new place rather than leaving and re-entering. */}
              {groups.flatMap(({ group, rows: inGroup }) => [
                <Animated.View key={`group:${group}`} layout={MOVE} entering={SHOW} exiting={HIDE}>
                  <GroupHeader
                    group={group}
                    count={inGroup.length}
                    folded={folded.has(group)}
                    onPress={() => toggle(group)}
                  />
                </Animated.View>,
                ...(folded.has(group) ? [] : inGroup).map((row, index) => (
                  <Animated.View key={row.key} layout={MOVE} entering={SHOW} exiting={HIDE}>
                    <RecentRow
                      row={row}
                      divided={index > 0}
                      face={
                        row.kind === "session" && row.project ? (
                          <ProjectFace project={row.project} icon={icons[row.project.id]} size={22} />
                        ) : (
                          <AllFace icon={row.kind === "sakha" ? "sparkle" : "folder"} />
                        )
                      }
                      onPress={() => open(row)}
                      onLongPress={
                        row.kind === "session"
                          ? () => setMenuFor({ projectId: row.session.projectId, name: row.name })
                          : undefined
                      }
                    />
                  </Animated.View>
                )),
              ])}
            </Animated.View>
            <Animated.View layout={MOVE}>
              <Pressable accessibilityRole="link" onPress={() => router.push("/settings")} style={styles.noteButton}>
                <Text style={styles.note}>
                  The {count} most recent, and any still working.
                  {hidden.length ? ` ${hidden.length} hidden.` : ""} <Text style={styles.noteLink}>Change</Text>
                </Text>
              </Pressable>
            </Animated.View>
          </>
        )}
      </ScrollView>
      <ChoiceSheet
        open={menuFor !== null}
        title={menuFor?.name ?? "Project"}
        sections={
          menuFor
            ? [
                [
                  {
                    label: "Hide from Recent",
                    icon: "hide",
                    onPress: () => setHidden(menuFor.projectId, true),
                  },
                ],
              ]
            : []
        }
        onClose={() => setMenuFor(null)}
      />
    </TabScreen>
  );
}

/** A group's mark, name and how many rows it holds. */
function GroupHeader({
  group,
  count,
  folded,
  onPress,
}: {
  group: RecentGroup;
  count: number;
  folded: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const turn = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(folded ? "-90deg" : "0deg", { duration: 200 }) }],
  }));
  const mark =
    group === "running" ? (
      <TerminalSpinner style={styles.spinner} />
    ) : group === "needs" ? (
      <Icon name="notifications" size={MARK} color={colors.caution} />
    ) : group === "done" ? (
      <Icon name="circleDone" size={MARK} color={colors.additions} />
    ) : (
      <Icon name="clock" size={MARK} color={colors.muted} />
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${GROUP_LABEL[group]}, ${count}`}
      accessibilityState={{ expanded: !folded }}
      onPress={onPress}
      style={({ pressed }) => [styles.header, pressed && styles.pressed]}
    >
      <View style={styles.mark}>{mark}</View>
      <Text style={styles.headerLabel}>{GROUP_LABEL[group]}</Text>
      <Text style={styles.headerCount}>{count}</Text>
      <Animated.View style={turn}>
        <Icon name="chevronDown" size={MARK} color={colors.muted} />
      </Animated.View>
    </Pressable>
  );
}

function RecentRow({
  row,
  divided,
  face,
  onPress,
  onLongPress,
}: {
  row: RunningRow;
  divided: boolean;
  face: ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const labelled = row.kind === "session" && !!row.session.label;
  const title =
    row.kind === "sakha" ? row.sakha.name : row.session.label || row.session.title || "New session";
  const state = row.needsYou ? "needs you" : row.live ? "working" : row.done ? "done" : "stopped";
  return (
    <View>
      {divided ? <View style={styles.separator} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${row.kind === "session" ? `${row.name}, ` : ""}${state}`}
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityHint={onLongPress ? "Long-press to hide this project from Recent" : undefined}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.face}>{face}</View>
        <View style={styles.rowText}>
          <Text style={[styles.title, labelled && { color: colors.accent }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.detail, row.needsYou && styles.needs]} numberOfLines={1}>
            {rowDetail(row)}
          </Text>
        </View>
        <View style={styles.trailing}>
          {row.at ? <Text style={styles.time}>{relativeTime(row.at)}</Text> : null}
        </View>
      </Pressable>
    </View>
  );
}

/** What a row says under its title: its project, then what it waits on, or its model and account (L-486). */
function rowDetail(row: RunningRow): string {
  if (row.kind === "sakha") {
    if (row.needsYou) return "Sakha · Needs you";
    return ["Sakha", row.sakha.lastMessage].filter(Boolean).join(" · ");
  }
  const { session } = row;
  if (row.needsYou) {
    const waits = session.approval
      ? `Approve: ${session.approval.label}`
      : session.waiting === "question"
        ? "Has a question"
        : "Needs you";
    return `${row.name} · ${waits}`;
  }
  return [row.name, session.modelName, session.accountName].filter(Boolean).join(" · ");
}

const useStyles = themedStyles((colors) => ({
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 120, flexGrow: 1 },
  // The rows run the card's full width; the card clips rows fading out as it shrinks.
  card: { padding: 6, alignSelf: "stretch", borderRadius: CARD_RADIUS, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingHorizontal: ROW_INSET,
    borderRadius: 18,
  },
  pressed: { backgroundColor: colors.selection },
  face: { width: FACE, height: FACE, alignItems: "center", justifyContent: "center" },
  // From the title's start, as a grouped list's rows are divided.
  separator: {
    height: 1,
    marginLeft: ROW_INSET + FACE + 12,
    marginRight: 10,
    backgroundColor: withAlpha(colors.content, 0.1),
  },
  rowText: { flex: 1, gap: 2 },
  title: { color: colors.content, fontSize: 15, fontWeight: "500" },
  detail: { color: colors.muted, fontSize: 13 },
  needs: { color: colors.accent, fontWeight: "600" },
  trailing: { alignItems: "flex-end", gap: 6 },
  time: { color: colors.muted, fontSize: 12, fontVariant: ["tabular-nums"] },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: ROW_INSET + 4,
    paddingTop: 10,
    paddingBottom: 6,
    borderRadius: 12,
  },
  mark: { width: MARK, height: MARK, alignItems: "center", justifyContent: "center" },
  spinner: { color: colors.accent, fontSize: 13, lineHeight: MARK, textAlign: "center" },
  headerLabel: {
    flex: 1,
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  headerCount: { color: colors.muted, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  noteButton: { alignSelf: "center", paddingVertical: 12, paddingHorizontal: 12 },
  note: { color: colors.muted, fontSize: 13, textAlign: "center" },
  noteLink: { color: colors.accent, fontWeight: "600" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 80 },
  emptyTitle: { color: colors.content, fontSize: 17, fontWeight: "600" },
  emptyText: { color: colors.muted, fontSize: 14, textAlign: "center" },
}));
