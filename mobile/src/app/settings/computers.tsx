import { useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import { Fragment, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { nextComputer } from "@/features/connection/computers";
import type { Desktop } from "@/features/connection/nativeLink";
import { PairingLinkSheet } from "@/features/connection/PairingLinkSheet";
import { PairingScanner } from "@/features/connection/PairingScanner";
import { SettingsPage, SettingsRow } from "@/features/settings/SettingsUI";
import { ChoiceSheet, type MenuAction } from "@/ui/ChoiceMenu";
import { radii, themedStyles, useColors } from "@/ui/theme";

/**
 * Fork (Hari, L-480): Settings → Computers. Every computer this phone is
 * paired with; Hari works with one at a time. Pick another to use it (its own
 * workspace, Share and choices come back), remove one, or pair one more.
 */
export default function ComputersScreen() {
  const colors = useColors();
  const styles = useStyles();
  const connection = useConnection();
  const [permission, requestPermission] = useCameraPermissions();
  const [menuFor, setMenuFor] = useState<Desktop | null>(null);
  const [scanning, setScanning] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // Only a failed pairing shows the connection's error here, not a poll's.
  const [pairFailed, setPairFailed] = useState(false);
  const activeFingerprint = connection.pairing?.desktop.fingerprint;
  const disabled = busy || connection.working;

  // A new computer, or another one picked, starts from its own home.
  const goHome = () => router.replace("/");

  const pairWith = async (text: string) => {
    setProblem("");
    const paired = await connection.pair(text);
    setPairFailed(!paired);
    if (paired) goHome();
  };
  const scan = async () => {
    const result = permission?.granted ? permission : await requestPermission();
    if (result.granted) {
      setProblem("");
      setScanning(true);
    } else setProblem("Allow camera access in your phone’s settings, or paste a pairing link.");
  };
  const switchTo = async (desktop: Desktop) => {
    setBusy(true);
    setProblem("");
    try {
      await connection.switchTo(desktop.fingerprint);
      goHome();
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  const remove = (desktop: Desktop) => {
    const isActive = desktop.fingerprint === activeFingerprint;
    const next = isActive ? nextComputer(connection.computers, desktop.fingerprint) : null;
    const body = isActive
      ? next
        ? `Hari switches to ${next.name}. To use ${desktop.name} again, pair with a new code from it.`
        : "You can pair again by scanning a new code. Your workspace choices will be remembered."
      : `To use ${desktop.name} again, pair with a new code from it.`;
    Alert.alert(`Remove ${desktop.name}?`, body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          setBusy(true);
          void connection
            .forget(desktop.fingerprint)
            .then(() => {
              if (isActive) goHome();
            })
            .catch((reason: unknown) => Alert.alert("Could not remove the computer", String(reason)))
            .finally(() => setBusy(false));
        },
      },
    ]);
  };

  const menuActions: MenuAction[] = menuFor
    ? [
        ...(menuFor.fingerprint === activeFingerprint
          ? []
          : [{ label: "Use this computer", icon: "computer" as const, onPress: () => void switchTo(menuFor) }]),
        {
          label: "Remove from this phone",
          icon: "trash" as const,
          destructive: true,
          onPress: () => remove(menuFor),
        },
      ]
    : [];
  const error = problem || (pairFailed ? connection.error : null);

  return (
    <SettingsPage>
      <View style={styles.card}>
        {connection.computers.map((desktop, index) => {
          const isActive = desktop.fingerprint === activeFingerprint;
          const offline = isActive && !connection.connected;
          return (
            <Fragment key={desktop.fingerprint}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <SettingsRow
                icon={offline ? "computerOff" : "computer"}
                label={desktop.name}
                value={isActive ? (offline ? "In use · not reachable" : "In use") : undefined}
                onPress={disabled ? undefined : () => setMenuFor(desktop)}
              />
            </Fragment>
          );
        })}
      </View>
      <Text style={styles.note}>
        Hari works with one computer at a time. Sessions, Share and notifications follow the one in
        use; shares waiting for another go when you switch back to it.
      </Text>

      <Text style={styles.heading}>Add a computer</Text>
      <View style={styles.card}>
        <SettingsRow
          icon="camera"
          label="Scan pairing code"
          showChevron={false}
          onPress={disabled ? undefined : () => void scan()}
        />
        <View style={styles.divider} />
        <SettingsRow
          icon="openLink"
          label="Paste pairing link"
          showChevron={false}
          onPress={disabled ? undefined : () => setPasting(true)}
        />
      </View>
      <Text style={styles.note}>
        On the other computer, open MonoCode Settings → Connections and choose Pair phone.
      </Text>
      {disabled ? <ActivityIndicator color={colors.content} style={styles.working} /> : null}
      {error && !disabled ? <Text style={styles.error}>{error}</Text> : null}

      <ChoiceSheet
        open={menuFor !== null}
        title={menuFor?.name ?? ""}
        sections={[menuActions]}
        onClose={() => setMenuFor(null)}
      />
      <PairingLinkSheet
        isPresented={pasting}
        onDismiss={() => setPasting(false)}
        onConnect={(link) => {
          setPasting(false);
          void pairWith(link);
        }}
      />
      <PairingScanner
        open={scanning}
        onClose={() => setScanning(false)}
        onScanned={(data) => {
          setScanning(false);
          void pairWith(data);
        }}
      />
    </SettingsPage>
  );
}

const useStyles = themedStyles((colors) => ({
  heading: {
    color: colors.muted,
    fontSize: 15,
    marginTop: 24,
    marginBottom: 8,
    marginLeft: 16,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    borderCurve: "continuous",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 40,
    backgroundColor: colors.stroke,
  },
  note: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    marginHorizontal: 16,
  },
  working: { marginTop: 16 },
  error: {
    color: colors.deletions,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 16,
    marginHorizontal: 16,
  },
}));
