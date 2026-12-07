import { UsageLimitCard } from "@/features/sessions/UsageLimitCard";
import { QueueStrip } from "@/features/sessions/QueueStrip";
import {
  Redirect,
  router,
  Stack,
  useIsFocused,
  useLocalSearchParams,
} from "expo-router";
import * as Haptics from "@/ui/haptics";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Text } from "react-native";
import { ConnectionNotice } from "@/features/connection/ConnectionNotice";
import { hasNativeTranscript } from "@/features/connection/nativeLink";

import { PixelMascot } from "@/features/mascots/PixelMascot";
import { useSakhaModel } from "@/features/models/useSakhaModel";
import { useBackSwipe, useDrawerActions, useDrawerSwipe } from "@/ui/ScenePager";
import { Timed } from "@/ui/Timed";
import { useConnection, useSakhaTools } from "@/features/connection/ConnectionProvider";
import { rememberPlace } from "@/features/workspace/lastPlace";
import { markSakhaSeen, markSakhaUnread } from "@/features/workspace/sakhaSeen";
import { Composer } from "@/features/sessions/Composer";
import { SakhaChoose, SakhaMessageActions } from "@/features/sessions/SakhaCards";
import { SakhaMenu } from "@/features/sessions/SakhaMenu";
import { useSakhaAccent } from "@/features/workspace/sakhaAccent";
import { AccentOverride, ACCENTS, mix, themedStyles, useAccent, useScheme } from "@/ui/theme";
import { LiquidView } from "@/ui/LiquidView";
import { useNativeHeaderHeight } from "@/ui/useNativeHeaderHeight";
import type { Sakha } from "@/features/workspace/types";
import { QuestionCard } from "@/features/sessions/QuestionCard";
import { EmptySession } from "@/features/sessions/EmptySession";
import {
  HEADER_HEIGHT,
  SessionContent,
  SessionFrame,
  SessionScreen,
} from "@/features/sessions/SessionScreen";
import { useSakhaOnlyLayout } from "@/features/settings/sakhaOnly";
import { useAppLayout } from "@/features/settings/appLayout";
import { Transcript } from "@/features/sessions/Transcript";
import { TranscriptConversation } from "@/features/sessions/transcriptConversation";
import { NativeTranscript } from "@/features/sessions/NativeTranscript";
import type { TranscriptAgent } from "@/features/sessions/TranscriptTurn";
import { ReplyToolsProvider } from "@/features/tools/ReplyTools";
import {
  sakhaConversationId,
  useConversation,
  useConversationTurns,
  useWorkspace,
} from "@/features/workspace/WorkspaceProvider";

// A sakha has one long-lived conversation, so its screen is that conversation.
// Sakhas only, it is pushed over the list as a session is over its project:
// under the stack's native header, with back on the left and its ⋯ on the
// right as native items, and a frame of its own for its composer, so the
// whole screen slides in and out with the push.
// Fork (Hari, L-421): the Tabs layout pushes a Sakha over the tabs as Sakhas
// only does, under the native header; it used to draw the drawer's own
// screen there, which ran under the header and showed the route's name.
export default function SakhaRoute() {
  const [sakhaOnly] = useSakhaOnlyLayout();
  const [layout] = useAppLayout();
  if (sakhaOnly) return <PushedSakha ownColour />;
  if (layout === "tabs") return <PushedSakha ownColour={false} />;
  return <SakhaScreen sakhaOnly={false} ownColour={false} />;
}

function PushedSakha({ ownColour }: { ownColour: boolean }) {
  const headerHeight = useNativeHeaderHeight();
  return (
    <SessionFrame nativeHeaderHeight={headerHeight}>
      <SakhaScreen sakhaOnly ownColour={ownColour} />
    </SessionFrame>
  );
}

/** `sakhaOnly`: pushed over a list, with the stack's header and back.
 *  `ownColour`: drawn in the Sakha's colour when none is picked (Sakhas only). */
