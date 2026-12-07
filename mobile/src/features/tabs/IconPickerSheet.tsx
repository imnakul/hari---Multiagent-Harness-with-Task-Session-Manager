import { HugeiconsIcon } from "@hugeicons/react-native";
import { memo, useEffect, useMemo, useState, type ReactElement } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { Icon } from "@/ui/Icon";
import { ACCENTS, themedStyles, useColors, useScheme } from "@/ui/theme";
import { loadHugeCatalog, searchIcons, type HugeIcon } from "./hugeCatalog";
import {
  firstGrapheme,
  PLACE_ICON_COLORS,
  withColor,
  type PlaceIcon,
  type PlaceIconColor,
} from "./placeIcons";
import { TabSheet } from "./TabSheet";

const TILE = 48;
const GAP = 8;
const SIDE = 20;
/** The grid's height: about six rows, the rest of the sheet staying in view. */
const GRID_HEIGHT = 6 * (TILE + GAP);
const SWATCH = 32;

type Catalog = { kind: "loading" } | { kind: "ready"; icons: HugeIcon[] } | { kind: "failed" };

/**
 * Fork (Hari, L-412): picks a circle's icon on the arc: any free Hugeicon
 * (L-425: searchable, in a colour), an emoji, or none (the desktop's mascot).
 * Kept on this phone only. A colour tapped recolours the icon in use at once;
 * an icon tapped is saved in the colour shown.
 */
export function IconPickerSheet({
  open,
  name,
  current,
  onPick,
  onClose,
}: {
  open: boolean;
  /** The project or Sakha, for the title. */
  name: string;
  current: PlaceIcon | undefined;
  /** Undefined clears the icon. */
  onPick: (icon: PlaceIcon | undefined) => void;
  onClose: () => void;
}): ReactElement {
  const styles = useStyles();
  const colors = useColors();
  const scheme = useScheme();
  const { width } = useWindowDimensions();
  const [emoji, setEmoji] = useState("");
  const [query, setQuery] = useState("");
  const currentColor = current && current.kind !== "emoji" ? current.color : undefined;
  const [color, setColor] = useState<PlaceIconColor | undefined>(currentColor);
  const [catalog, setCatalog] = useState<Catalog>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  // Each opening starts from the icon in use.
  const [shownOpen, setShownOpen] = useState(open);
  if (shownOpen !== open) {
    setShownOpen(open);
    if (open) setColor(currentColor);
  }

  useEffect(() => {
    if (!open) return;
    let live = true;
    loadHugeCatalog().then(
      (icons) => live && setCatalog({ kind: "ready", icons }),
      () => live && setCatalog({ kind: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [open, attempt]);

  const shown = useMemo(
    () => (catalog.kind === "ready" ? searchIcons(catalog.icons, query) : []),
    [catalog, query],
  );
  const columns = Math.max(4, Math.floor((width - SIDE * 2 + GAP) / (TILE + GAP)));
  const tint = color ? ACCENTS[color][scheme] : colors.content;
  const selectedName = current?.kind === "huge" ? current.name : undefined;

  const choose = (icon: PlaceIcon | undefined) => {
    onPick(icon);
    onClose();
  };
  const pickColor = (next: PlaceIconColor | undefined) => {
    setColor(next);
    // The icon in use takes the colour now, the sheet staying open.
    if (current && current.kind !== "emoji") onPick(withColor(current, next));
  };
  const typed = firstGrapheme(emoji);

  return (
    <TabSheet
      open={open}
      title={`Icon for ${name}`}
      onClose={onClose}
      onClosed={() => {
        setEmoji("");
        setQuery("");
      }}
    >
      <View style={styles.content}>
        <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Icon colour">
          <Swatch
            fill={colors.content}
            label="Text colour"
            selected={color === undefined}
            onPress={() => pickColor(undefined)}
          />
          {PLACE_ICON_COLORS.map((key) => (
            <Swatch
              key={key}
              fill={ACCENTS[key][scheme]}
              label={ACCENTS[key].label}
              selected={color === key}
              onPress={() => pickColor(key)}
            />
          ))}
        </View>
        <View style={styles.search}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search icons"
            placeholderTextColor={colors.muted}
            keyboardAppearance={scheme}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search icons"
            style={styles.searchInput}
          />
        </View>
        <View style={styles.grid}>
          {catalog.kind === "loading" ? (
            <ActivityIndicator color={colors.muted} style={styles.state} accessibilityLabel="Loading icons" />
          ) : catalog.kind === "failed" ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setCatalog({ kind: "loading" });
                setAttempt((count) => count + 1);
              }}
              style={styles.state}
            >
              <Text style={styles.stateText}>{"Couldn't load icons. Tap to try again."}</Text>
            </Pressable>
          ) : (
            <FlatList
              key={columns}
              data={shown}
              numColumns={columns}
              keyExtractor={(icon) => icon.name}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.gridContent}
              initialNumToRender={columns * 7}
              maxToRenderPerBatch={columns * 4}
              windowSize={5}
              getItemLayout={(_, index) => ({
                length: TILE + GAP,
                offset: (TILE + GAP) * Math.floor(index / columns),
                index,
              })}
              ListEmptyComponent={<Text style={[styles.stateText, styles.state]}>No icons match.</Text>}
              renderItem={({ item }) => (
                <IconTile
                  icon={item}
                  tint={tint}
                  selected={item.name === selectedName}
                  onPick={() => choose(withColor({ kind: "huge", name: item.name, svg: item.svg }, color))}
                />
              )}
            />
          )}
        </View>
        <View style={styles.emojiRow}>
          <TextInput
            value={emoji}
            onChangeText={setEmoji}
            placeholder="Or type an emoji"
            placeholderTextColor={colors.muted}
            keyboardAppearance={scheme}
            returnKeyType="done"
            onSubmitEditing={() => typed && choose({ kind: "emoji", text: typed })}
            style={styles.emojiInput}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Use emoji"
            disabled={!typed}
            onPress={() => choose({ kind: "emoji", text: typed })}
            style={({ pressed }) => [styles.button, !typed && styles.disabled, pressed && styles.pressed]}
          >
            <Text style={styles.buttonLabel}>Use</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => choose(undefined)}
          style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
        >
          <Text style={styles.resetLabel}>Use mascot</Text>
        </Pressable>
      </View>
    </TabSheet>
  );
}

