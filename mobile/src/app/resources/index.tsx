import { router, Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { FlatList, Platform, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderButton, HeaderButtons } from "@/features/files/codeScreen";
import { EmptyBox, TextButton } from "@/features/learn/LearnParts";
import { Chip } from "@/features/pc/ComputerParts";
import {
  confirmDelete,
  copyResource,
  copyResourceDetails,
  shareResource,
} from "@/features/resources/resourceActions";
import { ResourceRow } from "@/features/resources/ResourceRow";
import { loadResources, useResources } from "@/features/resources/resourceStore";
import {
  inGroup,
  isWebLink,
  NO_FILTERS,
  RESOURCE_GROUPS,
  RESOURCE_TYPES,
  searchResources,
  tagCounts,
  TYPE_META,
  type Resource,
  type ResourceGroup,
  type ResourceType,
} from "@/features/resources/shared/resourceModel";
import { useResourceSync, type ResourceSync } from "@/features/resources/useResourceSync";
import { chooseLinkOpen } from "@/features/share/openLink";
import { SidebarButton, usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { ChoiceSheet, type MenuAction } from "@/ui/ChoiceMenu";
import { Dropdown } from "@/ui/Dropdown";
import { Icon } from "@/ui/Icon";
import { showNotice } from "@/ui/notices";
import { radii, themedStyles, useColors } from "@/ui/theme";

/** The most used tags offered as filters. */
const TAGS_SHOWN = 20;

type Filter = { type: ResourceType | null; tag: string | null };
const NO_FILTER: Filter = { type: null, tag: null };

/** Why the list may be behind, in one line; null when it is up to date. */
function staleLine({ linked, outdated, error }: ResourceSync): string | null {
  if (error) return error;
  if (outdated && !linked) return "Update Hari on your computer to see new items here.";
  if (!linked) return "Computer not connected. Showing what this phone saved; changes go across when it’s back.";
  return null;
}

/** Nothing saved here yet: what to do about it. */
function Nothing({ sync }: { sync: ResourceSync }) {
  if (sync.linked && !sync.error) {
    return (
      <EmptyBox
        title={sync.syncing ? "Getting your library…" : "Nothing saved yet"}
        text={
          sync.syncing
            ? undefined
            : "Save pages, pictures and text in Resources on your computer, or share something from any app here to “Save to Resources”. If your computer has items already, turn Resources on there, in Settings → Connections → Online sync."
        }
      />
    );
  }
  return (
    <EmptyBox
      title="Your library isn’t on this phone yet"
      text={
        sync.error ||
        (sync.outdated
          ? "Update Hari on your computer, or set up online sync."
          : "Connect to your computer once, or set up online sync to have it without the computer.")
      }
    >
      <TextButton label="Set up online sync" onPress={() => router.push("/resources/sync")} />
    </EmptyBox>
  );
}

// Fork (Hari, L-579): the Resources library on the phone, newest first, with a
// picture for each. It is the phone's own copy, so it opens without the
// computer. Tap for the item; touch and hold for its menu.
export default function ResourcesScreen() {
  const styles = useStyles();
  const colors = useColors();
  usePlaceSwipes();
  const { bottom } = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const android = Platform.OS === "android";
  const { items, error } = useResources();
  const sync = useResourceSync();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<ResourceGroup>("all");
  const [filter, setFilter] = useState(NO_FILTER);
  const [filtering, setFiltering] = useState(false);
  const [menu, setMenu] = useState<{ open: boolean; resource: Resource | null }>({ open: false, resource: null });
  const [refreshing, setRefreshing] = useState(false);

  // Typing stays quick while a long list is searched.
  const needle = useDeferredValue(query);
  const shown = useMemo(
    () =>
      searchResources(items, needle, group, {
        ...NO_FILTERS,
        types: filter.type ? [filter.type] : [],
        tags: filter.tag ? [filter.tag] : [],
      }),
    [items, needle, group, filter],
  );
  const groups = useMemo(
    () =>
      RESOURCE_GROUPS.map(({ id, label }) => ({
        value: id,
        label: id === "all" ? "All types" : label,
        count: items.filter((item) => inGroup(item, id)).length,
      })),
    [items],
  );
  const filtered = filter.type !== null || filter.tag !== null;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await sync.refresh();
    } catch (reason) {
      showNotice("Couldn’t sync", reason instanceof Error ? reason.message : String(reason), "error");
    }
    setRefreshing(false);
  };

  const filters: MenuAction[][] = filtering
    ? [
        filtered ? [{ label: "Clear filters", icon: "close", onPress: () => setFilter(NO_FILTER) }] : [],
        RESOURCE_TYPES.filter((type) => items.some((item) => item.type === type)).map((type) => ({
          label: TYPE_META[type].plural,
          selected: filter.type === type,
          onPress: () => setFilter({ ...filter, type: filter.type === type ? null : type }),
        })),
        tagCounts(items)
          .slice(0, TAGS_SHOWN)
          .map(({ tag, count }) => ({
            label: `#${tag} (${count})`,
            selected: filter.tag === tag,
            onPress: () => setFilter({ ...filter, tag: filter.tag === tag ? null : tag }),
          })),
      ]
    : [];

  const actions = (resource: Resource): MenuAction[][] => {
    const { url } = resource;
    return [
      [
        ...(url && isWebLink(url)
          ? [{ label: "Open link", icon: "openLink" as const, onPress: () => chooseLinkOpen(url) }]
          : []),
        { label: url ? "Copy link" : "Copy text", icon: "copy", onPress: () => void copyResource(resource) },
        { label: "Copy with details", icon: "clipboard", onPress: () => void copyResourceDetails(resource) },
        { label: "Share", icon: "send", onPress: () => void shareResource(resource) },
      ],
      [{ label: "Delete", icon: "trash", destructive: true, onPress: () => confirmDelete(resource) }],
    ];
  };

  const stale = items.length ? staleLine(sync) : null;
  const header = (
    <View style={styles.top}>
      <Dropdown title="Type" value={group} options={groups} style={styles.group} onChange={setGroup} />
      {filtered ? (
        <View style={styles.filters}>
          {filter.type ? (
            <Chip label={`${TYPE_META[filter.type].plural}  ✕`} onPress={() => setFilter({ ...filter, type: null })} />
          ) : null}
          {filter.tag ? (
            <Chip label={`#${filter.tag}  ✕`} onPress={() => setFilter({ ...filter, tag: null })} />
          ) : null}
        </View>
      ) : null}
      {stale ? (
        <View style={styles.stale} accessibilityLiveRegion="polite">
          <Icon name={sync.error ? "info" : "computerOff"} size={18} color={colors.muted} />
          <Text style={styles.staleText}>{stale}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placeholder: "Search resources",
            hideWhenScrolling: false,
            onChangeText: (event) => setQuery(event.nativeEvent.text),
          },
          headerRight: () => (
            <HeaderButtons>
              <HeaderButton icon="filter" label="Filter by type or tag" on={filtered} onPress={() => setFiltering(true)} />
              <SidebarButton />
            </HeaderButtons>
          ),
        }}
      />
      <FlatList
        data={shown}
        keyExtractor={({ id }) => id}
        renderItem={({ item }) => (
          <ResourceRow
            resource={item}
            onOpen={({ id }) => router.push({ pathname: "/resources/[resourceId]", params: { resourceId: id } })}
            onMenu={(resource) => setMenu({ open: true, resource })}
          />
        )}
        ListHeaderComponent={items.length ? header : null}
        ListEmptyComponent={
          error ? (
            <EmptyBox title="Couldn’t open your library" text={error}>
              <TextButton label="Try again" onPress={loadResources} />
            </EmptyBox>
          ) : items.length ? (
            <EmptyBox title="No matches" text="Try other words, or another kind of item." />
          ) : (
            <Nothing sync={sync} />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            progressViewOffset={android ? headerHeight : undefined}
            tintColor={colors.muted}
            colors={[colors.muted]}
          />
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={12}
        showsVerticalScrollIndicator={false}
        // As SettingsPage: Android has no automatic insets under a see-through header.
        contentInsetAdjustmentBehavior={android ? "never" : "automatic"}
        contentContainerStyle={[
          styles.list,
          { paddingTop: android ? headerHeight + 12 : 12, paddingBottom: bottom + 40 },
        ]}
      />
      <ChoiceSheet open={filtering} title="Show only" sections={filters} onClose={() => setFiltering(false)} />
      <ChoiceSheet
        open={menu.open}
        title={menu.resource?.title ?? ""}
        sections={menu.resource ? actions(menu.resource) : []}
        onClose={() => setMenu({ ...menu, open: false })}
      />
    </>
  );
}

const useStyles = themedStyles((colors) => ({
  list: { paddingHorizontal: 12 },
  top: { gap: 10, paddingBottom: 8 },
  group: { alignSelf: "flex-start", marginHorizontal: 8 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 8 },
  stale: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.card,
    borderCurve: "continuous",
    backgroundColor: colors.surface,
  },
  staleText: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 18 },
}));
