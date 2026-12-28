import * as Notifications from "expo-notifications";
import { router, useLocalSearchParams, useNavigationContainerRef } from "expo-router";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Alert, AppState, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { AccentSwitch } from "@/ui/AccentSwitch";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { MONOS_ENABLED } from "@/features/connection/selection";
import { useNotificationsBlocked } from "@/features/notifications/SessionNotifications";
import { useAppearancePreference } from "@/features/settings/appearance";
import { accessMode } from "@/features/models/access";
import {
  useDefaultModel,
  useDefaultRuntimeMode,
} from "@/features/settings/defaultModel";
import {
  NOTIFICATION_CATEGORIES,
  useNotificationPreferences,
  type NotificationCategory,
} from "@/features/settings/notifications";
import { useOpenSessionAfterStarting } from "@/features/settings/newSessions";
import { useLivePreferences } from "@/features/settings/liveUpdates";
import { useFeedPreferences } from "@/features/settings/notificationFeed";
import {
  canQuit,
  liveAvailable,
  livePromotable,
  openBatterySettings,
  openPromotedSettings,
  phoneFiles,
  phoneNotices,
  phoneUsage,
  quitHari,
  useAllFilesAllowed,
  usePromotedAllowed,
} from "@/features/liveUpdates/nativeLive";
import { usePhoneNoticePreferences } from "@/features/phoneNotifications/preferences";
import { usePhoneUsageEnabled } from "@/features/phoneUsage/preferences";
import { useHaptics } from "@/features/settings/haptics";
import { useChangeLayout } from "@/features/settings/monoOnly";
import {
  RECENT_COUNTS,
  useAppLayout,
  useRecentCount,
  useRecentHidden,
  useTabBarStyle,
  type AppLayout,
  type TabBarStyle,
} from "@/features/settings/appLayout";
import { SegmentedSwitch } from "@/ui/SegmentedSwitch";
import { SettingsPage, SettingsRow } from "@/features/settings/SettingsUI";
import {
  COUNTDOWN_SECOND_CHOICES,
  IDLE_MINUTE_CHOICES,
  formatShort,
  sendIdleHibernate,
  useIdleHibernate,
  type IdleHibernateChange,
} from "@/features/pc/idleHibernate";
import { SHARE_LIMITS } from "@/features/share/shareModel";
import { useShareLimit } from "@/features/share/shareStore";
import { syncShareLimit } from "@/features/share/shareTransfers";
import { confirmDeleteAllShares } from "@/features/share/confirmDeleteAll";
import { ChoiceSheet } from "@/ui/ChoiceMenu";
import { HariUpdateRows } from "@/features/updates/HariUpdateCard";
import { updatesSupported } from "@/features/updates/useHariUpdate";
import { projectForRoute } from "@/features/workspace/routing";
import { useWorkspace } from "@/features/workspace/WorkspaceProvider";
import { Icon, type IconName } from "@/ui/Icon";
import { lookLabel, radii, themedStyles, useColors, useLook } from "@/ui/theme";

const CATEGORY_ICONS: Record<NotificationCategory, IconName> = {
  agentInput: "lock",
  agentFinished: "check",
  monoMessages: "chat",
};

// Fork (Hari, L-412): the layout choice. Unselected segments show only their icon.
const LAYOUT_SEGMENTS: { value: AppLayout; label: string; icon: ReactNode }[] = [
  { value: "classic", label: "Classic", icon: <Icon name="sidebar" size={18} /> },
  { value: "tabs", label: "Tabs", icon: <Icon name="layers" size={18} /> },
  { value: "monos", label: "Monos only", icon: <Icon name="chat" size={18} /> },
];
const LAYOUT_NOTES: Record<AppLayout, string> = {
  classic: "Projects and Monos in the side menu.",
  tabs: "Share, Computer, Sessions, Recent and More as tabs at the bottom.",
  monos: "A list of your Monos and their chats, with no sidebar or projects.",
};
const TAB_BAR_SEGMENTS: { value: TabBarStyle; label: string; icon: ReactNode }[] = [
  { value: "floating", label: "Floating", icon: <Icon name="layers" size={18} /> },
  { value: "fixed", label: "Fixed", icon: <Icon name="minus" size={18} /> },
];