const IconTile = memo(function IconTile({
  icon,
  tint,
  selected,
  onPick,
}: {
  icon: HugeIcon;
  tint: string;
  selected: boolean;
  onPick: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={icon.words}
      accessibilityState={{ selected }}
      onPress={onPick}
      style={({ pressed }) => [styles.tile, selected && styles.tileSelected, pressed && styles.pressed]}
    >
      <HugeiconsIcon icon={icon.svg} size={24} color={tint} strokeWidth={1.75} />
    </Pressable>
  );
});

function Swatch({
  fill,
  label,
  selected,
  onPress,
}: {
  fill: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.swatchRing, selected && styles.swatchRingSelected, pressed && styles.pressed]}
    >
      <View style={[styles.swatch, { backgroundColor: fill }]} />
    </Pressable>
  );
}

const useStyles = themedStyles((colors) => ({
  content: { paddingHorizontal: SIDE, gap: 14, paddingBottom: 8 },
  swatches: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  swatchRing: {
    width: SWATCH + 8,
    height: SWATCH + 8,
    borderRadius: (SWATCH + 8) / 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  swatchRingSelected: { borderColor: colors.accent },
  swatch: { width: SWATCH, height: SWATCH, borderRadius: SWATCH / 2 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    backgroundColor: colors.surfaceRaised,
  },
  searchInput: { flex: 1, color: colors.content, fontSize: 16, paddingVertical: 0 },
  grid: { height: GRID_HEIGHT },
  gridRow: { gap: GAP, justifyContent: "center" },
  gridContent: { gap: GAP, paddingBottom: GAP },
  state: { paddingTop: 40, alignSelf: "center" },
  stateText: { color: colors.muted, fontSize: 15, textAlign: "center" },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: TILE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceRaised,
  },
  tileSelected: { borderWidth: 2, borderColor: colors.accent },
  pressed: { transform: [{ scale: 0.94 }], opacity: 0.85 },
  emojiRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  emojiInput: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 18,
    backgroundColor: colors.surfaceRaised,
    color: colors.content,
    fontSize: 17,
  },
  button: {
    height: 48,
    paddingHorizontal: 20,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  buttonLabel: { color: colors.inverse, fontSize: 16, fontWeight: "600" },
  disabled: { opacity: 0.4 },
  reset: { alignSelf: "center", paddingVertical: 10, paddingHorizontal: 16 },
  resetLabel: { color: colors.accent, fontSize: 16, fontWeight: "600" },
}));
