import { useCameraPermissions } from "expo-camera";
import { useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";

import { PairingScanner } from "@/features/connection/PairingScanner";
import { ActionRow, Field, PrimaryButton, TextButton } from "@/features/learn/LearnParts";
import { relativeTime } from "@/features/workspace/relativeTime";
import { KeyboardPage } from "@/ui/KeyboardPage";
import { radii, themedStyles, withAlpha } from "@/ui/theme";

import { CLOUD_SPACES } from "./cloudSpaces";
import {
  connectCloudSync,
  disconnectCloudSync,
  loadCloudSync,
  readCloudLink,
  spaceState,
  syncCloud,
  useCloudSync,
  type CloudSpaceState,
  type CloudSyncState,
} from "./cloudSync";

const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

function syncedLabel({ syncing, syncedAt }: CloudSpaceState): string {
  if (syncing) return "Syncing…";
  if (!syncedAt) return "Not synced yet";
  const age = relativeTime(syncedAt);
  return age === "now" ? "Synced just now" : `Synced ${age} ago`;
}

function Linked({ cloud }: { cloud: CloudSyncState }) {
  const styles = useStyles();
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
  const turnOff = () =>
    Alert.alert(
      "Turn off sync on this phone?",
      "Everything stays on this phone and online. To turn it on again, scan the code on your computer.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Turn off",
          style: "destructive",
          onPress: () =>
            void disconnectCloudSync().catch((reason: unknown) => Alert.alert("Couldn’t turn off sync", why(reason))),
        },
      ],
    );
  return (
    <View style={styles.section}>
      <View style={styles.card}>
        <Text style={styles.title}>Your Convex project</Text>
        <Text style={styles.note} numberOfLines={1}>
          {cloud.url}
        </Text>
      </View>
      {CLOUD_SPACES.map(({ id, label }) => {
        const space = spaceState(cloud, id);
        return (
          <View key={id} style={styles.card}>
            <View style={styles.space}>
              <Text style={styles.title}>{label}</Text>
              <Text style={styles.note} accessibilityLiveRegion="polite">
                {syncedLabel(space)}
              </Text>
            </View>
            {space.error ? <Text style={styles.error}>{space.error}</Text> : null}
          </View>
        );
      })}
      <Text style={styles.note}>
        Hari syncs by itself when you open it and shortly after each change, also while your computer is off. Choose
        what syncs on your computer, in Settings → Connections → Online sync.
      </Text>
      <ActionRow left={<TextButton label="Turn off" onPress={turnOff} />}>
        <PrimaryButton
          label="Sync now"
          disabled={CLOUD_SPACES.some(({ id }) => spaceState(cloud, id).syncing)}
          onPress={() => void syncCloud()}
        />
      </ActionRow>
    </View>
  );
}

function LinkPhone({ stopped }: { stopped: string }) {
  const styles = useStyles();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [typing, setTyping] = useState(false);
  const [url, setUrl] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const connect = async (address: string, recovery: string) => {
    setBusy(true);
    setProblem("");
    try {
      await connectCloudSync(address, recovery);
    } catch (reason) {
      setProblem(why(reason));
      setBusy(false);
    }
  };
  const scan = async () => {
    const result = permission?.granted ? permission : await requestPermission();
    if (!result.granted) {
      setTyping(true);
      setProblem("Allow camera access in your phone’s settings, or type the address and code.");
      return;
    }
    setProblem("");
    setScanning(true);
  };
  const scanned = (data: string) => {
    // The camera reports the same code many times a second.
    if (!scanning) return;
    setScanning(false);
    const found = readCloudLink(data);
    if (found) void connect(found.url, found.code);
    else setProblem("That isn’t Hari’s sync code. On your computer, open Settings → Connections → Online sync.");
  };

  return (
    <View style={styles.section}>
      <Text style={styles.note}>
        Keep Learn and Resources the same on this phone and your computer, even when the computer is off. Everything is
        encrypted on the phone before it goes to your own Convex project.
      </Text>
      <Text style={styles.note}>
        On your computer, open Settings → Connections → Online sync. Set it up there first, then scan the code it shows.
      </Text>
      {problem || stopped ? <Text style={styles.error}>{problem || stopped}</Text> : null}
      <ActionRow
        left={
          <TextButton
            label={typing ? "Hide typing" : "Type it instead"}
            expanded={typing}
            onPress={() => setTyping(!typing)}
          />
        }
      >
        <PrimaryButton label={busy ? "Linking…" : "Scan the code"} disabled={busy} onPress={() => void scan()} />
      </ActionRow>
      {typing ? (
        <View style={styles.form}>
          <Field
            value={url}
            onChangeText={setUrl}
            accessibilityLabel="Convex project address"
            placeholder="https://happy-otter-123.convex.site"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <Field
            value={code}
            onChangeText={setCode}
            accessibilityLabel="Recovery code"
            placeholder="Recovery code"
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <ActionRow>
            <PrimaryButton
              label="Turn on sync"
              disabled={busy || !url.trim() || !code.trim()}
              onPress={() => void connect(url, code)}
            />
          </ActionRow>
        </View>
      ) : null}
      <PairingScanner
        open={scanning}
        onClose={() => setScanning(false)}
        onScanned={scanned}
        hint="Scan the code in desktop Settings → Connections → Online sync"
      />
    </View>
  );
}

/**
 * Fork (Hari, L-565, L-578): the phone's online sync: link it once, then see how
 * fresh each feature is. In Settings, and in Learn's menu.
 */
export function CloudSyncPage() {
  const cloud = useCloudSync();
  useEffect(() => {
    void loadCloudSync();
  }, []);
  return (
    <KeyboardPage>
      {cloud.on ? <Linked cloud={cloud} /> : cloud.ready ? <LinkPhone stopped={cloud.error} /> : null}
    </KeyboardPage>
  );
}

const useStyles = themedStyles((colors) => ({
  section: { gap: 16 },
  form: { gap: 10 },
  card: { gap: 4, padding: 14, borderRadius: radii.row, backgroundColor: withAlpha(colors.content, 0.05) },
  space: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  title: { color: colors.content, fontSize: 16, fontWeight: "600" },
  note: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  error: { color: colors.deletions, fontSize: 14, lineHeight: 20 },
}));