function SakhaScreen({ sakhaOnly, ownColour }: { sakhaOnly: boolean; ownColour: boolean }) {
  const { sakhaId } = useLocalSearchParams<{ sakhaId: string }>();
  const { sakhas, sendMessage, stop } = useWorkspace();
  useDrawerSwipe(!sakhaOnly);
  // Fork (Hari, L-421): pushed on Android, where the stack has no swipe back
  // of its own, a swipe right goes back, as a session's does (L-328).
  useBackSwipe(() => {
    if (router.canGoBack()) router.back();
  }, sakhaOnly && Platform.OS === "android");
  const sakha = sakhas.find((m) => m.id === sakhaId);
  const conversationId = sakha ? sakhaConversationId(sakha.id) : null;
  const conversation = useConversation(conversationId);
  // Where the app opens next time.
  const { command, refresh } = useConnection();
  // The older desktop app has no profile, reset or delete for a Sakha.
  const tools = useSakhaTools();
  const desktop = useConnection().pairing?.desktop.fingerprint;
  const placeId = sakha?.id;
  useEffect(() => {
    if (placeId) rememberPlace(desktop, { kind: "sakha", id: placeId });
  }, [desktop, placeId]);
  // Its replies are seen as they arrive while its chat is in front, unless
  // it was just marked unread: that holds until the chat is left.
  const focused = useIsFocused();
  const keptUnread = useRef(false);
  useEffect(() => {
    if (!focused) keptUnread.current = false;
    else if (sakha && !keptUnread.current) markSakhaSeen(desktop, sakha);
  }, [focused, desktop, sakha]);
  // A Sakha's message being replied to, quoted over the next one sent.
  const [reply, setReply] = useState<string | null>(null);
  const drawer = useDrawerActions();
  const messageActions = useMemo(
    () => ({
      reply: setReply,
      // As Messages: the chat reads as new again, and the list comes up.
      markUnread: () => {
        if (!sakha) return;
        keptUnread.current = true;
        markSakhaUnread(desktop, sakha);
        // Sakhas only, the list is the one back.
        if (sakhaOnly) router.back();
        else drawer.open();
      },
    }),
    [desktop, sakha, drawer, sakhaOnly],
  );
  // Stable, so the memoized turns keep their rows across polls.
  const name = sakha?.name ?? "";
  const mascot = sakha?.mascot ?? "";
  const color = sakha?.color ?? "";
  const agent = useMemo(() => ({ name, mascot, color }), [name, mascot, color]);
  const { model, harness, effort } = useSakhaModel(sakha);
  // The colour picked for this Sakha's chat, over the app's accent.
  const sakhaAccent = useSakhaAccent(sakha?.id);
  const scheme = useScheme();
  // Sakhas only, a chat with no colour picked, here or for the app, is drawn
  // in the Sakha's own: as is in the dark, deepened in the light to hold its
  // contrast on the pale background.
  const appAccent = useAccent();
  const ownAccent =
    ownColour && appAccent === "default" && /^#[0-9a-f]{6}$/i.test(color)
      ? scheme === "light"
        ? mix(color, "#000000", 0.22)
        : color
      : null;
  const chatAccent = sakhaAccent === "theme" ? ownAccent : ACCENTS[sakhaAccent][scheme];
  const choose = useCallback(
    (text: string) => (conversationId ? sendMessage(conversationId, text) : Promise.resolve()),
    [conversationId, sendMessage],
  );
  // A reset or delete, then the catalog read again: a deleted Sakha's screen
  // leaves for the start once it's gone from there.
  const act = async (run: () => Promise<unknown>) => {
    try {
      await run();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refresh();
    } catch (reason) {
      Alert.alert("Couldn’t do that", reason instanceof Error ? reason.message : String(reason));
    }
  };
  if (!sakha || !conversationId) return <Redirect href="/" />;

  const openDetails = () =>
    router.push({ pathname: "/sakha-profile/[sakhaId]", params: { sakhaId: sakha.id } });
  // Both clear what can't come back, so each asks first, as the desktop does.
  const confirmReset = () =>
    Alert.alert(
      "Reset conversation?",
      `The chat with ${sakha.name} will be cleared. Its soul, memory and habits stay.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: () => void act(() => command("sakha.reset", { sakhaId: sakha.id })),
        },
      ],
    );
  const confirmDelete = () =>
    Alert.alert(
      `Delete ${sakha.name}?`,
      "Its scheduled habits stop. Sessions and notes it created stay saved.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void act(() => command("sakha.delete", { sakhaId: sakha.id })),
        },
      ],
    );
  const transcript = (
    <AccentOverride value={chatAccent}>
      <SakhaChoose value={choose}>
        <SakhaMessageActions value={messageActions}>
          {hasNativeTranscript
            ? <NativeTranscript key={sakha.id} conversationId={conversationId} agent={agent} />
            : <SakhaTranscript key={sakha.id} conversationId={conversationId} agent={agent} />}
        </SakhaMessageActions>
      </SakhaChoose>
    </AccentOverride>
  );

  return (
    <Timed id="sakha screen">
    <SessionScreen
      pill={{
        icon: <PixelMascot name={sakha.mascot} color={sakha.color} status={headerStatus(sakha)} size={28} />,
        label: sakha.name,
        // Its profile: the desktop's details, and its look to edit.
        onPress: tools
          ? () => router.push({ pathname: "/sakha-profile/[sakhaId]", params: { sakhaId: sakha.id } })
          : undefined,
      }}
      // Without them, settings on the right, as on a project.
      action={tools ? undefined : { icon: "settings", label: "Settings", onPress: () => router.push("/settings") }}
      // Its details, a fresh start or deleting it, from ⋯ on the right.
      trailing={
        tools ? (
          <SakhaMenu onDetails={openDetails} onReset={confirmReset} onDelete={confirmDelete} />
        ) : undefined
      }
      composer={
        <AccentOverride value={chatAccent}>
          {conversation.question ? (
            <QuestionCard conversationId={conversationId} prompt={conversation.question} />
          ) : null}
          {conversationId && conversation.usageLimit ? (
            <UsageLimitCard key={`usage:${conversationId}`} conversationId={conversationId} state={conversation.usageLimit} />
          ) : null}
          {conversationId && conversation.queue ? (
            <QueueStrip key={`queue:${conversationId}`} conversationId={conversationId} queue={conversation.queue} />
          ) : null}
          <Composer
            key={sakha.id}
            draftKey={`sakha:${sakha.id}`}
            // One line: the header names the Sakha, and its model lives in settings.
            active={focused}
            compact
            context=""
            branch=""
            model={model}
            effort={effort}
            harness={harness}
            onModelPress={() =>
              router.push({
                pathname: "/models",
                params: { projectId: "", sessionId: conversationId },
              })
            }
            busy={conversation.busy}
            onStop={() => stop(conversationId)}
            reply={reply}
            onClearReply={() => setReply(null)}
            onSend={(text, attachments) => {
              // A reply opens with the message it answers, quoted on one line,
              // so the Sakha reads it in context and the chat shows it above.
              const quoted = reply?.replace(/\s+/g, " ").trim();
              setReply(null);
              return sendMessage(
                conversationId,
                quoted ? `> ${quoted.length > 280 ? quoted.slice(0, 279) + "…" : quoted}\n\n${text}` : text,
                attachments,
              );
            }}
          />
        </AccentOverride>
      }
    >
      <ConnectionNotice error={conversation.error} updating={conversation.updating} />
      {sakhaOnly ? (
        <>
          {/* The stack's native header: back from the stack, the Sakha's
              pill for a title, and its ⋯ as a native menu. */}
          <Stack.Screen
            options={{
              headerTitle: () => (
                <SakhaTitle sakha={sakha} onPress={tools ? openDetails : undefined} />
              ),
            }}
          />
          <Stack.Toolbar placement="right">
            {tools ? (
              <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel="More">
                <Stack.Toolbar.MenuAction icon="info.circle" onPress={openDetails}>
                  View details
                </Stack.Toolbar.MenuAction>
                <Stack.Toolbar.MenuAction icon="arrow.counterclockwise" onPress={confirmReset}>
                  Reset conversation
                </Stack.Toolbar.MenuAction>
                <Stack.Toolbar.MenuAction icon="trash" destructive onPress={confirmDelete}>
                  Delete Sakha
                </Stack.Toolbar.MenuAction>
              </Stack.Toolbar.Menu>
            ) : (
              <Stack.Toolbar.Button
                icon="gearshape"
                accessibilityLabel="Settings"
                onPress={() => router.push("/settings")}
              />
            )}
          </Stack.Toolbar>
          <SessionContent>{transcript}</SessionContent>
        </>
      ) : (
        // A suggested reply it offers is sent as the user's message.
        transcript
      )}
    </SessionScreen>
    </Timed>
  );
}

/** A Sakha's header mascot holds still while it works: its chat shows that,
 *  beside the "Thinking…" line. The bulb still asks for you. */
function headerStatus(sakha: Sakha) {
  return sakha.status === "working" ? "idle" : sakha.status;
}

/** A pushed Sakha's title: its mascot and name in a glass pill, which opens
 *  its profile. */
function SakhaTitle({ sakha, onPress }: { sakha: Sakha; onPress?: () => void }) {
  const styles = useTitleStyles();
  return (
    <LiquidView
      borderRadius={HEADER_HEIGHT / 2}
      style={styles.frame}
      innerStyle={styles.pill}
      onPress={onPress}
      accessibilityLabel={onPress ? sakha.name : undefined}
      pressedScale={onPress ? 1.04 : undefined}
    >
      <PixelMascot name={sakha.mascot} color={sakha.color} status={headerStatus(sakha)} size={28} />
      <Text style={styles.label} numberOfLines={1}>
        {sakha.name}
      </Text>
    </LiquidView>
  );
}

const useTitleStyles = themedStyles((colors) => ({
  // Kept narrow so a long name truncates rather than spanning the header.
  frame: {
    maxWidth: 220,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: HEADER_HEIGHT,
    paddingLeft: 12,
    paddingRight: 18,
  },
  label: {
    flexShrink: 1,
    color: colors.content,
    fontSize: 17,
    fontWeight: "600",
  },
}));

/** The sakha's turns, read here so a streaming reply re-renders only the transcript. */
function SakhaTranscript({
  conversationId,
  agent,
}: {
  conversationId: string;
  agent: TranscriptAgent;
}) {
  const { turns, hasOlder, loadOlder } = useConversationTurns(conversationId);
  return turns.length > 0 ? (
    // Fork (Hari, L-236): replies can go to the desktop's Notes and Tasks.
    <ReplyToolsProvider>
      {/* Fork (Hari, L-268): for the thumbnails of images sent to the Sakha. */}
      <TranscriptConversation value={conversationId}>
        <Transcript turns={turns} agent={agent} hasOlder={hasOlder} loadOlder={loadOlder} />
      </TranscriptConversation>
    </ReplyToolsProvider>
  ) : (
    <EmptySession sakha={agent} />
  );
}
