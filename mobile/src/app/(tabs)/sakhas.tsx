import { router } from "expo-router";
import { useEffect, useEffectEvent, useMemo } from "react";
import { FlatList, Text, View } from "react-native";

import { useSakhaTools } from "@/features/connection/ConnectionProvider";
import { SakhaFace } from "@/features/tabs/ArcFaces";
import { PLUS_SIZE, PlusButton } from "@/features/tabs/PlusButton";
import { TabScreen } from "@/features/tabs/TabScreen";
import { onSakhaCreated } from "@/features/workspace/newSakha";
import { relativeTime } from "@/features/workspace/relativeTime";
import type { Sakha } from "@/features/workspace/types";
import { useWorkspace } from "@/features/workspace/WorkspaceProvider";
import { LiquidView } from "@/ui/LiquidView";
import { themedStyles } from "@/ui/theme";

const STATUS_LABEL: Partial<Record<Sakha["status"], string>> = {
  working: "Working",
  "needs-you": "Needs you",
};

/**
 * Fork (Hari, L-412): the Sakhas tab: every Sakha, latest first; a tap opens
 * its chat. The + makes a new Sakha, when the desktop allows it.
 */
export default function SakhasTab() {
  const styles = useStyles();
  const { sakhas } = useWorkspace();
  const canCreate = useSakhaTools();

  const open = (sakhaId: string) => router.push({ pathname: "/sakha/[sakhaId]", params: { sakhaId } });
  // The new-Sakha page hands back the Sakha it made.
  const openCreated = useEffectEvent((sakhaId: string) => open(sakhaId));
  useEffect(() => onSakhaCreated(openCreated), []);

  const sorted = useMemo(
    () => [...sakhas].sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0)),
    [sakhas],
  );

  return (
    // L-422: opened from More, which the bar lights, so its name shows here.
    <TabScreen tab="sakhas" title="Sakhas">
      <FlatList
        style={styles.listFrame}
        data={sorted}
        keyExtractor={(sakha) => sakha.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={<Text style={styles.empty}>No Sakhas on this phone yet.</Text>}
        renderItem={({ item }) => <SakhaRow sakha={item} onPress={() => open(item.id)} />}
      />
      {canCreate ? (
        <View style={styles.plus}>
          <PlusButton label="New Sakha" onPress={() => router.push("/sakha-new")} />
        </View>
      ) : null}
    </TabScreen>
  );
}

function SakhaRow({ sakha, onPress }: { sakha: Sakha; onPress: () => void }) {
  const styles = useStyles();
  const status = STATUS_LABEL[sakha.status];
  return (
    <LiquidView
      onPress={onPress}
      accessibilityLabel={status ? `${sakha.name}, ${status}` : sakha.name}
      borderRadius={22}
      pressedScale={0.98}
      innerStyle={styles.row}
    >
      <View style={styles.face}>
        <SakhaFace sakha={sakha} icon={undefined} size={30} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>
          {sakha.name}
        </Text>
        {status ? (
          <Text style={styles.status} numberOfLines={1}>
            {status}
          </Text>
        ) : sakha.lastMessage ? (
          <Text style={styles.line} numberOfLines={1}>
            {sakha.lastMessage}
          </Text>
        ) : null}
      </View>
      {sakha.lastActiveAt ? <Text style={styles.time}>{relativeTime(sakha.lastActiveAt)}</Text> : null}
    </LiquidView>
  );
}

const useStyles = themedStyles((colors) => ({
  listFrame: { flex: 1 },
  list: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: PLUS_SIZE + 32, gap: 10 },
  plus: { position: "absolute", right: 16, bottom: 16 },
  row: { alignSelf: "stretch", justifyContent: "flex-start", gap: 14, paddingHorizontal: 14, minHeight: 68 },
  face: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, gap: 2 },
  name: { color: colors.content, fontSize: 16, fontWeight: "600" },
  status: { color: colors.accent, fontSize: 13, fontWeight: "500" },
  line: { color: colors.muted, fontSize: 13 },
  time: { color: colors.muted, fontSize: 13 },
  empty: { color: colors.muted, textAlign: "center", paddingTop: 80 },
}));
