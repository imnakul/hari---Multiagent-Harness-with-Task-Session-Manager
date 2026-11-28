import { Image } from "expo-image";
import type { ReactElement } from "react";

import { ProjectMascot } from "@/features/mascots/ProjectMascot";
import { useProjectLogo } from "./projectLogos";
import type { Project } from "./types";

/**
 * Fork (Hari, L-428): a project's logo from the desktop (picked there, or
 * found in the project's folder), else its mascot. The mascot shows while the
 * logo loads, and stays when it can't load.
 */
export function ProjectIcon({
  project,
  size = 18,
  active = false,
}: {
  project: Pick<Project, "id" | "path" | "color" | "mascot" | "logo">;
  size?: number;
  /** For the mascot: cycles its frames while a turn is in flight. */
  active?: boolean;
}): ReactElement {
  const logo = useProjectLogo(project);
  if (logo) {
    return (
      <Image
        source={{ uri: logo }}
        style={{ width: size, height: size }}
        contentFit="contain"
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <ProjectMascot project={project.path} color={project.color} name={project.mascot} size={size} active={active} />
  );
}
