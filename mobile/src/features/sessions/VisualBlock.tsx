import { useMemo, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { Collapsible } from "@/ui/Collapsible";
import { Icon } from "@/ui/Icon";
import { SideScroll } from "@/ui/SideScroll";
import { radii, themedStyles, useColors, withAlpha, type Palette } from "@/ui/theme";

import { tableColumnWidths } from "./markdownParser";
import { CheckRows } from "./ReplyRows";
import { parseVisual, type VisualNode, type VisualTone, type VisualTreeEntry } from "./shared/openui";
import { checklistKey } from "./visualChecks";

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
/** A minus sign or a dash before the number means the value went down. */
const CHANGE_DOWN = /^\s*[-−–]/;
/** The longest bar's share of the row; the rest is for its number. */
const BAR_SHARE = 85;

const METHOD_TONES: Record<string, VisualTone> = {
  GET: "info",
  POST: "success",
  PUT: "warning",
  PATCH: "warning",
  DELETE: "danger",
};

function toneColor(tone: VisualTone, colors: Palette): string {
  switch (tone) {
    case "neutral":
      return colors.content;
    case "info":
      return colors.accent;
    case "success":
      return colors.additions;
    case "warning":
      return colors.caution;
    case "danger":
      return colors.deletions;
  }
}

type RenderCode = (text: string, lang: string) => ReactNode;

/**
 * Fork (Hari, L-577): an agent's `openui` block drawn in the chat, as the
 * desktop's VisualAnswer. A block with nothing drawable (yet) stays as code, and
 * a button shows the code behind a drawn one.
 */
export function VisualBlock({ code, lang, renderCode }: { code: string; lang: string; renderCode: RenderCode }) {
  const styles = useStyles();
  const colors = useColors();
  const tree = useMemo(() => parseVisual(code), [code]);
  const [showCode, setShowCode] = useState(false);
  if (!tree) return renderCode(code, lang);
  const quiet = withAlpha(colors.content, 0.5);
  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <View style={styles.headerSide}>
          <Icon name="metrics" size={14} color={quiet} />
          <Text style={styles.headerText}>Visual</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: showCode }}
          hitSlop={10}
          onPress={() => setShowCode((shown) => !shown)}
          style={({ pressed }) => [styles.headerSide, styles.headerButton, pressed && styles.pressed]}
        >
          <Icon name="source" size={14} color={quiet} />
          <Text style={styles.headerText}>{showCode ? "Show visual" : "Show code"}</Text>
        </Pressable>
      </View>
      {showCode ? renderCode(code, lang) : <Visual node={tree} renderCode={renderCode} />}
    </View>
  );
}

function Visuals({ nodes, renderCode }: { nodes: VisualNode[]; renderCode: RenderCode }) {
  return nodes.map((node, index) => <Visual key={index} node={node} renderCode={renderCode} />);
}