export default function SettingsScreen() {
  const colors = useColors();
  const styles = useStyles();
  // The project open under settings, whose chat background it sets.
  const { projectId } = useLocalSearchParams<{ projectId?: string }>();
  const project = projectForRoute(useWorkspace().projects, projectId);
  const [appearance] = useAppearancePreference();
  const theme = lookLabel(useLook());
  const defaultModel = useDefaultModel();
  const defaultAccess = useDefaultRuntimeMode();
  const notifications = useNotificationPreferences();
  const [openAfterStarting, setOpenAfterStarting] = useOpenSessionAfterStarting();
  const blocked = useNotificationsBlocked();
  const [layout] = useAppLayout();
  const [tabBarStyle, setTabBarStyle] = useTabBarStyle();
  const [haptics, setHaptics] = useHaptics();
  const navigation = useNavigationContainerRef();
  const switchLayout = useChangeLayout();
  // The layouts go about the app differently, so settings closes, and the
  // app starts again from the top in the new one under the loading cover:
  // the list of Monos, or back where the user last was.
  // The switch shows the pick at once, as the sheet slides away with it.
  const [picked, setPicked] = useState<AppLayout | null>(null);
  const changeLayout = (next: AppLayout) => {
    setPicked(next);
    switchLayout(next, {
      close: () => router.back(),
      reset: () => navigation.reset({ index: 0, routes: [{ name: "index" }] }),
    });
  };
  // Both pages act on the project open under settings.
  const params = project ? { projectId: project.id } : {};
  const connection = useConnection();
  const selected = connection.selection;
  const disconnect = () =>
    Alert.alert(
      "Disconnect desktop?",
      "You can pair again by scanning a new code. Your workspace choices will be remembered.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: () => {
            void connection
              .disconnect()
              .then(() => router.replace("/"))
              .catch((reason) =>
                Alert.alert("Could not disconnect", String(reason)),
              );
          },
        },
      ],
    );
  return (
    <SettingsPage>
      {/* Fork (Hari, L-480): opens the paired computers, to switch or add one. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Computers: ${connection.pairing?.desktop.name ?? "none"}`}
        onPress={() => router.push("/settings/computers")}
        style={({ pressed }) => [styles.desktop, pressed && { opacity: 0.7 }]}
      >
        <Icon
          name={connection.connected ? "computer" : "computerOff"}
          size={22}
          color={connection.connected ? colors.content : colors.muted}
        />
        <View style={styles.desktopText}>
          <Text style={styles.desktopName} numberOfLines={1}>
            {connection.pairing?.desktop.name}
          </Text>
          <Text style={styles.desktopStatus}>
            {connection.connected
              ? "Connected to desktop"
              : "Desktop unavailable. Your saved workspace stays here."}
            {connection.computers.length > 1
              ? ` · ${connection.computers.length} computers`
              : ""}
          </Text>
        </View>
        <Icon name="chevronRight" size={18} color={colors.muted} />
      </Pressable>

      <Text style={styles.heading}>Notifications</Text>
      <View style={styles.card}>
        {NOTIFICATION_CATEGORIES.map((category, index) => (
          <Fragment key={category.id}>
            {index > 0 ? <View style={styles.divider} /> : null}
            <SettingsRow
              icon={CATEGORY_ICONS[category.id]}
              label={category.label}
              onPress={() =>
                notifications.setEnabled(
                  category.id,
                  !notifications.enabled(category.id),
                )
              }
              accessory={
                <AccentSwitch
                  value={notifications.enabled(category.id)}
                  onValueChange={(on) =>
                    notifications.setEnabled(category.id, on)
                  }
                />
              }
            />
          </Fragment>
        ))}
      </View>
      {blocked ? (
        <Text style={styles.note} onPress={() => void Linking.openSettings()}>
          Notifications are off for this app in system settings.{" "}
          <Text style={{ color: colors.accent }}>Open Settings</Text>
        </Text>
      ) : null}

      <FeedSettings />

      {liveAvailable ? <LiveUpdateSettings /> : null}

      <ComputerSettings />

      {hasShareSettings ? <ShareSettings /> : null}
      <ShareHistorySettings heading={!hasShareSettings} showLimit={Boolean(connection.catalog.shareLimit)} />

      <Text style={styles.heading}>Preferences</Text>
      <View style={styles.card}>
        <SettingsRow
          icon="appearance"
          label="Appearance"
          value={appearance === "system" ? theme : `${theme}, ${appearance}`}
          onPress={() =>
            router.push({ pathname: "/settings/appearance", params })
          }
        />
        <View style={styles.divider} />
        <SettingsRow
          icon="robot"
          label="Providers"
          value={defaultModel?.name ?? "Desktop default"}
          onPress={() =>
            router.push({ pathname: "/settings/providers", params })
          }
        />
        <View style={styles.divider} />
        <SettingsRow
          icon="lock"
          label="Permissions"
          value={
            defaultAccess ? accessMode(defaultAccess).label : "Desktop default"
          }
          onPress={() =>
            router.push({ pathname: "/settings/permissions", params })
          }
        />
        <View style={styles.divider} />
        {/* Fork (Hari, L-578): the one online connection features sync through. */}
        <SettingsRow
          icon="refresh"
          label="Online sync"
          onPress={() => router.push("/settings/sync")}
        />
      </View>

      <Text style={styles.heading}>New sessions</Text>
      <View style={styles.card}>
        <SettingsRow
          icon="chat"
          label="Open after starting"
          onPress={() => setOpenAfterStarting(!openAfterStarting)}
          accessory={
            <AccentSwitch
              accessibilityLabel="Open sessions after starting"
              value={openAfterStarting}
              onValueChange={setOpenAfterStarting}
            />
          }
        />
      </View>
      <Text style={styles.note}>
        Turn off to stay on the new session screen and start more sessions.
      </Text>

      {/* Fork (Hari, L-288): tap feedback on or off. */}
      <Text style={styles.heading}>Feel</Text>
      <View style={styles.card}>
        <SettingsRow
          icon="phone"
          label="Haptics"
          onPress={() => setHaptics(!haptics)}
          accessory={
            <AccentSwitch
              accessibilityLabel="Haptics"
              value={haptics}
              onValueChange={setHaptics}
            />
          }
        />
      </View>
      <Text style={styles.note}>Vibrate lightly when you tap buttons and switches.</Text>

      <Text style={styles.heading}>Layout</Text>
      <View style={styles.switchRow}>
        <SegmentedSwitch<AppLayout>
          value={picked ?? layout}
          onChange={changeLayout}
          segments={LAYOUT_SEGMENTS.filter((segment) => MONOS_ENABLED || segment.value !== "monos")}
        />
      </View>
      <Text style={styles.note}>{LAYOUT_NOTES[picked ?? layout]}</Text>
      {(picked ?? layout) === "tabs" ? (
        <>
          <Text style={styles.heading}>Tab bar</Text>
          <View style={styles.switchRow}>
            <SegmentedSwitch<TabBarStyle>
              value={tabBarStyle}
              onChange={setTabBarStyle}
              segments={TAB_BAR_SEGMENTS}
            />
          </View>
          <RecentCountRow />
          <RecentHiddenRow />
        </>
      ) : null}

      <Text style={styles.heading}>Workspace</Text>
      <View style={styles.card}>
        <SettingsRow
          icon="folder"
          label={MONOS_ENABLED ? "Projects and monos" : "Projects"}
          value={String(
            (selected?.projectIds.length ?? 0) +
              (MONOS_ENABLED ? (selected?.monoIds.length ?? 0) : 0),
          )}
          onPress={() => router.push("/settings/workspace")}
        />
        <View style={styles.divider} />
        <SettingsRow
          icon="computer"
          label="Reconnect"
          showChevron={false}
          onPress={() => void connection.refresh()}
        />
      </View>

      {updatesSupported ? (
        <>
          <Text style={styles.heading}>Updates</Text>
          <View style={styles.card}>
            <HariUpdateRows divider={<View style={styles.divider} />} />
          </View>
        </>
      ) : null}

      <View style={[styles.card, styles.lastCard]}>
        <SettingsRow
          icon="computerOff"
          label="Disconnect desktop"
          showChevron={false}
          destructive
          onPress={disconnect}
        />
      </View>

      {/* Fork (Hari, L-313): Android keeps Hari running for its always-on
          notification; this closes it until it's opened again. */}
      {canQuit ? (
        <>
          <View style={[styles.card, styles.lastCard]}>
            <SettingsRow
              icon="power"
              label="Quit Hari"
              showChevron={false}
              onPress={quitHari}
            />
          </View>
          <Text style={styles.note}>
            Closes Hari and its always-on notification. Opening Hari turns them back on.
          </Text>
        </>
      ) : null}

      {connection.error ? (
        <Text style={styles.error}>{connection.error}</Text>
      ) : null}
    </SettingsPage>
  );
}

