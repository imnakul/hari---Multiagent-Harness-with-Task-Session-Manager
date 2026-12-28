import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { HeaderButton, HeaderButtons } from "@/features/files/codeScreen";
import { dayLabel, EmptyBox, Label } from "@/features/learn/LearnParts";
import {
  confirmDelete,
  copyResource,
  copyResourceDetails,
  copyResourcePicture,
  shareResource,
} from "@/features/resources/resourceActions";
import { ResourceNotes, ResourceTags } from "@/features/resources/ResourceEdits";
import { coverMedia } from "@/features/resources/resourceFiles";
import { ResourceFileList, ResourcePicture } from "@/features/resources/ResourceFileViews";
import { ResourcePage } from "@/features/resources/ResourcePage";
import { TYPE_ICON } from "@/features/resources/ResourceRow";
import { useResources } from "@/features/resources/resourceStore";
import {
  analysisText,
  hostOf,
  isWebLink,
  SOURCE_LABELS,
  TYPE_META,
  type Resource,
} from "@/features/resources/shared/resourceModel";
import { Markdown } from "@/features/sessions/Markdown";
import { chooseLinkOpen } from "@/features/share/openLink";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { ChoiceSheet, type MenuAction } from "@/ui/ChoiceMenu";
import { Icon } from "@/ui/Icon";
import { KeyboardPage } from "@/ui/KeyboardPage";
import { radii, themedStyles, useColors } from "@/ui/theme";

function Section({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Label>{label}</Label>
      {children}
    </View>
  );
}

/** The item's link, which opens where the reader picks. */
function LinkButton({ url }: { url: string }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open ${url}`}
      onPress={() => chooseLinkOpen(url)}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
    >
      <Icon name="openLink" size={20} color={colors.accent} />
      <Text style={styles.linkText} numberOfLines={2} ellipsizeMode="middle">
        {url.replace(/^https?:\/\/(www\.)?/i, "")}
      </Text>
    </Pressable>
  );
}

function detailsOf({ type, url, repo, source, createdAt }: Resource): string {
  return [
    TYPE_META[type].label,
    hostOf(url),
    repo?.language,
    repo?.stars === undefined ? "" : `${repo.stars.toLocaleString()} stars`,
    `Saved ${dayLabel(createdAt)} from ${SOURCE_LABELS[source]}`,
  ]
    .filter(Boolean)
    .join("  ·  ");
}

// Fork (Hari, L-579): one saved item: its picture, what it says, the AI
// summary, and its notes and tags, which can be edited here.
export default function ResourceScreen() {
  const styles = useStyles();
  const colors = useColors();
  usePlaceSwipes(() => router.back());
  const { resourceId } = useLocalSearchParams<{ resourceId: string }>();
  const resource = useResources().items.find(({ id }) => id === resourceId);
  const [menuOpen, setMenuOpen] = useState(false);

  if (!resource) {
    return (
      <KeyboardPage>
        <EmptyBox title="This item isn’t here anymore" text="It was deleted, here or on another device." />
      </KeyboardPage>
    );
  }

  const { url, text, analysis } = resource;
  const description = resource.description ?? resource.repo?.description;
  // Its lines are paragraphs of their own; only the list stays together.
  const summary = analysisText(analysis).replace(/\n(?!- )/g, "\n\n");
  const menu: MenuAction[][] = [
    [
      { label: url ? "Copy link" : "Copy text", icon: "copy", onPress: () => void copyResource(resource) },
      { label: "Copy with details", icon: "clipboard", onPress: () => void copyResourceDetails(resource) },
      ...(coverMedia(resource)
        ? [{ label: "Copy picture", icon: "image" as const, onPress: () => void copyResourcePicture(resource) }]
        : []),
    ],
    [
      {
        label: "Delete",
        icon: "trash",
        destructive: true,
        onPress: () => confirmDelete(resource, () => router.back()),
      },
    ],
  ];

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderButtons>
              <HeaderButton icon="send" label="Share" onPress={() => void shareResource(resource)} />
              <HeaderButton icon="more" label="More" onPress={() => setMenuOpen(true)} />
            </HeaderButtons>
          ),
        }}
      />
      <KeyboardPage>
        <View style={styles.page}>
          <ResourcePicture resource={resource} />
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header" selectable>
              {resource.title}
            </Text>
            <View style={styles.details}>
              <Icon name={TYPE_ICON[resource.type]} size={16} color={colors.muted} />
              <Text style={styles.detailsText}>{detailsOf(resource)}</Text>
            </View>
          </View>
          {url && isWebLink(url) ? <LinkButton url={url} /> : null}
          {description ? (
            <Text style={styles.body} selectable>
              {description}
            </Text>
          ) : null}
          {text ? <Markdown text={text} /> : null}
          <ResourcePage resource={resource} />
          {summary ? (
            <Section label="AI summary">
              <Markdown text={summary} />
            </Section>
          ) : null}
          <ResourceNotes resource={resource} />
          <ResourceTags resource={resource} />
          <ResourceFileList resource={resource} />
          {resource.comments.length ? (
            <Section label="Comments">
              {resource.comments.map((comment) => (
                <View key={comment.id} style={styles.comment}>
                  <Text style={styles.body} selectable>
                    {comment.text}
                  </Text>
                  <Text style={styles.detailsText}>{dayLabel(comment.at)}</Text>
                </View>
              ))}
            </Section>
          ) : null}
        </View>
      </KeyboardPage>
      <ChoiceSheet open={menuOpen} title={resource.title} sections={menu} onClose={() => setMenuOpen(false)} />
    </>
  );
}

const useStyles = themedStyles((colors) => ({
  page: { gap: 20 },
  head: { gap: 8 },
  title: { color: colors.content, fontSize: 22, lineHeight: 28, fontWeight: "700" },
  details: { flexDirection: "row", gap: 8 },
  detailsText: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 18 },
  section: { gap: 8 },
  body: { color: colors.content, fontSize: 16, lineHeight: 24 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.card,
    borderCurve: "continuous",
    backgroundColor: colors.surface,
  },
  pressed: { transform: [{ scale: 0.96 }], opacity: 0.85 },
  linkText: { flex: 1, color: colors.accent, fontSize: 15, lineHeight: 20 },
  comment: { gap: 2 },
}));
