import { DropUpMenu } from "@/ui/DropUpMenu";
import { Button, Host, HStack, Menu, Spacer } from "@expo/ui/swift-ui";
import { useNavigation } from "expo-router";
import { accessibilityLabel, contentShape, frame, shapes } from "@expo/ui/swift-ui/modifiers";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Keyboard, Linking, Platform, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type StyleProp, type TextStyle } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useKeyboardHandler } from "react-native-keyboard-controller";

import { PulsingDot, useOffline } from "@/features/connection/ConnectionNotice";
import type { Harness } from "@/features/workspace/types";
import { FileTypeIcon } from "@/features/files/FileTypeIcon";
import { openNativeFile } from "@/features/liveUpdates/nativeLive";
import { File } from "expo-file-system";
import { Icon, type IconName } from "@/ui/Icon";
import { showNotice } from "@/ui/notices";
import * as Haptics from "@/ui/haptics";
import { themedStyles, useColors, useScheme } from "@/ui/theme";

import {
  CameraDenied,
  isImage,
  MAX_ATTACHMENTS,
  merge,
  pickFiles,
  pickPhotos,
  pickProblem,
  sendProblem,
  settle,
  takePhoto,
  type Attachment,
  type Picked,
} from "./attachments";
import { holdLift, withLiftHeld } from "./liftHold";
import { readDraft, writeDraft } from "./drafts";
import { FullImageViewer } from "./MessageAttachments";
import { DictationBar } from "./DictationBar";
import { canDictate, insertDictation } from "./dictation";
import { TypingPostureFocus } from "./TypingPostureFocus";
import { ComposerGlass } from "./ComposerGlass";
import { ProviderLogo } from "./ProviderLogo";
import { COMPOSER_INPUT_ID } from "./SessionScreen";
import { publishReplyPicks } from "./replyPicks";
import { splitPicks, togglePick } from "./shared/replyChoices";

export const COMPOSER_PLACEHOLDER = "Plan, ask, build…";
/** Mid-turn the desktop steers with the message or queues it, as its setting says. */
const BUSY_PLACEHOLDER = "Send a follow-up…";
const OFFLINE_PLACEHOLDER = "Reconnecting to desktop…";
/** Fork (Hari, L-505): a chat that keeps messages until the computer is back. */
const QUEUE_PLACEHOLDER = "Sends when your computer reconnects…";

const BUTTON = 36;
/** Gap between the round buttons and the composer's edge. */
const EDGE = 7;
const COLLAPSED = BUTTON + EDGE * 2;
const RADIUS = COLLAPSED / 2;
/** Expanded layout: context row on top, buttons and model along the bottom. */
const TOP_ROW = 46;
/** The card's top edge above the field when there is no context to show. */
const TOP_BARE = 12;
/** The attachments' strip, under the context row as on the desktop. */
const THUMB = 48;
const STRIP = THUMB + 10;
/** The message being replied to, as an outlined pill above the field. */
const REPLY_ROW = 44;
const BOTTOM_ROW = BUTTON + EDGE * 2;
const INPUT_MIN = 64;
/** A compact field's least height once it has its own row: two lines. */
const INPUT_MIN_COMPACT = 60;
/** The field's greatest height on the smallest phones; taller ones get a share of the screen. */
const INPUT_MAX = 160;
/** Fork (Hari, L-503): the share of the screen a long draft may fill, as on the desktop. */
const INPUT_MAX_SHARE = 0.3;
/**
 * Fork (Hari, L-511): while the keyboard is up the card gives the chat above
 * it room to scroll and read. The field stops at this smaller share of the
 * screen (its words scroll inside it), the attachments tuck into a small
 * stack on the bottom row, and a context row that only informs folds away.
 */
const TYPING_INPUT_SHARE = 0.16;
const STACK_THUMB = 28;
const STACK_OVERLAP = 10;
/** Thumbnails in the stack; past this the last one is a "+N". */
const STACK_SHOWN = 3;
/** Kept beside the model for the stack: its widest, and a gap. */
const STACK_ROOM = STACK_THUMB + (STACK_SHOWN - 1) * (STACK_THUMB - STACK_OVERLAP) + 8;
/** Inset from the screen edges: roomier as a pill, wider as a card. */
const MARGIN_COLLAPSED = 20;
const MARGIN_EXPANDED = 12;
// Fork (Hari, L-284): 220ms (was 280), inside Android's keyboard rise, so the
// card has opened by the time the keyboard is up rather than after it.
const MORPH = { duration: 220, easing: Easing.out(Easing.cubic) };
const DICTATION_FADE = { duration: 180, easing: Easing.out(Easing.cubic) };
/** Fork (Hari, L-511): the typing fold with reduced motion on. */
const INSTANT = { duration: 0 };

/**
 * The prompt field. At rest it's a single glass pill: add, the field and the
 * mic. Focused (or holding a draft) it grows into a card with the project and
 * branch on top and the model along the bottom.
 * One progress value drives the morph, and the TextInput stays the same
 * element throughout so focus and the keyboard are never interrupted. A React
 * Native TextInput, so keyboard-controller can track it (it matches `nativeID`).
 * While the desktop can't be reached, or the session's latest error stands,
 * the field gives way to a line saying so and nothing can be sent; a draft
 * waits under it.
 */
