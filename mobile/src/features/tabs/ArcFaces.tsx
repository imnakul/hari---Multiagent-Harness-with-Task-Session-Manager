import { HugeiconsIcon } from "@hugeicons/react-native";
import type { ReactNode } from "react";
import { Text } from "react-native";

import { PixelMascot } from "@/features/mascots/PixelMascot";
import { ProjectIcon } from "@/features/workspace/ProjectIcon";
import type { Sakha, Project } from "@/features/workspace/types";
import { Icon, type IconName } from "@/ui/Icon";
import { ACCENTS, themedStyles, useColors, useScheme } from "@/ui/theme";
import type { PlaceIcon, PlaceIconColor } from "./placeIcons";

const ICON = 26;
const MASCOT = 32;

/** Fork (Hari, L-412): the arc's first circle, every project or Sakha. */
export function AllFace({ icon, size = ICON }: { icon: IconName; size?: number }) {
  const colors = useColors();
  return <Icon name={icon} size={size} color={colors.content} />;
}

/** The icon or emoji chosen on the phone, else what the desktop shows. */
export function PlaceFace({
  icon,
  fallback,
  iconSize = ICON,
}: {
  icon: PlaceIcon | undefined;
  fallback: ReactNode;
  /** For a chosen icon, and an emoji drawn to match. */
  iconSize?: number;
}) {
  const styles = useStyles();
  const tint = useIconTint(icon?.kind === "emoji" ? undefined : icon?.color);
  if (icon?.kind === "icon") return <Icon name={icon.name} size={iconSize} color={tint} />;
  if (icon?.kind === "huge") return <HugeiconsIcon icon={icon.svg} size={iconSize} color={tint} strokeWidth={1.75} />;
  if (icon?.kind === "emoji") return <Text style={[styles.emoji, iconSize !== ICON && { fontSize: iconSize, lineHeight: iconSize + 6 }]}>{icon.text}</Text>;
  return <>{fallback}</>;
}

/** Fork (Hari, L-425): an icon's chosen colour in this scheme's shade, else the text colour. */
export function useIconTint(color: PlaceIconColor | undefined): string {
  const colors = useColors();
  const scheme = useScheme();
  return color ? ACCENTS[color][scheme] : colors.content;
}

export function ProjectFace({
  project,
  icon,
  size = MASCOT,
  iconSize,
}: {
  project: Project;
  icon: PlaceIcon | undefined;
  size?: number;
  iconSize?: number;
}) {
  return (
    <PlaceFace
      icon={icon}
      iconSize={iconSize}
      fallback={<ProjectIcon project={project} size={size} />}
    />
  );
}

export function SakhaFace({ sakha, icon, size = MASCOT }: { sakha: Sakha; icon: PlaceIcon | undefined; size?: number }) {
  return (
    <PlaceFace
      icon={icon}
      fallback={<PixelMascot name={sakha.mascot} color={sakha.color} status={sakha.status} size={size} centered />}
    />
  );
}

const useStyles = themedStyles(() => ({
  emoji: { fontSize: 28, lineHeight: 34, textAlign: "center" },
}));
