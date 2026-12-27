import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { dayLabel, Label } from "@/features/learn/LearnParts";
import { Markdown } from "@/features/sessions/Markdown";
import { Icon } from "@/ui/Icon";
import { themedStyles, useColors } from "@/ui/theme";
import { missingNote } from "./missingNote";
import { clock, contentName, type Resource } from "./shared/resourceModel";

/** Folded text shows its start, so a long article opens at once. */
const PREVIEW = 1_600;

/** The text without its pictures, which are under Files on this page. */
export function withoutPictures(text: string): string {
  return text
    .replace(/!\[(?:\\.|[^\]\\])*\]\([^)]*\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function startOf(text: string): string {
  if (text.length <= PREVIEW) return text;
  const edge = text.lastIndexOf("\n\n", PREVIEW);
  return text.slice(0, edge > PREVIEW / 3 ? edge : PREVIEW);
}

function Note({ text }: { text: string }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.status}>
      <Icon name="info" size={16} color={colors.muted} />
      <Text style={styles.statusText}>{text}</Text>
    </View>
  );
}

/**
 * Fork (Hari, L-580): what a saved link says, kept by the computer, so it
 * reads without the web; or where that stands when it isn't kept yet.
 */
export function ResourcePage({ resource }: { resource: Resource }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const { content } = resource;
  const text = useMemo(() => withoutPictures(content?.text ?? ""), [content?.text]);

  const note = missingNote(resource);

  if (!text) return note ? <Note text={note} /> : null;

  const start = startOf(text);
  const at = Date.parse(content?.published ?? "");
  const seconds = content?.video?.seconds;
  const about = [content?.author, Number.isNaN(at) ? "" : dayLabel(at), seconds ? clock(seconds) : ""]
    .filter(Boolean)
    .join("  ·  ");
  const name = contentName(content);
  return (
    <View style={styles.page}>
      <Label>{name === "post" ? "Post" : name === "video" ? "Video" : "Article"}</Label>
      {note ? <Note text={note} /> : null}
      {about ? <Text style={styles.statusText}>{about}</Text> : null}
      <Markdown text={open ? text : start} />
      {start === text ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          style={({ pressed }) => [styles.more, pressed && styles.pressed]}
        >
          <Text style={styles.moreText}>{open ? "Show less" : `Read the whole ${name === "video" ? "transcript" : name}`}</Text>
        </Pressable>
      )}
      {content?.partial ? (
        <Text style={styles.statusText}>
          {name === "post"
            ? "X gives out only part of this post. Save it from Chrome on your computer for all of it."
            : `This ${name === "video" ? "transcript" : "page"} is very long, so only its start is saved.`}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  page: { gap: 8 },
  status: { flexDirection: "row", gap: 8 },
  statusText: { flexShrink: 1, color: colors.muted, fontSize: 13, lineHeight: 18 },
  more: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  moreText: { color: colors.accent, fontSize: 15, lineHeight: 20 },
  pressed: { transform: [{ scale: 0.96 }], opacity: 0.85 },
}));