function Badge({ text, tone }: { text: string; tone: VisualTone }) {
  const styles = useStyles();
  const color = toneColor(tone, useColors());
  return (
    <View style={[styles.badge, { backgroundColor: withAlpha(color, tone === "neutral" ? 0.08 : 0.14) }]}>
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

function Visual({ node, renderCode }: { node: VisualNode; renderCode: RenderCode }): ReactNode {
  const styles = useStyles();
  const colors = useColors();
  switch (node.kind) {
    case "stack":
      return node.direction === "row" ? (
        <View style={styles.rowStack}>
          {node.children.map((child, index) => (
            // Badges keep their own width; everything else shares the row.
            <View key={index} style={
                child.kind === "badge" ? null : [styles.rowItem, child.kind === "stat" && styles.rowStat]
              }
            >
              <Visual node={child} renderCode={renderCode} />
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.stack}>
          <Visuals nodes={node.children} renderCode={renderCode} />
        </View>
      );
    case "card":
      return (
        <View style={[styles.box, styles.card]}>
          {node.title ? <Text style={styles.cardTitle}>{node.title}</Text> : null}
          <Visuals nodes={node.children} renderCode={renderCode} />
        </View>
      );
    case "heading":
      return (
        <Text style={styles.heading} accessibilityRole="header">
          {node.text}
        </Text>
      );
    case "text":
      return (
        <Text style={[styles.text, node.muted && styles.quiet]} selectable>
          {node.text}
        </Text>
      );
    case "stat":
      return (
        <View style={[styles.box, styles.stat]}>
          <Text style={styles.small}>{node.label}</Text>
          <Text style={styles.statValue}>{node.value}</Text>
          {node.change ? (
            <Text
              style={[
                styles.change,
                { color: CHANGE_DOWN.test(node.change) ? colors.deletions : colors.additions },
              ]}
            >
              {node.change}
            </Text>
          ) : null}
        </View>
      );
    case "badge":
      return <Badge text={node.text} tone={node.tone} />;
    case "callout": {
      const color = toneColor(node.tone, colors);
      return (
        <View style={[styles.callout, { backgroundColor: withAlpha(color, 0.12) }]}>
          <Text style={[styles.text, { color }]} selectable>
            {node.text}
          </Text>
        </View>
      );
    }
    case "list":
      return (
        <View style={styles.list}>
          {node.items.map((item, index) => (
            <View key={index} style={styles.listItem}>
              <Text style={[styles.text, styles.marker]}>{node.ordered ? `${index + 1}.` : "•"}</Text>
              <Text style={[styles.text, styles.fill]} selectable>
                {item}
              </Text>
            </View>
          ))}
        </View>
      );
    case "flow": {
      const row = node.direction === "row";
      return (
        <View style={row ? styles.flowRow : styles.flowColumn}>
          {node.steps.map((step, index) => (
            // The arrow comes before the step, so a wrapped line never ends on one.
            <View key={index} style={row ? styles.flowStepRow : styles.flowStepColumn}>
              {index > 0 ? (
                <Icon
                  name={row ? "chevronRight" : "chevronDown"}
                  size={14}
                  color={withAlpha(colors.content, 0.4)}
                />
              ) : null}
              <View style={[styles.box, styles.step]}>
                <Text style={styles.cell}>{step}</Text>
              </View>
            </View>
          ))}
        </View>
      );
    }
    case "table":
      return <VisualTable rows={[node.columns, ...node.rows]} />;
    case "fields":
      return (
        <VisualTable
          rows={[
            ["Field", "Type", "Note"],
            ...node.rows.map((row) => [row.required ? `${row.name} *` : row.name, row.type, row.note]),
          ]}
          note={node.rows.some((row) => row.required) ? "* required" : undefined}
        />
      );
    case "bars": {
      const top = Math.max(...node.bars.map((bar) => bar.value), 0);
      return (
        <View style={styles.bars}>
          {node.bars.map((bar, index) => (
            <View key={index} style={styles.bar}>
              <Text style={[styles.cell, styles.barLabel]} numberOfLines={2}>
                {bar.label}
              </Text>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    { flexGrow: top > 0 ? Math.max(0, (bar.value / top) * BAR_SHARE) : 0 },
                  ]}
                />
                <Text style={[styles.cell, styles.number]}>
                  {bar.value.toLocaleString()}
                  {node.unit ? ` ${node.unit}` : ""}
                </Text>
                <View
                  style={{ flexGrow: top > 0 ? BAR_SHARE - Math.max(0, (bar.value / top) * BAR_SHARE) : BAR_SHARE }}
                />
              </View>
            </View>
          ))}
        </View>
      );
    }
    case "progress": {
      const share = Math.min(1, Math.max(0, node.value / node.max));
      return (
        <View
          style={styles.progress}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={node.label}
          accessibilityValue={{ min: 0, max: node.max, now: node.value }}
        >
          <View style={styles.spread}>
            <Text style={[styles.cell, styles.fill]}>{node.label}</Text>
            <Text style={[styles.small, styles.number]}>
              {node.value.toLocaleString()} / {node.max.toLocaleString()}
            </Text>
          </View>
          <View style={styles.meter}>
            <View style={[styles.meterFill, { width: `${share * 100}%` }]} />
          </View>
        </View>
      );
    }
    case "checklist":
      return (
        <View style={[styles.box, styles.checklist]}>
          <Text style={styles.cardTitle}>{node.title ?? "Checklist"}</Text>
          <CheckRows
            id={checklistKey(node.title, node.items)}
            items={node.items.map((item) => ({ done: false, label: item, content: item }))}
          />
        </View>
      );
    case "tabs":
      return <VisualTabs tabs={node.tabs} renderCode={renderCode} />;
    case "collapsible":
      return <VisualFold title={node.title} nodes={node.children} renderCode={renderCode} />;
    case "endpoint": {
      const color = toneColor(METHOD_TONES[node.method] ?? "neutral", colors);
      return (
        <View style={[styles.box, styles.endpoint]}>
          <View style={styles.endpointRow}>
            <View style={[styles.method, { backgroundColor: withAlpha(color, 0.14) }]}>
              <Text style={[styles.methodText, { color }]}>{node.method}</Text>
            </View>
            <Text style={[styles.mono, styles.fill]} selectable>
              {node.path}
            </Text>
            {node.auth ? (
              <View style={styles.headerSide}>
                <Icon name="lock" size={12} color={withAlpha(colors.content, 0.5)} />
                <Text style={styles.small}>{node.auth}</Text>
              </View>
            ) : null}
          </View>
          {node.summary ? <Text style={[styles.cell, styles.quiet]}>{node.summary}</Text> : null}
        </View>
      );
    }
    case "code":
      return renderCode(node.code, node.language ?? "");
    case "keyValue":
      return (
        <View style={[styles.box, styles.pairs]}>
          {node.pairs.map((pair, index) => (
            <View key={index} style={styles.pair}>
              <Text style={[styles.cell, styles.quiet, styles.pairKey]}>{pair.key}</Text>
              <Text style={[styles.cell, styles.fill]} selectable>
                {pair.value}
              </Text>
            </View>
          ))}
        </View>
      );
    case "tree":
      return (
        <View style={[styles.box, styles.tree]}>
          <TreeLevel entries={node.entries} />
        </View>
      );
    case "timeline":
      return (
        <View>
          {node.items.map((item, index) => {
            const last = index === node.items.length - 1;
            return (
              <View key={index} style={styles.moment}>
                <View style={styles.momentRail}>
                  <View style={styles.momentDot} />
                  {last ? null : <View style={styles.momentLine} />}
                </View>
                <View style={[styles.fill, !last && styles.momentGap]}>
                  <Text style={[styles.small, styles.number]}>{item.when}</Text>
                  <Text style={styles.text}>{item.what}</Text>
                </View>
              </View>
            );
          })}
        </View>
      );
  }
}

/** The first row is the header; wider tables scroll sideways. */
function VisualTable({ rows, note }: { rows: string[][]; note?: string }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const widths = useMemo(
    () =>
      tableColumnWidths(
        rows.map((row) => row.map((text) => [{ type: "text" as const, text }])),
        width - StyleSheet.hairlineWidth * 2,
      ),
    [rows, width],
  );
  return (
    <View style={styles.tableBlock}>
      <SideScroll
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        <View style={styles.table}>
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} style={[styles.tableRow, rowIndex === 0 ? styles.tableHead : styles.divider]}>
              {row.map((cell, cellIndex) => (
                <Text
                  key={cellIndex}
                  style={[
                    styles.cell,
                    styles.tableCell,
                    { width: widths[cellIndex] },
                    rowIndex === 0 && styles.tableHeadText,
                  ]}
                  selectable
                >
                  {cell}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </SideScroll>
      {note ? <Text style={styles.small}>{note}</Text> : null}
    </View>
  );
}

function VisualTabs({
  tabs,
  renderCode,
}: {
  tabs: { label: string; panel: VisualNode }[];
  renderCode: RenderCode;
}) {
  const styles = useStyles();
  const [picked, setPicked] = useState(0);
  // A tab that went away while streaming falls back to the first.
  const selected = picked < tabs.length ? picked : 0;
  const current = tabs[selected];
  return (
    <View style={styles.stack}>
      <SideScroll showsHorizontalScrollIndicator={false}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((tab, index) => (
            <Pressable
              key={index}
              accessibilityRole="tab"
              accessibilityState={{ selected: index === selected }}
              hitSlop={{ top: 5, bottom: 5 }}
              onPress={() => setPicked(index)}
              style={({ pressed }) => [
                styles.tab,
                index === selected && styles.tabSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.tabText, index === selected && styles.tabTextSelected]}>{tab.label}</Text>
            </Pressable>
          ))}
        </View>
      </SideScroll>
      {current ? <Visual key={selected} node={current.panel} renderCode={renderCode} /> : null}
    </View>
  );
}

function VisualFold({
  title,
  nodes,
  renderCode,
}: {
  title: string;
  nodes: VisualNode[];
  renderCode: RenderCode;
}) {
  const styles = useStyles();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.box}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((shown) => !shown)}
        style={({ pressed }) => [styles.foldTitle, pressed && styles.pressed]}
      >
        <Icon
          name={open ? "chevronDown" : "chevronRight"}
          size={16}
          color={withAlpha(colors.content, 0.45)}
        />
        <Text style={[styles.cardTitle, styles.fill]}>{title}</Text>
      </Pressable>
      <Collapsible open={open}>
        <View style={styles.foldBody}>
          <Visuals nodes={nodes} renderCode={renderCode} />
        </View>
      </Collapsible>
    </View>
  );
}

