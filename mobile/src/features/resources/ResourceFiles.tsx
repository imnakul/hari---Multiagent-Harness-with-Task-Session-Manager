import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { IconAction, Label } from "@/features/learn/LearnParts";
import { FullImageViewer } from "@/features/sessions/MessageAttachments";
import { Icon, type IconName } from "@/ui/Icon";
import { radii, themedStyles, useColors } from "@/ui/theme";

import { canSaveFiles, openResourceFile, saveResourceFile } from "./resourceActions";
import { AUTO_OPEN_BYTES, coverMedia, getResourceFile, useResourceFile, useResourcePreview } from "./resourceFiles";
import { formatBytes, mediaKind, type Resource, type ResourceMedia } from "./shared/resourceModel";

const FILE_ICON: Record<ReturnType<typeof mediaKind>, IconName> = { image: "image", video: "video", file: "file" };
const nameOf = (media: ResourceMedia): string => media.file.split("/").pop() ?? media.file;

/**
 * The item's picture, large: its small copy at once, then the picture itself
 * when it isn't big. Tap for full screen.
 */
export function ResourcePicture({ resource }: { resource: Resource }) {
  const media = coverMedia(resource);
  return media ? <Picture resource={resource} media={media} /> : null;
}

function Picture({ resource, media }: { resource: Resource; media: ResourceMedia }) {
  const styles = useStyles();
  const colors = useColors();
  const { id } = resource;
  const small = useResourcePreview(resource);
  const whole = useResourceFile(id, media);
  const [ratio, setRatio] = useState(16 / 10);
  const [viewing, setViewing] = useState(false);
  const auto = media.bytes <= AUTO_OPEN_BYTES;
  useEffect(() => {
    if (auto) void getResourceFile(id, media);
  }, [auto, id, media]);

  const uri = whole.status === "ready" ? whole.uri : small.uri;
  // Nothing to show and nothing under way: the file's own row says why.
  if (!uri && !small.loading && whole.status !== "loading") return null;
  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={`Picture of ${resource.title}`}
        accessibilityHint="Opens it full screen"
        disabled={!uri}
        onPress={() => {
          setViewing(true);
          void getResourceFile(id, media);
        }}
        style={({ pressed }) => [styles.picture, { aspectRatio: ratio }, pressed && styles.pressed]}
      >
        {uri ? (
          <Image
            source={{ uri }}
            // The same picture, sharper: no fade between the two.
            contentFit="contain"
            style={StyleSheet.absoluteFill}
            // A very tall one is cut to a readable height; full screen shows it all.
            onLoad={({ source }) => setRatio(Math.min(3, Math.max(0.75, source.width / Math.max(1, source.height))))}
          />
        ) : (
          <ActivityIndicator color={colors.muted} />
        )}
      </Pressable>
      {viewing ? <FullImageViewer uri={uri} name={nameOf(media)} onClose={() => setViewing(false)} /> : null}
    </>
  );
}

/** Every file of the item: open it, or keep a copy in Downloads. It is fetched when first needed. */
export function ResourceFileList({ resource }: { resource: Resource }) {
  const styles = useStyles();
  if (!resource.media.length) return null;
  return (
    <View style={styles.section}>
      <Label>{resource.media.length === 1 ? "File" : "Files"}</Label>
      <View style={styles.card}>
        {resource.media.map((media, index) => (
          <View key={media.file}>
            {index ? <View style={styles.divider} /> : null}
            <FileRow id={resource.id} media={media} />
          </View>
        ))}
      </View>
    </View>
  );
}

function FileRow({ id, media }: { id: string; media: ResourceMedia }) {
  const styles = useStyles();
  const colors = useColors();
  const state = useResourceFile(id, media);
  const loading = state.status === "loading";
  const name = nameOf(media);
  const size = formatBytes(media.bytes);
  const detail = loading
    ? `Getting it… ${Math.floor(state.progress * 100)}% of ${size}`
    : state.status === "failed"
      ? state.message
      : state.status === "ready"
        ? `${size} · on this phone`
        : size;
  return (
    <View style={styles.file}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${state.status === "failed" ? "Try again" : "Open"}: ${name}, ${detail}`}
        accessibilityState={{ busy: loading, disabled: loading }}
        disabled={loading}
        onPress={() => void openResourceFile(id, media)}
        style={({ pressed }) => [styles.fileOpen, pressed && styles.pressed]}
      >
        {loading ? (
          <ActivityIndicator size={22} color={colors.muted} />
        ) : (
          <Icon name={FILE_ICON[mediaKind(media.file)]} size={22} color={colors.muted} />
        )}
        <View style={styles.fileWords}>
          <Text style={styles.fileName} numberOfLines={1} ellipsizeMode="middle">
            {name}
          </Text>
          <Text
            style={[styles.fileDetail, state.status === "failed" && { color: colors.deletions }]}
            accessibilityLiveRegion={state.status === "failed" ? "polite" : "none"}
          >
            {detail}
          </Text>
        </View>
      </Pressable>
      {canSaveFiles ? (
        <IconAction
          icon="download"
          label={`Save ${name} to Downloads`}
          disabled={loading}
          onPress={() => void saveResourceFile(id, media)}
        />
      ) : null}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  picture: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.card,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: colors.fill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stroke,
  },
  pressed: { opacity: 0.7 },
  section: { gap: 8 },
  card: {
    borderRadius: radii.card,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: colors.surface,
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 50, backgroundColor: colors.stroke },
  file: { flexDirection: "row", alignItems: "center", paddingRight: 8 },
  fileOpen: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingLeft: 16,
    paddingVertical: 10,
  },
  fileWords: { flex: 1, gap: 2 },
  fileName: { color: colors.content, fontSize: 15, lineHeight: 20 },
  fileDetail: { color: colors.muted, fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
}));