/**
 * Fork (Hari, L-275): the desktop bell's history. Its screen, what else gets
 * posted, and (Android) the quiet service that checks with Hari out of view.
 */
function FeedSettings() {
  const colors = useColors();
  const styles = useStyles();
  const [feed, setFeed] = useFeedPreferences();
  const toggle = (
    icon: IconName,
    label: string,
    name: "automations" | "seenOnDesktop" | "watch",
  ) => (
    <SettingsRow
      icon={icon}
      label={label}
      onPress={() => setFeed({ [name]: !feed[name] })}
      accessory={
        <AccentSwitch
          accessibilityLabel={label}
          value={feed[name]}
          onValueChange={(on) => setFeed({ [name]: on })}
        />
      }
    />
  );
  return (
    <>
      <View style={[styles.card, styles.feedCard]}>
        <SettingsRow
          icon="inbox"
          label="All notifications"
          onPress={() => router.push("/notifications")}
        />
        <View style={styles.divider} />
        {toggle("automation", "Automations", "automations")}
        <View style={styles.divider} />
        {toggle("computer", "Also chats open on the computer", "seenOnDesktop")}
        {liveAvailable ? (
          <>
            <View style={styles.divider} />
            {toggle("notifications", "Keep watching in the background", "watch")}
          </>
        ) : null}
      </View>
      {liveAvailable ? (
        <Text style={styles.note} onPress={() => void openBatterySettings()}>
          {feed.watch
            ? "Hari checks your computer every 15 seconds while it’s closed, with a quiet notification at the bottom of the panel. It stops when your computer can’t be reached for 2 minutes, and starts again when you open Hari. For this to last, set Battery to No restrictions and turn on Autostart. "
            : "Notifications from your computer arrive only while Hari is open. "}
          <Text style={{ color: colors.accent }}>Open app settings</Text>
        </Text>
      ) : null}
    </>
  );
}

