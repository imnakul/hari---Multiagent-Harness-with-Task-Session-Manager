import { Image } from "expo-image";
import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { chatTime } from "@/features/workspace/relativeTime";
import { Icon, type IconName } from "@/ui/Icon";
import { radii, themedStyles, useColors } from "@/ui/theme";

import { useResourcePreview } from "./resourceFiles";
import { contentExcerpt, hostOf, mediaKind, TYPE_META, type Resource, type ResourceType } from "./shared/resourceModel";

export const TYPE_ICON: Record<ResourceType, IconName> = {
  website: "website",
  product: "product",
  repo: "repo",
  image: "image",
  screenshot: "image",
  video: "video",
  motion: "motion",
  prompt: "sparkle",
  skill: "learn",
  mcp: "mcp",
  idea: "idea",
  term: "term",
  keyword: "term",
  text: "quote",
  file: "file",
};

const THUMB = 64;

/** The first words worth reading, on one line. */
function excerptOf({ text, content, description, repo, notes, title }: Resource): string {
  const page = contentExcerpt(content);
  const post = content?.kind === "post" && page ? page : undefined;
  const words = (text ?? post ?? description ?? repo?.description ?? (notes.trim() ? notes : page)).replace(/\s+/g, " ").trim().slice(0, 200);
  return words === title ? "" : words;
}

/** The item's picture, or its site's icon or its type's while there is none. */
function Thumb({ resource }: { resource: Resource }) {
  const styles = useStyles();
  const colors = useColors();
  const { uri } = useResourcePreview(resource);
  const video = resource.type === "video" || resource.media.some(({ file }) => mediaKind(file) === "video");
  return (
    <View style={styles.thumb}>
      {uri ? (
        <Image
          source={{ uri }}
          contentFit="cover"
          recyclingKey={uri}
          transition={150}
          style={StyleSheet.absoluteFill}
          accessible={false}
        />
      ) : resource.favicon ? (
        <Image source={{ uri: resource.favicon }} contentFit="contain" style={styles.favicon} accessible={false} />
      ) : (
        <Icon name={TYPE_ICON[resource.type]} size={24} color={colors.muted} />
      )}
      {uri && video ? (
        <View style={styles.play}>
          <Icon name="play" size={12} color="#ffffff" />
        </View>
      ) : null}
    </View>
  );
}

/** Fork (Hari, L-579): one saved item in the list: its picture, title, where it is from and its first words. */
export const ResourceRow = memo(function ResourceRow({
  resource,
  onOpen,
  onMenu,
}: {
  resource: Resource;
  onOpen: (resource: Resource) => void;
  onMenu: (resource: Resource) => void;
}) {
  const styles = useStyles();
  const type = TYPE_META[resource.type].label;
  const from = [hostOf(resource.url) || type, chatTime(resource.updatedAt), ...resource.tags.map((tag) => `#${tag}`)];
  const excerpt = excerptOf(resource);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${type}: ${resource.title}`}
      accessibilityHint="Opens it. Touch and hold for more."
      accessibilityActions={[{ name: "longpress", label: "More" }]}
      onAccessibilityAction={() => onMenu(resource)}
      onPress={() => onOpen(resource)}
      onLongPress={() => onMenu(resource)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Thumb resource={resource} />
      <View style={styles.words}>
        <Text style={styles.title} numberOfLines={excerpt ? 1 : 2}>
          {resource.title}
        </Text>
        {excerpt ? (
          <Text style={styles.excerpt} numberOfLines={1}>
            {excerpt}
          </Text>
        ) : null}
        <Text style={styles.meta} numberOfLines={1}>
          {from.join("  ·  ")}
        </Text>
      </View>
    </Pressable>
  );
});

const useStyles = themedStyles((colors) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: THUMB + 16,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: radii.row + 8,
    borderCurve: "continuous",
  },
  pressed: { backgroundColor: colors.selection },
  thumb: {
    width: THUMB,
    height: THUMB,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.row,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: colors.fill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stroke,
  },
  favicon: { width: 26, height: 26, borderRadius: 6 },
  play: {
    position: "absolute",
    right: 5,
    bottom: 5,
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  words: { flex: 1, gap: 3 },
  title: { color: colors.content, fontSize: 16, lineHeight: 21, fontWeight: "600" },
  excerpt: { color: colors.muted, fontSize: 14, lineHeight: 19 },
  meta: { color: colors.faint, fontSize: 12, lineHeight: 16 },
}));
