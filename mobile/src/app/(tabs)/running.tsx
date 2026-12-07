import { router, useScrollToTop } from "expo-router";
import { useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { useRecentCount, useRecentHidden } from "@/features/settings/appLayout";
import { AllFace, ProjectFace } from "@/features/tabs/ArcFaces";
import { usePlaceIcons } from "@/features/tabs/placeIcons";
import { recentRows, type RunningRow } from "@/features/tabs/runningRows";
import { TabScreen } from "@/features/tabs/TabScreen";
import { relativeTime } from "@/features/workspace/relativeTime";
import { useWorkspace } from "@/features/workspace/WorkspaceProvider";
import { ChoiceSheet } from "@/ui/ChoiceMenu";
import { LiquidView } from "@/ui/LiquidView";
import { themedStyles, useColors, withAlpha } from "@/ui/theme";

const FACE = 36;
const DOT = 8;
const ROW_INSET = 8;

/**
 * Fork (Hari, L-427): the Recent tab, which took the Running tab's place. The
 * most recently active sessions and Sakhas (as many as Settings → Recent tab
 * shows), with any at work or waiting kept even past that, in one glass card.
 * A row's dot says it is working or needs the user; a stopped one has none.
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
  // The session row whose project the hide sheet is about.
  const [menuFor, setMenuFor] = useState<{ projectId: string; name: string } | null>(null);
  const listRef = useRef<ScrollView>(null);
  useScrollToTop(listRef);
  const rows = useMemo(() => {
    const byId = new Map(projects.map((project) => [project.id, project]));
    return recentRows(sessions, sakhas, byId, count, new Set(hidden));
  }, [sessions, sakhas, projects, count, hidden]);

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
            <LiquidView borderRadius={24} row={false} innerStyle={styles.card}>
              {rows.map((row, index) => (
                <RecentRow
                  key={row.key}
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
              ))}
            </LiquidView>
            <Pressable accessibilityRole="link" onPress={() => router.push("/settings")} style={styles.noteButton}>
              <Text style={styles.note}>
                The {count} most recent, and any still working.
                {hidden.length ? ` ${hidden.length} hidden.` : ""} <Text style={styles.noteLink}>Change</Text>
              </Text>
            </Pressable>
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
  const state = row.needsYou ? "needs you" : row.live ? "working" : "stopped";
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
          {row.live ? <View style={[styles.dot, row.needsYou ? styles.dotNeeds : styles.dotWorking]} /> : null}
        </View>
      </Pressable>
    </View>
  );
}

/** What a row says under its title: its project, then what it waits on or how it runs. */
function rowDetail(row: RunningRow): string {
  if (row.kind === "sakha") {
    if (row.needsYou) return "Sakha · Needs you";
    return ["Sakha", row.live ? "Working" : row.sakha.lastMessage].filter(Boolean).join(" · ");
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
  return [row.name, row.live ? "Working" : session.modelName, session.branch].filter(Boolean).join(" · ");
}

const useStyles = themedStyles((colors) => ({
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 120, flexGrow: 1 },
  // LiquidView centres its children; the rows run the card's full width.
  card: { padding: 6, alignSelf: "stretch", alignItems: "stretch" },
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
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  dotWorking: { backgroundColor: colors.accent },
  dotNeeds: { backgroundColor: colors.caution },
  noteButton: { alignSelf: "center", paddingVertical: 12, paddingHorizontal: 12 },
  note: { color: colors.muted, fontSize: 13, textAlign: "center" },
  noteLink: { color: colors.accent, fontWeight: "600" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 80 },
  emptyTitle: { color: colors.content, fontSize: 17, fontWeight: "600" },
  emptyText: { color: colors.muted, fontSize: 14, textAlign: "center" },
}));
