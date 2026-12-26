import {
  act,
  forwardRef,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Composer } from "@/features/sessions/Composer";
import { useReplyPicks } from "@/features/sessions/replyPicks";

const runtime = vi.hoisted(() => ({
  os: "android",
  offline: false,
  values: [] as { get: () => unknown; set: (value: unknown) => void }[],
  photos: vi.fn(async () => []),
  files: vi.fn(async () => []),
  camera: vi.fn(async () => []),
  // Fork (Hari, L-511): the keyboard's handlers, and a draft's attachments.
  keyboard: null as null | {
    onStart?: (event: { progress: number; height: number }) => void;
  },
  draftAttachments: [] as object[],
}));
vi.mock("react-native", async () => {
  const { MockModal } = await import("./modalMock");
  const View = ({
    children,
    style,
  }: {
    children?: ReactNode;
    style?: object;
  }) => <div style={style}>{children}</div>;
  return {
    Platform: {
      get OS() {
        return runtime.os;
      },
    },
    View,
    ScrollView: ({
      children,
      style,
      contentContainerStyle,
    }: {
      children?: ReactNode;
      style: object;
      contentContainerStyle: object;
    }) => (
      <div data-scroll style={style}>
        <div style={contentContainerStyle}>{children}</div>
      </div>
    ),
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    Image: () => null,
    Alert: { alert: vi.fn() },
    StyleSheet: { absoluteFill: {} },
    // The field grows to a share of the screen (L-503).
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    Modal: MockModal,
    Pressable: ({
      children,
      onPress,
      accessibilityLabel,
      disabled,
    }: {
      children?: ReactNode;
      onPress?: () => void;
      accessibilityLabel?: string;
      disabled?: boolean;
    }) => (
      <button
        aria-label={accessibilityLabel}
        onClick={onPress}
        disabled={disabled}
      >
        {children}
      </button>
    ),
    // The field is uncontrolled (L-299): it starts from `defaultValue`, and
    // the composer clears it and asks whether it's focused through the ref.
    TextInput: forwardRef<
      HTMLTextAreaElement,
      {
        defaultValue?: string;
        placeholder: string;
        editable: boolean;
        onChangeText: (text: string) => void;
        onFocus: () => void;
        onBlur: () => void;
      }
    >((props, ref) => (
      <textarea
        ref={(node) => {
          if (node)
            Object.assign(node, {
              clear: () => {
                node.value = "";
              },
              isFocused: () => document.activeElement === node,
            });
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        defaultValue={props.defaultValue}
        placeholder={props.placeholder}
        disabled={!props.editable}
        onFocus={props.onFocus}
        onBlur={props.onBlur}
        onInput={(event) => props.onChangeText(event.currentTarget.value)}
      />
    )),
  };
});
vi.mock("@/features/sessions/TypingPostureFocus", () => ({
  TypingPostureFocus: ({ enabled, onEnterTypingPosture }: {
    enabled: boolean; onEnterTypingPosture: () => void;
  }) => <button aria-label="Enter typing posture" disabled={!enabled} onClick={onEnterTypingPosture} />,
}));
vi.mock("react-native-reanimated", () => {
  const transition = { duration: () => ({}) };
  return {
    default: {
      View: ({
        children,
        style,
      }: {
        children?: ReactNode;
        style: object | object[];
      }) => {
        const styles = (Array.isArray(style) ? style : [style]).map((item) =>
          typeof item === "function" ? item() : item,
        );
        return <div style={Object.assign({}, ...styles)}>{children}</div>;
      },
    },
    Easing: { out: () => null, cubic: null },
    FadeIn: transition,
    FadeOut: transition,
    interpolate: (
      value: number,
      [a, b]: number[],
      [c, d]: number[],
      clamp?: string,
    ) => {
      const fraction = (value - a) / (b - a);
      return (
        c + (d - c) * (clamp ? Math.min(1, Math.max(0, fraction)) : fraction)
      );
    },
    useAnimatedStyle: (fn: () => object) => fn,
    useReducedMotion: () => false,
    useSharedValue: (initial: unknown) => {
      const ref = useRef<{
        get: () => unknown;
        set: (value: unknown) => void;
      } | null>(null);
      if (!ref.current) {
        let value = initial;
        ref.current = {
          get: () => value,
          set: (next) => {
            value = next;
          },
        };
        runtime.values.push(ref.current);
      }
      return ref.current;
    },
    withTiming: (value: unknown) => value,
  };
});
vi.mock("@expo/ui/swift-ui", () => ({
  Button: () => null,
  Host: () => null,
  HStack: () => null,
  Menu: () => null,
  Spacer: () => null,
}));
vi.mock("@expo/ui/swift-ui/modifiers", () => ({
  accessibilityLabel: vi.fn(),
  contentShape: vi.fn(),
  frame: vi.fn(),
  shapes: { circle: vi.fn() },
}));
// Queueing a message gives a light tap (L-505).
vi.mock("expo-haptics", () => ({ selectionAsync: vi.fn(() => Promise.resolve()) }));
vi.mock("expo-router", () => ({
  useNavigation: () => ({ addListener: () => () => {} }),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 24 }),
}));
vi.mock("@/features/connection/ConnectionNotice", () => ({
  useOffline: () => runtime.offline,
  PulsingDot: () => <i data-testid="pulsing-dot" />,
}));
vi.mock("@/features/files/FileTypeIcon", () => ({ FileTypeIcon: () => null }));
vi.mock("@/features/sessions/SessionScreen", () => ({
  COMPOSER_INPUT_ID: "composer",
}));
vi.mock("@/features/sessions/ProviderLogo", () => ({
  ProviderLogo: () => null,
}));
vi.mock("@/features/sessions/DictationBar", () => ({
  DictationBar: () => null,
}));
vi.mock("@/features/sessions/dictation", () => ({
  canDictate: () => false,
  insertDictation: vi.fn(),
}));
vi.mock("@/features/sessions/attachments", () => ({
  MAX_ATTACHMENTS: 10,
  pickPhotos: runtime.photos,
  pickFiles: runtime.files,
  takePhoto: runtime.camera,
  CameraDenied: class CameraDenied extends Error {},
  merge: vi.fn(),
  settle: vi.fn(),
  sendProblem: () => null,
  pickProblem: (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)),
  isImage: (attachment: { mimeType: string }) => attachment.mimeType.startsWith("image/"),
}));
vi.mock("react-native-keyboard-controller", () => ({
  useKeyboardHandler: (handlers: typeof runtime.keyboard) => {
    runtime.keyboard = handlers;
  },
}));
vi.mock("@/features/sessions/drafts", () => ({
  readDraft: () => ({ text: "", attachments: runtime.draftAttachments }),
  writeDraft: vi.fn(),
}));
// Fork (Hari, L-299): the + menu grows up in place; shown here as its
// button and its rows, so the test can press each.
vi.mock("@/ui/DropUpMenu", () => ({
  DropUpMenu: ({
    label,
    actions,
  }: {
    label: string;
    actions: { label: string; onPress: () => void }[];
  }) => (
    <div role="menu" aria-label={label}>
      {actions.map((action) => (
        <button key={action.label} type="button" onClick={action.onPress}>
          {action.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/features/liveUpdates/nativeLive", () => ({ openNativeFile: vi.fn() }));
vi.mock("expo-file-system", () => ({ File: class {} }));
vi.mock("@/features/sessions/MessageAttachments", () => ({ FullImageViewer: () => null }));
vi.mock("@/ui/Icon", () => ({ Icon: () => null }));
vi.mock("@/features/sessions/liftHold", () => ({
  withLiftHeld: <T,>(run: () => Promise<T>) => run(),
}));
vi.mock("@/ui/LiquidView", () => ({ LiquidView: () => null }));
// The composer's wallpaper glass (L-519); not under test here.
vi.mock("@/features/sessions/ComposerGlass", () => ({ ComposerGlass: () => null }));
vi.mock("@/ui/theme", () => ({
  useColors: () => ({}),
  useScheme: () => "dark",
  themedStyles: (fn: (colors: object) => object) => () => fn({}),
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const model = vi.fn();
const send = vi.fn();
const stop = vi.fn(async () => {});
const render = (
  active = true,
  props: Partial<ComponentProps<typeof Composer>> = {},
) =>
  act(() =>
    root.render(
      <Composer
        active={active}
        context="Project"
        branch="main"
        model="GPT"
        onModelPress={model}
        onSend={send}
        busy
        onStop={stop}
        {...props}
      />,
    ),
  );
const button = (label: string) =>
  container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
const type = (text: string) => {
  const input = container.querySelector("textarea")!;
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
};
const modelTouches = () =>
  button("Model: GPT").parentElement!.style.pointerEvents;
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  runtime.os = "android";
  runtime.offline = false;
  runtime.values = [];
  runtime.keyboard = null;
  runtime.draftAttachments = [];
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("excludes the hidden model from Android touches, then permits only its control after expansion", async () => {
  render();
  expect(modelTouches()).toBe("none");
  const input = container.querySelector("textarea")!;
  act(() => input.focus());
  expect(document.activeElement).toBe(input);
  render();
  expect(modelTouches()).toBe("box-none");
  act(() => input.blur());
  render();
  expect(modelTouches()).toBe("none");
  act(() => input.focus());
  act(() => {
    input.value = "Hello";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(input.value).toBe("Hello");
  expect(model).not.toHaveBeenCalled();
  act(() => input.blur());
  render();
  expect(modelTouches()).toBe("box-none");
  act(() => button("Model: GPT").click());
  expect(model).toHaveBeenCalledOnce();
  await act(async () => button("Send").click());
  expect(send).toHaveBeenCalledWith("Hello", []);
  expect(modelTouches()).toBe("none");
});

it("blocks model hits throughout a morph and dictation, and preserves the stop action", () => {
  render();
  // Shared values: focused, morph progress, dictation progress.
  for (const progress of [0, 0.2, 0.8, 0.999]) {
    runtime.values[1].set(progress);
    render();
    expect(modelTouches()).toBe("none");
  }
  runtime.values[1].set(1);
  runtime.values[2].set(0.2);
  render();
  expect(modelTouches()).toBe("none");
  runtime.values[2].set(0);
  render();
  act(() => button("Stop").click());
  expect(stop).toHaveBeenCalledOnce();
});

it("keeps the iOS hit-testing styles unchanged", () => {
  runtime.os = "ios";
  render();
  expect(modelTouches()).toBe("");
});

it("offers photos, camera and files from the + menu (L-299)", async () => {
  render();
  expect(button("Add photos or files").getAttribute("role")).toBe("menu");
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((item) => item.textContent === "Photo Library")!
      .click(),
  );
  expect(runtime.photos).toHaveBeenCalledWith(10);
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((item) => item.textContent === "Files")!
      .click(),
  );
  expect(runtime.files).toHaveBeenCalledWith(10);
  // Fork (Hari, L-285): a photo taken now.
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((item) => item.textContent === "Camera")!
      .click(),
  );
  expect(runtime.camera).toHaveBeenCalledWith(10);
});

// The native observer handles posture transitions; the composer focuses its
// existing input, preserving its draft and leaving inactive routes alone.
it("focuses the existing draft on typing posture only for the active route", () => {
  render();
  const input = container.querySelector("textarea")!;
  act(() => {
    input.value = "Unsent draft";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => button("Enter typing posture").click());
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("Unsent draft");
  act(() => input.blur());
  render(false);
  act(() => button("Enter typing posture").click());
  expect(document.activeElement).not.toBe(input);
  expect(input.value).toBe("Unsent draft");
});

it("keeps the field open while the desktop is away and holds the message until it is back", async () => {
  runtime.offline = true;
  render();
  const input = container.querySelector("textarea")!;
  expect(input.disabled).toBe(false);
  expect(input.placeholder).toBe("Reconnecting to desktop…");
  expect(container.querySelector('[data-testid="pulsing-dot"]')).toBeNull();

  type("Written on the train");
  expect(input.value).toBe("Written on the train");
  expect(button("Send").disabled).toBe(true);
  expect(container.querySelector('[data-testid="pulsing-dot"]')).not.toBeNull();
  act(() => button("Send").click());
  expect(send).not.toHaveBeenCalled();
  expect(input.value).toBe("Written on the train");

  runtime.offline = false;
  render();
  expect(button("Send").disabled).toBe(false);
  expect(container.querySelector('[data-testid="pulsing-dot"]')).toBeNull();
  await act(async () => button("Send").click());
  expect(send).toHaveBeenCalledWith("Written on the train", []);
});

it("can't stop a turn while the desktop is away, but dictation still works", () => {
  runtime.offline = true;
  render();
  expect(button("Stop").disabled).toBe(true);
  act(() => button("Stop").click());
  expect(stop).not.toHaveBeenCalled();

  render(true, { busy: false });
  expect(button("Dictate").disabled).toBe(false);
});

it("leaves a session's error for when the desktop is back, so it can't lock the field", () => {
  runtime.offline = true;
  const notice = { text: "Turn failed", dismiss: vi.fn() };
  render(true, { notice });
  expect(container.querySelector("textarea")!.disabled).toBe(false);
  expect(container.textContent).not.toContain("Turn failed");

  runtime.offline = false;
  render(true, { notice });
  expect(container.querySelector("textarea")!.disabled).toBe(true);
  expect(container.textContent).toContain("Turn failed");
});

it("tucks the attachments into a stack and folds the context while the keyboard is up (L-511)", () => {
  runtime.draftAttachments = ["a", "b", "c", "d"].map((id) => ({
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    size: 1,
    uri: `file:///${id}.png`,
    data: "x",
  }));
  render();
  const stack = () => button("4 attachments").parentElement!.style;
  const strip = () => container.querySelector("[data-scroll]")!.parentElement!.style;
  const context = () => container.querySelector("span")!.parentElement!.parentElement!.style;
  // Keyboard down: the strip shows, the stack doesn't take touches.
  expect(strip().opacity).toBe("1");
  expect(strip().pointerEvents).toBe("box-none");
  expect(stack().opacity).toBe("0");
  expect(stack().pointerEvents).toBe("none");
  expect(context().opacity).toBe("1");
  // Keyboard up: the strip and the plain context fold, the stack takes over.
  act(() => runtime.keyboard?.onStart?.({ progress: 1, height: 300 }));
  render();
  expect(strip().opacity).toBe("0");
  expect(strip().pointerEvents).toBe("none");
  expect(stack().opacity).toBe("1");
  expect(stack().pointerEvents).toBe("box-none");
  expect(context().opacity).toBe("0");
  // Two thumbnails and "+2": four in all.
  expect(button("4 attachments").textContent).toBe("+2");
});

it("keeps a workspace picker in the context row while typing (L-511)", () => {
  // A draft holds the card open.
  runtime.draftAttachments = [
    { id: "a", name: "a.png", mimeType: "image/png", size: 1, uri: "file:///a.png", data: "x" },
  ];
  render(true, { workspace: <span>Local</span> });
  act(() => runtime.keyboard?.onStart?.({ progress: 1, height: 300 }));
  render(true, { workspace: <span>Local</span> });
  const row = [...container.querySelectorAll("span")].find((span) => span.textContent === "Local")!;
  expect(row.parentElement!.parentElement!.style.opacity).toBe("1");
  expect(button("1 attachment")).toBeTruthy();
});

// Fork (Hari, L-512): a second tap before the composer redraws used to send
// the photos again without the words, which the desktop queued as
// "4 attachments" mid-turn.
const photos = () =>
  ["a", "b", "c", "d"].map((id) => ({
    id,
    name: `${id}.jpg`,
    mimeType: "image/jpeg",
    size: 1,
    uri: `file:///${id}.jpg`,
    data: "x",
  }));

it("sends once when Send is pressed again before the composer redraws (L-512)", async () => {
  runtime.draftAttachments = photos();
  render();
  type("Few things");
  const sendButton = button("Send");
  await act(async () => {
    sendButton.click();
    sendButton.click();
  });
  expect(send).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledWith("Few things", runtime.draftAttachments);

  // Let go once it is sent: the next message goes too.
  type("And one more");
  await act(async () => button("Send").click());
  expect(send).toHaveBeenLastCalledWith("And one more", []);
});

it("keeps one copy when Send is pressed twice while the computer is away (L-512)", () => {
  runtime.offline = true;
  runtime.draftAttachments = photos();
  const queue = vi.fn();
  render(true, { onQueue: queue });
  type("Few things");
  const sendButton = button("Send");
  act(() => {
    sendButton.click();
    sendButton.click();
  });
  expect(queue).toHaveBeenCalledOnce();
  expect(queue).toHaveBeenCalledWith("Few things", runtime.draftAttachments);
});

// Fork (Hari, L-577): options tapped in the reply above.
it("writes a tapped option into the field, swaps it, and takes it back", () => {
  const seen: string[][] = [];
  function Probe() {
    const picks = useReplyPicks("chat");
    seen.push([...(picks?.picks ?? ["none"])]);
    return (
      <>
        {["A", "B"].map((letter) => (
          <button key={letter} type="button" aria-label={`pick ${letter}`} onClick={() => picks?.toggle("1", letter)} />
        ))}
      </>
    );
  }
  const show = (picksFor?: string) =>
    act(() =>
      root.render(
        <>
          <Composer context="Project" branch="main" model="GPT" onSend={send} picksFor={picksFor} />
          <Probe />
        </>,
      ),
    );
  const words = () => container.querySelector("textarea")!.value;
  show("chat");
  type("and add tests");
  act(() => button("pick A").click());
  expect(words()).toMatch(/^1A\b[\s\S]*and add tests$/);
  expect(seen.at(-1)).toEqual(["1A"]);
  act(() => button("pick B").click());
  expect(words()).toMatch(/^1B\b/);
  expect(words()).not.toContain("1A");
  act(() => button("pick B").click());
  expect(words()).toBe("and add tests");
  expect(seen.at(-1)).toEqual([]);
  // While the agent works, nothing can be picked.
  show(undefined);
  expect(seen.at(-1)).toEqual(["none"]);
  expect(send).not.toHaveBeenCalled();
});