function TreeLevel({ entries }: { entries: VisualTreeEntry[] }) {
  const styles = useStyles();
  const colors = useColors();
  return entries.map((entry, index) => {
    const folder = entry.children.length > 0;
    return (
      <View key={index}>
        <View style={styles.treeRow}>
          <Icon
            name={folder ? "folder" : "file"}
            size={14}
            color={folder ? colors.accent : withAlpha(colors.content, 0.45)}
          />
          <Text style={[styles.mono, styles.fill]}>{entry.name}</Text>
        </View>
        {folder ? (
          <View style={styles.treeChildren}>
            <TreeLevel entries={entry.children} />
          </View>
        ) : null}
      </View>
    );
  });
}

const useStyles = themedStyles((colors) => ({
  block: { gap: 8 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerSide: { flexDirection: "row", alignItems: "center", gap: 6 },
  headerButton: { paddingVertical: 4 },
  headerText: { color: withAlpha(colors.content, 0.5), fontSize: 13 },
  pressed: { opacity: 0.6 },
  fill: { flex: 1, minWidth: 0 },
  stack: { gap: 10 },
  rowStack: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 8 },
  rowItem: { flexGrow: 1, flexShrink: 1, flexBasis: 130 },
  box: {
    borderRadius: radii.row,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: withAlpha(colors.content, 0.12),
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  card: { padding: 12, gap: 8 },
  cardTitle: { color: colors.content, fontSize: 15, lineHeight: 21, fontWeight: "600" },
  heading: { color: colors.content, fontSize: 17, lineHeight: 24, fontWeight: "600" },
  text: { color: colors.content, fontSize: 15, lineHeight: 22 },
  quiet: { color: withAlpha(colors.content, 0.6) },
  small: { color: withAlpha(colors.content, 0.55), fontSize: 13, lineHeight: 18 },
  number: { fontVariant: ["tabular-nums"] },
  // Numbers beside each other are equally tall, with or without a change.
  rowStat: { alignSelf: "stretch" },
  stat: { flexGrow: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  statValue: {
    color: colors.content,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  change: { fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  badge: { alignSelf: "flex-start", borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  callout: { borderRadius: 10, borderCurve: "continuous", paddingHorizontal: 12, paddingVertical: 9 },
  list: { gap: 4 },
  listItem: { flexDirection: "row", gap: 8 },
  marker: { minWidth: 14, color: colors.muted },
  flowRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  flowColumn: { gap: 6, alignItems: "flex-start" },
  flowStepRow: { flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" },
  flowStepColumn: { gap: 6, alignItems: "flex-start" },
  step: { flexShrink: 1, paddingHorizontal: 10, paddingVertical: 7 },
  cell: { color: colors.content, fontSize: 14, lineHeight: 20 },
  tableBlock: { gap: 6 },
  table: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stroke,
    borderRadius: 8,
    overflow: "hidden",
  },
  tableRow: { flexDirection: "row" },
  tableHead: { backgroundColor: withAlpha(colors.content, 0.05) },
  tableHeadText: { color: withAlpha(colors.content, 0.65), fontWeight: "600" },
  tableCell: { paddingHorizontal: 10, paddingVertical: 7, fontVariant: ["tabular-nums"] },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stroke },
  bars: { gap: 8 },
  bar: { flexDirection: "row", alignItems: "center", gap: 10 },
  barLabel: { width: "30%", color: withAlpha(colors.content, 0.7) },
  barTrack: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  barFill: { height: 10, borderRadius: radii.pill, backgroundColor: withAlpha(colors.accent, 0.8) },
  progress: { gap: 6 },
  spread: { flexDirection: "row", alignItems: "center", gap: 8 },
  meter: {
    height: 8,
    borderRadius: radii.pill,
    overflow: "hidden",
    backgroundColor: withAlpha(colors.content, 0.1),
  },
  meterFill: { height: "100%", borderRadius: radii.pill, backgroundColor: withAlpha(colors.accent, 0.8) },
  checklist: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 2 },
  tabs: { flexDirection: "row", gap: 4 },
  tab: { justifyContent: "center", minHeight: 36, paddingHorizontal: 12, borderRadius: radii.pill },
  tabSelected: { backgroundColor: colors.fill },
  tabText: { color: withAlpha(colors.content, 0.6), fontSize: 14, fontWeight: "500" },
  tabTextSelected: { color: colors.content },
  foldTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  foldBody: { gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  endpoint: { paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  endpointRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  method: { borderRadius: 6, borderCurve: "continuous", paddingHorizontal: 6, paddingVertical: 2 },
  methodText: { fontFamily: MONO, fontSize: 12, fontWeight: "600" },
  mono: { color: colors.content, fontFamily: MONO, fontSize: 13, lineHeight: 19 },
  pairs: { paddingHorizontal: 12, paddingVertical: 10, gap: 6 },
  pair: { flexDirection: "row", gap: 14 },
  pairKey: { width: "34%" },
  tree: { paddingHorizontal: 12, paddingVertical: 8 },
  treeRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 3 },
  treeChildren: {
    marginLeft: 7,
    paddingLeft: 12,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: withAlpha(colors.content, 0.2),
  },
  moment: { flexDirection: "row", gap: 12 },
  momentRail: { alignItems: "center", width: 8 },
  momentDot: {
    width: 8,
    height: 8,
    marginTop: 5,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.accent, 0.8),
  },
  momentLine: { flex: 1, width: StyleSheet.hairlineWidth * 2, backgroundColor: colors.rail },
  momentGap: { paddingBottom: 12 },
}));