/**
 * Fork (Hari, L-296, L-297): Command Code usage, and whether the computer
 * may browse this phone's files (Android's All files access).
 */
function ComputerSettings() {
  const styles = useStyles();
  const allFiles = useAllFilesAllowed();
  return (
    <>
      <Text style={styles.heading}>Computer</Text>
      <View style={styles.card}>
        <SettingsRow icon="metrics" label="Usage" onPress={() => router.push("/settings/usage")} />
        {phoneFiles ? (
          <>
            <View style={styles.divider} />
            <SettingsRow
              icon="folder"
              label="Phone files on the computer"
              value={allFiles ? "On" : "Off"}
              onPress={() => void phoneFiles?.openSettings()}
            />
          </>
        ) : null}
      </View>
      {phoneFiles ? (
        <Text style={styles.note}>
          {allFiles
            ? "The computer can browse this phone's storage from Share and copy files to itself."
            : "Turn on All files access for Hari to browse this phone's storage from the computer's Share panel."}
        </Text>
      ) : null}
      <AutoHibernateSettings />
    </>
  );
}

/** Choices for a time sheet, plus the saved value when the computer set another. */
const timeChoices = (choices: readonly number[], saved: number): number[] =>
  choices.includes(saved) ? [...choices] : [...choices, saved].sort((a, b) => a - b);

/**
 * Fork (Hari, L-292, L-468): the computer's auto-hibernate switch and times,
 * the same ones as in MonoCode's Settings → General.
 */
