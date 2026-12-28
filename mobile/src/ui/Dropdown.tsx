import { Text, type StyleProp, type ViewStyle } from "react-native";

import { ChoiceMenu } from "./ChoiceMenu";
import { Icon } from "./Icon";
import { radii, themedStyles, useColors } from "./theme";

export type DropdownOption<T extends string> = {
  value: T;
  label: string;
  /** How many items it holds, shown beside its name. */
  count?: number;
};

/** Fork (Hari, L-565, L-529): a button showing the picked option, which opens them all in a sheet. */
export function Dropdown<T extends string>({
  title,
  value,
  options,
  short,
  style,
  onChange,
}: {
  title: string;
  value: T;
  options: readonly DropdownOption<T>[];
  /** Shown for the first option, where its full name doesn’t fit. */
  short?: string;
  style?: StyleProp<ViewStyle>;
  onChange: (value: T) => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const picked = options.find((option) => option.value === value);
  const name = picked?.label ?? "";
  return (
    <ChoiceMenu
      label={picked?.count === undefined ? `${title}: ${name}` : `${title}: ${name}, ${picked.count}`}
      title={title}
      style={[styles.button, style]}
      actions={options.map((option) => ({
        label: option.count === undefined ? option.label : `${option.label} (${option.count})`,
        selected: option.value === value,
        onPress: () => onChange(option.value),
      }))}
    >
      <Text style={styles.label} numberOfLines={1}>
        {short && value === options[0]?.value ? short : name}
      </Text>
      {picked?.count === undefined ? null : <Text style={styles.count}>{picked.count}</Text>}
      <Icon name="chevronDown" size={14} color={colors.muted} />
    </ChoiceMenu>
  );
}

const useStyles = themedStyles((colors) => ({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    minWidth: 64,
    justifyContent: "space-between",
    paddingHorizontal: 12,
    borderRadius: radii.row,
    backgroundColor: colors.surface,
    flexShrink: 1,
  },
  label: { color: colors.content, fontSize: 14, fontWeight: "500", flexShrink: 1 },
  count: { color: colors.muted, fontSize: 14, fontVariant: ["tabular-nums"] },
}));