export function Composer({
  context,
  branch,
  model,
  effort,
  harness,
  onSend,
  onQueue,
  busy = false,
  onStop,
  onModelPress,
  workspace,
  notice,
  active = true,
  compact = false,
  reply,
  onClearReply,
  draftKey,
  foldContext = false,
  picksFor,
}: {
  /**
   * Fork (Hari, L-577): the conversation whose latest reply's options can be
   * tapped into this field. Left out while the agent works or asks something
   * itself.
   */
  picksFor?: string;
  /**
   * Fork (Hari, L-511): the context row folds away while the keyboard is up
   * even though it holds a `workspace` line (a session's, which only
   * informs). A plain context always folds; a new chat's workspace picker
   * stays.
   */
  foldContext?: boolean;
  /** Fork (Hari, L-235): the chat whose unsent message this keeps, across leaving and coming back. */
  draftKey?: string;
  /** Only the visible route may focus its composer in response to folding. */
  active?: boolean;
  /** Where this runs: the project, or the mono. */
  context: string;
  branch: string;
  model: string;
  /** The model's effort, shown dimmer after its name as on desktop. */
  effort?: string;
  harness?: Harness;
  onSend: (text: string, attachments: Attachment[]) => void | Promise<void>;
  /**
   * Fork (Hari, L-505): while the computer can't be reached, Send hands the
   * message here to wait for it instead of holding the draft. Without it,
   * the draft waits in the field.
   */
  onQueue?: (text: string, attachments: Attachment[]) => void;
  busy?: boolean;
  onStop?: () => Promise<void>;
  /** Opens the model sheet. */
  onModelPress?: () => void;
  /** Where it works, shown in place of the context and branch. */
  workspace?: ReactNode;
  /** The session's latest error, in place of the field until tapped away. */
  notice?: { text: string; dismiss: () => void } | null;
  /**
   * One line, as a Mono's chat has it: no model or context, and the pill
   * stays a pill until the draft outgrows it. Then the field takes its own
   * row above add and send.
   */
  compact?: boolean;
  /** A Mono's message being replied to, shown over the field until sent or cleared. */
  reply?: string | null;
  onClearReply?: () => void;
}) {
  const scheme = useScheme();
  const colors = useColors();
  const styles = useStyles();
  const offline = useOffline();
  // Losing the desktop holds back only what needs it, Send and Stop; the
  // person can keep writing. An error waits until it's back.
  const blocked = !offline && !!notice;
  const input = useRef<TextInput>(null);
  // Fork (Hari, L-300): the field holds its own words (uncontrolled). A
  // keystroke no longer re-renders the composer, only a change in what the
  // words decide (empty or not, sendable or not); a long prompt typed for
  // minutes stayed smooth only until the controlled field fell behind.
  const [initialText] = useState(() => readDraft(draftKey).text);
  const textRef = useRef(initialText);
  const [hasWords, setHasWords] = useState(initialText.length > 0);
  const [sendableWords, setSendableWords] = useState(initialText.trim().length > 0);
  const [picks, setPicks] = useState(() => splitPicks(initialText).picks.join("\n"));
  // Code-set words (dictation, a failed send's restore) remount the field
  // with them; the native field has no plain "set text" call.
  const [field, setField] = useState({ key: 0, seed: initialText, focus: false });
  const measureRef = useRef<((text: string) => void) | null>(null);
  const heightRef = useRef<((text: string) => void) | null>(null);
  const [sending, setSending] = useState(false);
  // Fork (Hari, L-512): held by a send until the composer has redrawn without
  // its message. The words clear at once but the files and `sending` only on
  // that redraw, so a second tap before it (photos make the first one slow)
  // sent the photos again without the words, as a message of its own.
  const sendLock = useRef(false);
  useEffect(() => {
    if (!sending) sendLock.current = false;
  });
  const [attachments, setAttachments] = useState<Attachment[]>(() => readDraft(draftKey).attachments);
  const keptAttachments = useRef(attachments);
  const keep = (words: string, files: Attachment[]) =>
    writeDraft(draftKey, { text: words, attachments: files.filter((item) => !item.preparing) });
  const onTextChanged = (next: string) => {
    textRef.current = next;
    setHasWords(next.length > 0);
    setSendableWords(next.trim().length > 0);
    measureRef.current?.(next);
    heightRef.current?.(next);
    setPicks(splitPicks(next).picks.join("\n"));
    keep(next, keptAttachments.current);
  };
  const setFieldText = (next: string) => {
    onTextChanged(next);
    if (next === "") {
      input.current?.clear();
      return;
    }
    setField((current) => ({
      key: current.key + 1,
      seed: next,
      focus: input.current?.isFocused() ?? false,
    }));
  };
  // Fork (Hari, L-577): the latest reply shows what the words here pick, and a
  // tap on an option there writes, swaps or takes back its "1A" here.
  const applyPick = useRef<(number: string, letter: string) => void>(() => {});
  useEffect(() => {
    applyPick.current = (number, letter) => setFieldText(togglePick(textRef.current, number, letter));
  });
  const pickable = blocked ? undefined : picksFor;
  useEffect(() => {
    if (!pickable) return;
    return publishReplyPicks(pickable, {
      picks: picks ? picks.split("\n") : [],
      toggle: (number, letter) => applyPick.current(number, letter),
    });
  }, [pickable, picks]);
  // Kept per chat as it changes; photos still being prepared aren't kept.
  useEffect(() => {
    keptAttachments.current = attachments;
    keep(textRef.current, attachments);
    // `keep` reads the chat's key, fixed for this composer (keyed per chat).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachments]);
  const preparing = attachments.some((item) => item.preparing);
  const [inputHeight, setInputHeight] = useState(INPUT_MIN);
  const { height: windowHeight } = useWindowDimensions();
  const inputMax = Math.max(INPUT_MAX, Math.round(windowHeight * INPUT_MAX_SHARE));
  const [dictating, setDictating] = useState(false);
  // Where dictated words go: the cursor, or the selection they replace.
  const selection = useRef({ start: 0, end: 0 });
  const canSend = (sendableWords || attachments.length > 0) && !sending && !preparing;
  // A draft, in words or files, keeps the card open.
  const hasText = hasWords || attachments.length > 0;
  // A compact draft past the pill's one line, measured at the pill's width so
  // the wider row it moves to can't fold it straight back.
  const [wraps, setWraps] = useState(false);
  const opens = compact ? wraps || attachments.length > 0 || !!reply : hasText || !!reply;

  // Focus lives on the UI thread rather than in React state. The keyboard
  // starts moving as the field focuses, and a React commit in that same frame
  // makes Reanimated skip the KeyboardStickyView animation on iOS (new arch),
  // so the composer jumps up before the keyboard arrives. Typing commits, but
  // by then the keyboard is up. See "Missing animations on iOS" in the
  // keyboard-controller KeyboardStickyView docs.
  const focused = useSharedValue(false);
  // Fork (Hari, L-359): a composer rebuilt with a draft (back from Share, say)
  // starts open. Its opening animation could run while the dock was still
  // hidden behind the switch cover, and Android dropped it: one line showed,
  // with no pictures.
  const progress = useSharedValue(opens ? 1 : 0);
  const morph = (expand: boolean) => progress.set(withTiming(expand ? 1 : 0, MORPH));
  useEffect(() => {
    if (opens) progress.set(withTiming(1, MORPH));
    else if (compact || !focused.get()) progress.set(withTiming(0, MORPH));
  }, [opens, compact, focused, progress]);

  // Picking a message to reply to is ready to type the reply.
  useEffect(() => {
    if (reply) input.current?.focus();
  }, [reply]);

  // Lets go of the keyboard as the screen starts to leave, or as another
  // covers it. A popped screen is unmounted without ever losing focus, and
  // the native back button pops before JS hears of it, so this goes on the
  // transition's start, while the field is still on screen. Left focused, the
  // keyboard outlives the chat: the list behind rides it up, and the next
  // chat's field can't take focus until it is left and entered again.
  const navigation = useNavigation();
  useEffect(() => {
    const letGo = () => input.current?.blur();
    const offStart = navigation.addListener(
      "transitionStart" as never,
      (event: { data?: { closing?: boolean } }) => {
        if (event.data?.closing) letGo();
      },
    );
    const offBlur = navigation.addListener("blur", letGo);
    return () => {
      offStart();
      offBlur();
    };
  }, [navigation]);

  // Lets go of the keyboard as the field gives way.
  useEffect(() => {
    if (blocked) input.current?.blur();
  }, [blocked]);

  const strip = attachments.length > 0 ? STRIP : 0;
  const replyRow = reply ? REPLY_ROW : 0;
  // A Mono's chat has no project or branch to name; the card closes up.
  const topRow = !compact && (workspace || context || branch) ? TOP_ROW : TOP_BARE;
  // A compact card keeps the pill's inset, so the pill's line measures true.
  const marginExpanded = compact ? MARGIN_COLLAPSED : MARGIN_EXPANDED;
  const expandedHeight = topRow + replyRow + strip + inputHeight + BOTTOM_ROW;

  // Dictation takes over the bottom row: its buttons, and the pill's field.
  const dictation = useSharedValue(0);
  // Fork (Hari, L-511): 0 to 1 as the keyboard comes up, and what the card
  // gives back by then: the rows above the field, and the field past its
  // typing share.
  const typing = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const typingMax = Math.max(INPUT_MIN + 24, Math.round(windowHeight * TYPING_INPUT_SHARE));
  const contextFold = topRow === TOP_ROW && (foldContext || !workspace) ? TOP_ROW - TOP_BARE : 0;
  const aboveFold = contextFold + strip;
  const fieldFold = Math.max(0, inputHeight - typingMax);
  useKeyboardHandler(
    {
      // Android reports where the keyboard is going as it starts (its slide
      // drags on); the card glides there with the screen's own lift.
      onStart: (event) => {
        "worklet";
        if (Platform.OS === "android") typing.set(withTiming(event.progress, reduceMotion ? INSTANT : MORPH));
      },
      onMove: (event) => {
        "worklet";
        if (Platform.OS !== "android") typing.set(event.progress);
      },
      onInteractive: (event) => {
        "worklet";
        typing.set(event.progress);
      },
      onEnd: (event) => {
        "worklet";
        if (Platform.OS !== "android") typing.set(event.progress);
      },
    },
    [reduceMotion],
  );

  const containerStyle = useAnimatedStyle(() => ({
    height: interpolate(
      progress.get(),
      [0, 1],
      [COLLAPSED, expandedHeight - typing.get() * (aboveFold + fieldFold)],
    ),
    marginHorizontal: interpolate(progress.get(), [0, 1], [MARGIN_COLLAPSED, marginExpanded]),
  }));
  // The field slides from between the pill's buttons to its own band in the card.
  const inputStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      left: interpolate(p, [0, 1], [EDGE + BUTTON + 8, 18]),
      right: interpolate(p, [0, 1], [EDGE + BUTTON + 8, 18]),
      top: interpolate(p, [0, 1], [EDGE - 1, topRow + replyRow + strip - typing.get() * aboveFold]),
      bottom: interpolate(p, [0, 1], [EDGE, BOTTOM_ROW]),
    };
  });
  // Android still hit-tests transparent views. These absolute rows overlap the
  // collapsed input, so only their children may receive touches once the card
  // has finished opening. Keep this on the UI thread with the morph (no focus
  // state/React commit that would interrupt the iOS keyboard animation).
  const expandedOnly = useAnimatedStyle(() => ({
    opacity:
      interpolate(progress.get(), [0.35, 1], [0, 1], "clamp") * (1 - dictation.get()),
    ...(Platform.OS === "android" ? {
      pointerEvents: progress.get() === 1 && dictation.get() === 0
        ? "box-none" as const
        : "none" as const,
    } : {}),
  }));
  // Fork (Hari, L-511): as expandedOnly, for a part that also goes while
  // typing (`folds` 1) or comes only then (`folds` -1).
  const shownWhile = (folds: number) => {
    "worklet";
    const t = typing.get();
    const typed = folds > 0 ? 1 - t : folds < 0 ? t : 1;
    const touchable = folds > 0 ? t < 0.5 : folds < 0 ? t >= 0.5 : true;
    return {
      opacity:
        interpolate(progress.get(), [0.35, 1], [0, 1], "clamp") * (1 - dictation.get()) * typed,
      ...(Platform.OS === "android" ? {
        pointerEvents: progress.get() === 1 && dictation.get() === 0 && touchable
          ? "box-none" as const
          : "none" as const,
      } : {}),
    };
  };
  const contextStyle = useAnimatedStyle(() => shownWhile(contextFold ? 1 : 0));
  const replyStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -typing.get() * contextFold }],
  }));
  const stripStyle = useAnimatedStyle(() => ({
    ...shownWhile(1),
    transform: [{ translateY: -typing.get() * contextFold }],
  }));
  const stackStyle = useAnimatedStyle(() => ({
    ...shownWhile(-1),
    transform: [{ scale: interpolate(typing.get(), [0, 1], [0.92, 1]) }],
  }));
  useEffect(() => {
    dictation.set(withTiming(dictating ? 1 : 0, DICTATION_FADE));
  }, [dictating, dictation]);
  const undictated = useAnimatedStyle(() => ({
    opacity: 1 - dictation.get(),
    ...(Platform.OS === "android" ? {
      pointerEvents: dictation.get() === 0 && !blocked ? "auto" as const : "none" as const,
    } : {}),
  }));
  const fieldShown = useAnimatedStyle(() => ({
    opacity: 1 - dictation.get() * (1 - progress.get()),
  }));

  const dictate = () => {
    if (!canDictate()) {
      Alert.alert("Dictation unavailable", "Dictation needs iOS 26 or later.");
      return;
    }
    // The keyboard makes way; a draft keeps the card open above the recording.
    input.current?.blur();
    setDictating(true);
  };
  const endDictation = (words: string | null) => {
    setDictating(false);
    if (!words) return;
    const next = insertDictation(textRef.current, words, selection.current);
    selection.current = { start: next.cursor, end: next.cursor };
    setFieldText(next.text);
  };

  const attach = async (pick: (room: number) => Promise<Picked[]>) => {
    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) {
      Alert.alert("Attachment limit", `A message can carry up to ${MAX_ATTACHMENTS} files.`);
      return;
    }
    try {
      // Fork (Hari, L-309): the composer stays put under the picker.
      const picked = await withLiftHeld(() => pick(room));
      if (!picked.length) return;
      // Fork (Hari, L-235): shown at once, a spinner on each until it's read
      // or scaled down, rather than nothing until all of them are.
      setAttachments((current) => merge(current, picked.map((item) => item.placeholder)));
      // Ready to say what they're for.
      input.current?.focus();
      for (const { placeholder, ready } of picked) {
        ready.then(
          (done) => setAttachments((current) => settle(current, done)),
          (reason: unknown) => {
            setAttachments((current) => current.filter((item) => item.id !== placeholder.id));
            Alert.alert(
              "Could not attach",
              reason instanceof Error ? reason.message : String(reason),
            );
          },
        );
      }
    } catch (reason) {
      if (reason instanceof CameraDenied) {
        // Fork (Hari, L-285): refused for good, the system won't ask again.
        Alert.alert(
          "Camera is off for Hari",
          reason.canAskAgain
            ? "Allow the camera to take a photo for this message."
            : "Turn on Camera for Hari in Settings to take a photo for this message.",
          reason.canAskAgain
            ? [{ text: "OK" }]
            : [
                { text: "Not now", style: "cancel" },
                { text: "Open Settings", onPress: () => void Linking.openSettings() },
              ],
        );
        return;
      }
      Alert.alert("Could not attach", pickProblem(reason));
    }
  };

  // Clears and folds back to the pill at once; the draft comes back if the
  // desktop never takes it. A Mono's chat keeps the keyboard up for the next
  // message, as a messaging app; a session's card lets go of it.
  const send = async () => {
    // The draft stays put until the desktop can take it, unless the chat
    // keeps messages for it (L-505).
    if (!canSend || blocked || (offline && !onQueue) || sendLock.current) return;
    const problem = sendProblem(attachments);
    if (problem) {
      // Fork (Hari, L-506): the app's notice, not a black Android alert.
      showNotice("Message not sent", problem, "error");
      return;
    }
    sendLock.current = true;
    const message = textRef.current.trim();
    const files = attachments;
    if (offline && onQueue) {
      onQueue(message, files);
      setFieldText("");
      setAttachments([]);
      morph(false);
      void Haptics.selectionAsync();
      return;
    }
    setSending(true);
    setFieldText("");
    setAttachments([]);
    morph(false);
    if (!compact) {
      focused.set(false);
      input.current?.blur();
    }
    try {
      await onSend(message, files);
    } catch (reason) {
      if (!textRef.current) setFieldText(message);
      setAttachments((current) => (current.length ? current : files));
      showNotice("Message not sent", reason instanceof Error ? reason.message : String(reason), "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <Animated.View style={containerStyle}>
      <TypingPostureFocus
        enabled={active && !blocked && !dictating && !sending}
        onEnterTypingPosture={() => input.current?.focus()}
      />
      <ComposerGlass radius={RADIUS} />

      {topRow === TOP_ROW ? (
        <Animated.View style={[styles.contextRow, contextStyle]}>
          <View style={styles.picker}>
            {workspace ?? (
              <Text style={styles.context} numberOfLines={1}>
                {context} <Text style={styles.branch}>{branch}</Text>
              </Text>
            )}
          </View>
        </Animated.View>
      ) : null}

      {reply ? (
        <Animated.View style={[styles.reply, { top: topRow - 2 }, expandedOnly, replyStyle]}>
          <Text style={styles.replyText} numberOfLines={1}>
            {reply.replace(/\s+/g, " ").trim()}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel reply"
            hitSlop={10}
            onPress={onClearReply}
          >
            <Icon name="close" size={16} color={colors.muted} />
          </Pressable>
        </Animated.View>
      ) : null}

      {attachments.length > 0 ? (
        <Animated.View style={[styles.strip, { top: topRow + replyRow }, stripStyle]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.stripContent}
          >
            {attachments.map((attachment) => (
              <AttachmentChip
                key={attachment.id}
                attachment={attachment}
                onRemove={() =>
                  setAttachments((current) => current.filter((item) => item.id !== attachment.id))
                }
              />
            ))}
          </ScrollView>
        </Animated.View>
      ) : null}

      <Animated.View style={[styles.inputSlot, inputStyle, fieldShown]}>
        <TextInput
          key={field.key}
          ref={input}
          nativeID={COMPOSER_INPUT_ID}
          defaultValue={field.seed}
          autoFocus={field.focus}
          editable={!dictating && !blocked}
          onChangeText={onTextChanged}
          onSelectionChange={(event) => {
            selection.current = event.nativeEvent.selection;
          }}
          onFocus={() => {
            focused.set(true);
            if (!compact) morph(true);
          }}
          onBlur={() => {
            focused.set(false);
            if (!opens) morph(false);
          }}
          // A card's field is sized by its measure below instead.
          onContentSizeChange={
            compact
              ? (event) =>
                  setInputHeight(
                    Math.min(inputMax, Math.max(INPUT_MIN_COMPACT, event.nativeEvent.contentSize.height + 12)),
                  )
              : undefined
          }
          placeholder={offline ? (onQueue ? QUEUE_PLACEHOLDER : OFFLINE_PLACEHOLDER) : busy ? BUSY_PLACEHOLDER : COMPOSER_PLACEHOLDER}
          placeholderTextColor={colors.muted}
          multiline
          keyboardAppearance={scheme}
          cursorColor={colors.accent}
          selectionColor={colors.accent}
          style={[styles.input, blocked && styles.hidden]}
        />
        {blocked && notice ? (
          <Animated.View
            key="error"
            entering={FadeIn.duration(DICTATION_FADE.duration)}
            exiting={FadeOut.duration(DICTATION_FADE.duration)}
            style={StyleSheet.absoluteFill}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Couldn't continue: ${notice.text}`}
              accessibilityHint="Dismisses the error so you can write again"
              onPress={notice.dismiss}
              style={({ pressed }) => [styles.status, pressed && styles.pressed]}
            >
              <Text style={[styles.statusLabel, styles.errorLabel]} numberOfLines={1}>
                {notice.text}
              </Text>
              <Icon name="close" size={14} color={colors.muted} />
            </Pressable>
          </Animated.View>
        ) : null}
      </Animated.View>

      {/* Bottom row, shared by both layouts: the buttons stay put as the card grows. */}
      <Animated.View
        pointerEvents={blocked ? "none" : "auto"}
        style={[styles.button, styles.leading, undictated, blocked && styles.disabled]}
      >
        <AddMenu
          onPhotos={() => void attach(pickPhotos)}
          onCamera={() => void attach(takePhoto)}
          onFiles={() => void attach(pickFiles)}
        />
      </Animated.View>

      {compact ? (
        // Lays the draft out at the pill field's width, unseen, to tell when it wraps.
        <MeasureText
          initial={initialText}
          setterRef={measureRef}
          style={[styles.input, styles.measure]}
          onLines={(lines) => setWraps(lines > 1)}
        />
      ) : (
        // Fork (Hari, L-503): the card's field takes the draft's height from
        // its words laid out unseen at the field's width. Android reports no
        // content size for words the field is rebuilt with (a restored draft,
        // dictation), so a long draft stayed two lines tall beside pictures.
        <MeasureText
          initial={initialText}
          setterRef={heightRef}
          style={[styles.input, styles.measureCard]}
          onHeight={(height) => setInputHeight(Math.min(inputMax, Math.max(INPUT_MIN, height + 4)))}
        />
      )}

      {compact ? null : (
      <Animated.View
        style={[styles.modelChip, attachments.length > 0 && styles.modelBesideStack, expandedOnly]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Model: ${model || "Desktop default"}${effort ? `, ${effort} effort` : ""}`}
          accessibilityHint="Choose the model, account, effort and permissions"
          onPress={onModelPress}
          style={({ pressed }) => [styles.modelPill, pressed && styles.pressed]}
        >
          {harness ? <ProviderLogo harness={harness} size={16} color={colors.content} /> : null}
          <Text style={styles.model} numberOfLines={1}>
            {model || "Desktop default"}
            {effort ? <Text style={styles.effort}> {effort}</Text> : null}
          </Text>
          <Icon name="chevronDown" size={14} color={colors.muted} />
        </Pressable>
      </Animated.View>
      )}

      {attachments.length > 0 ? (
        <Animated.View style={[styles.stack, stackStyle]}>
          <AttachmentStack attachments={attachments} onPress={() => Keyboard.dismiss()} />
        </Animated.View>
      ) : null}

      <Animated.View
        pointerEvents={blocked ? "none" : "auto"}
        style={[styles.button, styles.trailing, undictated, blocked && styles.disabled]}
      >
        {/* A draft mid-turn sends; without one the button stops the turn. */}
        {canSend ? (
          <RoundButton
            icon="send"
            label="Send"
            hint={
              offline
                ? onQueue
                  ? "Keeps it to send when your computer reconnects"
                  : "Available once your desktop reconnects"
                : undefined
            }
            onPress={() => void send()}
            primary
            disabled={offline && !onQueue}
          />
        ) : busy && onStop ? (
          <RoundButton label="Stop" onPress={() => { void onStop().catch(reason => Alert.alert("Could not stop", String(reason))); }} primary disabled={offline}>
            <View style={[styles.stop, { backgroundColor: colors.onAccent }]} />
          </RoundButton>
        ) : (
          <RoundButton icon="mic" label="Dictate" onPress={dictate} />
        )}
        {offline && canSend && !onQueue ? (
          <View pointerEvents="none" style={styles.sendStatus}>
            <PulsingDot />
          </View>
        ) : null}
      </Animated.View>

      {dictating ? (
        <Animated.View
          entering={FadeIn.duration(DICTATION_FADE.duration)}
          exiting={FadeOut.duration(DICTATION_FADE.duration)}
          style={styles.dictation}
        >
          <DictationBar onClose={endDictation} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/**
 * Fork (Hari, L-511): the attachments while the keyboard is up, a small
 * overlapping stack on the bottom row. A tap lets the keyboard go, and the
 * strip, with each one's remove button, comes back.
 */
function AttachmentStack({
  attachments,
  onPress,
}: {
  attachments: Attachment[];
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const count = attachments.length;
  const shown = count > STACK_SHOWN ? attachments.slice(0, STACK_SHOWN - 1) : attachments;
  const more = count - shown.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count === 1 ? "1 attachment" : `${count} attachments`}
      accessibilityHint="Closes the keyboard to show them"
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.stackRow, pressed && styles.pressed]}
    >
      {shown.map((attachment, index) => (
        <View key={attachment.id} style={[styles.stackItem, index > 0 && styles.stackOverlap]}>
          {isImage(attachment) ? (
            <Image source={{ uri: attachment.uri }} style={styles.stackImage} resizeMode="cover" />
          ) : (
            <Icon name="attachment" size={14} color={colors.muted} />
          )}
        </View>
      ))}
      {more > 0 ? (
        <View style={[styles.stackItem, styles.stackOverlap]}>
          <Text style={styles.stackMore}>+{more}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Fork (Hari, L-300): lays the draft out unseen, to tell when it wraps. Holds
 * the words itself, so only this re-renders as they change.
 */
function MeasureText({
  initial,
  setterRef,
  style,
  onLines,
  onHeight,
}: {
  initial: string;
  setterRef: { current: ((text: string) => void) | null };
  style: StyleProp<TextStyle>;
  onLines?: (lines: number) => void;
  onHeight?: (height: number) => void;
}) {
  const [text, setText] = useState(initial);
  useEffect(() => {
    setterRef.current = setText;
    return () => {
      setterRef.current = null;
    };
  }, [setterRef]);
  return (
    <Text
      aria-hidden
      pointerEvents="none"
      style={style}
      onTextLayout={onLines ? (event) => onLines(event.nativeEvent.lines.length) : undefined}
      onLayout={onHeight ? (event) => onHeight(event.nativeEvent.layout.height) : undefined}
    >
      {text || " "}
    </Text>
  );
}

/**
 * The add button: a native menu to attach photos, a new camera shot (fork,
 * Hari, L-285) or files. The menu lies
 * over the button, its label an invisible box of the button's size, as in
 * SessionFilterMenu.
 */
function AddMenu({
  onPhotos,
  onCamera,
  onFiles,
}: {
  onPhotos: () => void;
  onCamera: () => void;
  onFiles: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  if (Platform.OS === "android") return (
    // Fork (Hari, L-299): grows up out of the button in place, no sheet, so
    // the keyboard stays up and the composer doesn't jump.
    <DropUpMenu label="Add photos or files" actions={[
      { label: "Photo Library", icon: "image", onPress: onPhotos },
      { label: "Camera", icon: "camera", onPress: onCamera },
      { label: "Files", icon: "folder", onPress: onFiles },
    ]}>
      <View style={styles.round}><Icon name="add" size={18} color={colors.content} /></View>
    </DropUpMenu>
  );
  return (
    <View>
      <View style={styles.round}>
        <Icon name="add" size={18} color={colors.content} />
      </View>
      <Host style={StyleSheet.absoluteFill}>
        <Menu
          modifiers={[accessibilityLabel("Add photos or files")]}
          label={
            <HStack
              modifiers={[
                frame({ width: BUTTON, height: BUTTON }),
                contentShape(shapes.circle()),
              ]}
            >
              <Spacer />
            </HStack>
          }
        >
          <Button label="Photo Library" systemImage="photo.on.rectangle" onPress={onPhotos} />
          <Button label="Camera" systemImage="camera" onPress={onCamera} />
          <Button label="Files" systemImage="folder" onPress={onFiles} />
        </Menu>
      </Host>
    </View>
  );
}

/** A held attachment: a photo's thumbnail, or a file's icon and name. */
function AttachmentChip({
  attachment,
  onRemove,
}: {
  attachment: Attachment;
  onRemove: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const image = isImage(attachment);
  const [viewing, setViewing] = useState(false);
  const release = useRef<(() => void) | null>(null);
  useEffect(() => () => release.current?.(), []);
  const closeViewer = () => {
    release.current?.();
    release.current = null;
    setViewing(false);
  };
  // Fork (Hari, L-299): a tap opens it, a picture full screen and a file in
  // the app the phone picks for it.
  const open = () => {
    if (attachment.preparing) return;
    if (image) {
      // L-310: a keyboard left open behind the picture took the first Back,
      // so Back seemed not to close it. The composer holds its place under it.
      if (Platform.OS === "android" && Keyboard.isVisible()) {
        release.current?.();
        release.current = holdLift();
        Keyboard.dismiss();
      }
      setViewing(true);
      return;
    }
    let uri = attachment.uri;
    try {
      if (Platform.OS === "android" && uri.startsWith("file:")) uri = new File(uri).contentUri;
    } catch {
      // Tries the plain path.
    }
    if (!openNativeFile(uri, attachment.mimeType || "application/octet-stream"))
      Alert.alert("Couldn’t open the file", "No app on this phone opens this kind of file.");
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${attachment.name}`}
      onPress={open}
      style={({ pressed }) => [image ? styles.thumb : styles.fileChip, pressed && styles.pressed]}
    >
      {image ? (
        <>
          <Image source={{ uri: attachment.uri }} style={styles.thumbImage} resizeMode="cover" />
          {attachment.preparing ? (
            <View style={styles.thumbBusy}>
              <ActivityIndicator size="small" color="#ffffff" />
            </View>
          ) : null}
        </>
      ) : (
        <>
          {attachment.preparing ? (
            <ActivityIndicator size="small" color={colors.muted} />
          ) : (
            <FileTypeIcon name={attachment.name} isDir={false} size={20} />
          )}
          <Text style={styles.fileName} numberOfLines={1}>
            {attachment.name}
          </Text>
        </>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${attachment.name}`}
        hitSlop={8}
        onPress={onRemove}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
      >
        <Icon name="close" size={10} color={colors.content} />
      </Pressable>
      {viewing ? (
        <FullImageViewer uri={attachment.uri} name={attachment.name} onClose={closeViewer} />
      ) : null}
    </Pressable>
  );
}

function RoundButton({
  icon,
  label,
  hint,
  onPress,
  primary = false,
  disabled = false,
  children,
}: {
  icon?: IconName;
  label: string;
  hint?: string;
  onPress?: () => void;
  primary?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        // Fork (Hari, L-245): send and stop in the accent, a Mono chat's own included.
        primary && { backgroundColor: colors.accent },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {children ??
        (icon ? (
          <Icon name={icon} size={18} color={primary ? colors.onAccent : colors.content} />
        ) : null)}
    </Pressable>
  );
}

const useStyles = themedStyles((colors) => ({
  stop: {
    width: 12,
    height: 12,
    borderRadius: 3,
  },
  contextRow: {
    position: "absolute",
    top: 12,
    left: 14,
    right: 14,
    flexDirection: "row",
  },
  picker: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 30,
    paddingHorizontal: 6,
  },
  context: {
    flexShrink: 1,
    color: colors.content,
    fontSize: 15,
    fontWeight: "500",
  },
  branch: {
    color: colors.muted,
    fontWeight: "400",
  },
  inputSlot: {
    position: "absolute",
  },
  reply: {
    position: "absolute",
    left: 12,
    right: 12,
    height: REPLY_ROW - 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 16,
    paddingRight: 14,
    borderRadius: (REPLY_ROW - 8) / 2,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.stroke,
  },
  replyText: {
    flex: 1,
    color: colors.muted,
    fontSize: 15,
  },
  strip: {
    position: "absolute",
    left: 0,
    right: 0,
    height: STRIP,
  },
  stripContent: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
  },
  thumbImage: {
    width: THUMB,
    height: THUMB,
    borderRadius: 10,
    backgroundColor: colors.fill,
  },
  thumbBusy: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  fileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: THUMB,
    maxWidth: 180,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 10,
    backgroundColor: colors.fill,
  },
  fileName: {
    flexShrink: 1,
    color: colors.content,
    fontSize: 13,
  },
  // Over the chip's top-right corner, as the desktop's.
  remove: {
    position: "absolute",
    top: -5,
    right: -5,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceRaised,
  },
  input: {
    flex: 1,
    paddingTop: 8,
    paddingBottom: 8,
    color: colors.content,
    fontSize: 17,
    // Fork (Hari, L-235): Android cut the top off the first line when a phone
    // font (Xiaomi's system font, say) is taller than this; it keeps its own.
    lineHeight: Platform.OS === "android" ? undefined : 22,
    textAlignVertical: "top",
  },
  measure: {
    position: "absolute",
    top: 0,
    left: EDGE + BUTTON + 8,
    right: EDGE + BUTTON + 8,
    flex: 0,
    opacity: 0,
  },
  // The card field's band (18 from each side), a little narrower than the
  // field so its own padding can't make it wrap a line sooner.
  measureCard: {
    position: "absolute",
    top: 0,
    left: 22,
    right: 22,
    flex: 0,
    opacity: 0,
  },
  button: {
    position: "absolute",
    bottom: EDGE,
  },
  leading: {
    left: EDGE,
    // Over the field and Send, so the add menu's tap-outside layer covers them.
    zIndex: 2,
  },
  trailing: {
    right: EDGE,
  },
  // Over the bottom row, edge to edge between the pill's ends.
  dictation: {
    position: "absolute",
    left: EDGE,
    right: EDGE,
    bottom: EDGE,
    height: BUTTON,
  },
  modelChip: {
    position: "absolute",
    bottom: EDGE,
    left: EDGE + BUTTON + 8,
    right: EDGE + BUTTON + 8,
    flexDirection: "row",
  },
  // Fork (Hari, L-511): the attachments' stack takes the row's end while typing.
  modelBesideStack: {
    right: EDGE + BUTTON + 8 + STACK_ROOM,
  },
  stack: {
    position: "absolute",
    bottom: EDGE,
    right: EDGE + BUTTON + 8,
    height: BUTTON,
    justifyContent: "center",
  },
  stackRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  stackItem: {
    width: STACK_THUMB,
    height: STACK_THUMB,
    borderRadius: 8,
    borderCurve: "continuous",
    borderWidth: 1.5,
    borderColor: colors.surfaceRaised,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.fill,
  },
  stackOverlap: {
    marginLeft: -STACK_OVERLAP,
  },
  stackImage: {
    width: "100%",
    height: "100%",
  },
  stackMore: {
    color: colors.content,
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  // Shaped like the round buttons beside it: their height, tint and full rounding.
  modelPill: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: BUTTON,
    paddingHorizontal: 12,
    borderRadius: BUTTON / 2,
    backgroundColor: colors.fill,
  },
  model: {
    flexShrink: 1,
    color: colors.content,
    fontSize: 15,
    fontWeight: "500",
  },
  effort: {
    color: colors.muted,
    fontWeight: "400",
  },
  round: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.fill,
  },
  pressed: {
    opacity: 0.6,
  },
  // In the field's place while nothing can be sent.
  status: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  statusLabel: {
    flexShrink: 1,
    color: colors.muted,
    fontSize: 15,
  },
  errorLabel: {
    flex: 1,
    color: colors.deletions,
  },
  hidden: {
    opacity: 0,
  },
  sendStatus: {
    position: "absolute",
    top: 0,
    right: 0,
  },
  disabled: {
    opacity: 0.4,
  },
}));