function AutoHibernateSettings() {
  const styles = useStyles();
  const { command, connected } = useConnection();
  const state = useIdleHibernate();
  const [sheet, setSheet] = useState<"idle" | "countdown" | null>(null);

  useEffect(() => {
    if (!connected) return;
    sendIdleHibernate(command).catch(() => undefined); // Shown as "…" until the computer answers.
  }, [command, connected]);

  const send = (change: IdleHibernateChange) =>
    void sendIdleHibernate(command, change).catch((reason: unknown) =>
      Alert.alert("Couldn’t change it", reason instanceof Error ? reason.message : String(reason)),
    );
  const needsComputer = (open: () => void) =>
    connected && state ? open() : Alert.alert("Connect first", "Auto-hibernate is set on your computer.");

  return (
    <>
      <View style={[styles.card, { marginTop: 12 }]}>
        <SettingsRow
          icon="sleep"
          label="Auto-hibernate"
          onPress={() => needsComputer(() => send({ on: !state?.on }))}
          accessory={
            <AccentSwitch
              accessibilityLabel="Auto-hibernate"
              value={state?.on === true}
              disabled={!connected || !state}
              onValueChange={(on) => send({ on })}
            />
          }
        />
        {state?.on ? (
          <>
            <View style={styles.divider} />
            <SettingsRow
              icon="clock"
              label="Idle time"
              value={formatShort(state.idleMinutes * 60)}
              onPress={() => needsComputer(() => setSheet("idle"))}
            />
            <View style={styles.divider} />
            <SettingsRow
              icon="timer"
              label="Countdown"
              value={formatShort(state.countdownSeconds)}
              onPress={() => needsComputer(() => setSheet("countdown"))}
            />
          </>
        ) : null}
      </View>
      <Text style={styles.note}>
        Hibernates the computer once no chat is working and its keyboard and mouse haven’t been touched for the idle
        time. A countdown shows on the computer and here first; Stop starts the wait over. It stays on after hibernating.
      </Text>
      <ChoiceSheet
        open={sheet !== null}
        title={sheet === "countdown" ? "Countdown" : "Idle time"}
        sections={[
          sheet === "countdown"
            ? timeChoices(COUNTDOWN_SECOND_CHOICES, state?.countdownSeconds ?? 60).map((value) => ({
                label: formatShort(value),
                selected: value === state?.countdownSeconds,
                onPress: () => send({ countdownSeconds: value }),
              }))
            : timeChoices(IDLE_MINUTE_CHOICES, state?.idleMinutes ?? 10).map((value) => ({
                label: formatShort(value * 60),
                selected: value === state?.idleMinutes,
                onPress: () => send({ idleMinutes: value }),
              })),
        ]}
        onClose={() => setSheet(null)}
      />
    </>
  );
}

/**
 * Fork (Hari, L-356): how many Share messages to keep, on both sides (pinned
 * and saved aside). Set on the computer, which trims both.
 */
function ShareHistorySettings({ heading, showLimit }: { heading: boolean; showLimit: boolean }) {
  const styles = useStyles();
  const { command, connected } = useConnection();
  const limit = useShareLimit();
  const [open, setOpen] = useState(false);
  const pick = (next: number) =>
    void syncShareLimit(command, next).catch((reason: unknown) =>
      Alert.alert("Couldn’t change it", reason instanceof Error ? reason.message : String(reason)),
    );
  return (
    <>
      {heading ? <Text style={styles.heading}>Share</Text> : null}
      <View style={[styles.card, heading ? null : { marginTop: 8 }]}>
        {showLimit ? (
          <SettingsRow
            icon="share"
            label="Keep messages"
            value={String(limit)}
            onPress={() =>
              connected ? setOpen(true) : Alert.alert("Connect first", "The limit is set on your computer.")
            }
          />
        ) : null}
        {showLimit ? <View style={styles.divider} /> : null}
        {/* Fork (Hari, L-415): moved here from the Share tab's toolbar. */}
        <SettingsRow
          icon="trash"
          label="Delete all messages"
          destructive
          showChevron={false}
          onPress={confirmDeleteAllShares}
        />
      </View>
      <Text style={styles.note}>
        {showLimit ? `The last ${limit} messages stay on this phone and your computer. ` : ""}
        Pinned and saved messages don’t count, and Delete all keeps them.
      </Text>
      <ChoiceSheet
        open={open}
        title="Keep messages"
        sections={[SHARE_LIMITS.map((value) => ({ label: String(value), selected: value === limit, onPress: () => pick(value) }))]}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/** Fork (Hari, L-427): how many sessions the Recent tab lists. */
function RecentCountRow() {
  const styles = useStyles();
  const [count, setCount] = useRecentCount();
  const [open, setOpen] = useState(false);
  return (
    <>
      <View style={[styles.card, { marginTop: 12 }]}>
        <SettingsRow icon="recent" label="Recent tab shows" value={String(count)} onPress={() => setOpen(true)} />
      </View>
      <Text style={styles.note}>The most recent sessions and Monos. Any still working always show.</Text>
      <ChoiceSheet
        open={open}
        title="Recent tab shows"
        sections={[
          RECENT_COUNTS.map((value) => ({
            label: `${value} sessions`,
            selected: value === count,
            onPress: () => setCount(value),
          })),
        ]}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/**
 * Fork (Hari, L-479): projects (folders) kept off the Recent tab, like a
 * scratch or CLI folder, so other sessions show in their places. Each pick
 * hides or shows one project. A long-press on a Recent row hides one too.
 */
function RecentHiddenRow() {
  const styles = useStyles();
  const { projects } = useWorkspace();
  const [hidden, setHidden] = useRecentHidden();
  const [open, setOpen] = useState(false);
  const hiddenNames = projects.filter((project) => hidden.includes(project.id)).map((project) => project.name);
  return (
    <>
      <View style={[styles.card, { marginTop: 12 }]}>
        <SettingsRow
          icon="hide"
          label="Hidden from Recent"
          value={hiddenNames.length ? String(hiddenNames.length) : "None"}
          onPress={() => setOpen(true)}
        />
      </View>
      <Text style={styles.note}>
        {hiddenNames.length
          ? `${hiddenNames.join(", ")}. Still in Sessions, and shown here when one needs you.`
          : "Hide projects you don't want in Recent. They stay in Sessions."}
      </Text>
      <ChoiceSheet
        open={open}
        title="Hidden from Recent"
        sections={[
          [...projects]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((project) => {
              const isHidden = hidden.includes(project.id);
              return {
                label: project.name,
                icon: "folder" as const,
                selected: isHidden,
                onPress: () => setHidden(project.id, !isHidden),
              };
            }),
        ]}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/** Fork (Hari, L-325, L-398): what this phone shares with the computer besides messages. */
const hasShareSettings = phoneNotices !== null || phoneUsage !== null;

/**
 * Fork (Hari, L-408): Share settings. The Share bubble (L-321) is gone; the
 * Control Center tile and the Send to computer shortcut send the clipboard.
 */
function ShareSettings() {
  const styles = useStyles();
  const [phoneNoticePreferences] = usePhoneNoticePreferences();
  const [usageOn, setUsageOn] = usePhoneUsageEnabled();
  const [usageAllowed, setUsageAllowed] = useState(() => phoneUsage?.allowed() ?? false);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setUsageAllowed(phoneUsage?.allowed() ?? false);
    });
    return () => subscription.remove();
  }, []);
  const turnUsage = (on: boolean) => {
    setUsageOn(on);
    if (on && !usageAllowed) phoneUsage?.openSettings();
  };
  return (
    <>
      <Text style={styles.heading}>Share</Text>
      <View style={styles.card}>
        {/* Fork (Hari, L-325): this phone's notifications in the computer's Share. */}
        {phoneNotices ? (
          <>
            <SettingsRow
              icon="notifications"
              label="Notifications on computer"
              value={phoneNoticePreferences.enabled ? "On" : "Off"}
              onPress={() => router.push("/settings/phone-notifications")}
            />
          </>
        ) : null}
        {/* Fork (Hari, L-398): screen time on the computer's Activity page. */}
        {phoneUsage ? (
          <>
            {phoneNotices ? <View style={styles.divider} /> : null}
            <SettingsRow
              icon="phone"
              label="Share screen time with PC"
              onPress={() => turnUsage(!usageOn)}
              accessory={
                <AccentSwitch
                  accessibilityLabel="Share screen time with PC"
                  value={usageOn}
                  onValueChange={turnUsage}
                />
              }
            />
            {usageOn && !usageAllowed ? (
              <SettingsRow
                label="Usage access is off. Turn it on"
                onPress={() => phoneUsage?.openSettings()}
              />
            ) : null}
          </>
        ) : null}
      </View>
      <Text style={styles.note}>
        To send what you copied, add Hari&apos;s Send to computer tile to Control Center, or
        use its Send to computer shortcut (hold Hari&apos;s icon).
      </Text>
    </>
  );
}

/**
 * Fork (Hari, L-239): running sessions in the status bar, the Super Island
 * and on the lock screen. Off until turned on.
 */
function LiveUpdateSettings() {
  const colors = useColors();
  const styles = useStyles();
  const [{ enabled, mode }, setLive] = useLivePreferences();
  const allowed = usePromotedAllowed();
  const each = mode === "each";
  // The cards are notifications: ask for them as the switch turns on.
  const turn = (on: boolean) => {
    setLive({ enabled: on });
    if (on) void Notifications.requestPermissionsAsync().catch(() => {});
  };
  return (
    <>
      <Text style={styles.heading}>Live Updates</Text>
      <View style={styles.card}>
        <SettingsRow
          icon="automation"
          label="Show running sessions"
          onPress={() => turn(!enabled)}
          accessory={
            <AccentSwitch
              accessibilityLabel="Show running sessions as a Live Update"
              value={enabled}
              onValueChange={turn}
            />
          }
        />
        {enabled ? (
          <>
            <View style={styles.divider} />
            <SettingsRow
              icon="layers"
              label="One card per session"
              onPress={() => setLive({ mode: each ? "combined" : "each" })}
              accessory={
                <AccentSwitch
                  accessibilityLabel="One card per session"
                  value={each}
                  onValueChange={(on) => setLive({ mode: on ? "each" : "combined" })}
                />
              }
            />
          </>
        ) : null}
      </View>
      <Text style={styles.note}>
        {livePromotable
          ? "Your sessions in the status bar, the island and on the lock screen while they run. Stop, Approve and Deny ask you to unlock first."
          : "Your sessions as a pinned notification while they run. Stop, Approve and Deny ask you to unlock first."}
        {enabled && !each ? " Several sessions share one card; turn on One card per session for a Stop button on each." : ""}
      </Text>
      {enabled && livePromotable && !allowed ? (
        <Text style={styles.note} onPress={() => void openPromotedSettings()}>
          Live Updates are off for Hari in Android settings.{" "}
          <Text style={{ color: colors.accent }}>Turn on</Text>
        </Text>
      ) : null}
      {enabled ? (
        <Text style={styles.note} onPress={() => void openBatterySettings()}>
          To keep them current with the phone locked, set Battery to No
          restrictions and turn on Autostart.{" "}
          <Text style={{ color: colors.accent }}>Open app settings</Text>
        </Text>
      ) : null}
    </>
  );
}

const useStyles = themedStyles((colors) => ({
  desktop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stroke,
    backgroundColor: colors.surface,
  },
  desktopText: {
    flex: 1,
    gap: 2,
  },
  desktopName: {
    color: colors.content,
    fontSize: 17,
    fontWeight: "600",
  },
  desktopStatus: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  // Grouped as iOS settings are: a muted heading over a rounded card.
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
  // Inset to the rows' labels, past their icons.
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 40,
    backgroundColor: colors.stroke,
  },
  switchRow: { marginHorizontal: 16, alignItems: "flex-start" },
  note: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    marginHorizontal: 16,
  },
  lastCard: {
    marginTop: 24,
  },
  // Fork (L-275): a second group under the categories.
  feedCard: {
    marginTop: 12,
  },
  error: {
    color: colors.deletions,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 16,
  },
}));
