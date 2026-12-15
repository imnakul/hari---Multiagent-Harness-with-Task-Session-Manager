import * as Icons from "../../../shared/ui/icons";
import type { IconComponent } from "../../../shared/ui/icons";
import {
  SKILL_TYPE_ICON,
  isSkillIconId,
  type SkillIconId,
  type SkillType,
  type SkillTypeStore,
} from "../model/skillTypes";

/**
 * Fork (L-521): the drawn icon behind each id in `SKILL_ICON_IDS`. Keep both
 * lists in step — `skillIcons.test.ts` fails if an id has no icon here.
 */
export const SKILL_ICONS: Readonly<Record<SkillIconId, IconComponent>> = {
  palette: Icons.Palette,
  "paint-bucket": Icons.PaintBucket,
  layers: Icons.Layers,
  frame: Icons.Frame,
  image: Icons.Image,
  whiteboard: Icons.Whiteboard,
  "pencil-draw": Icons.PencilDraw,
  "pen-line": Icons.PenLine,
  play: Icons.Play,
  zap: Icons.Zap,
  wand: Icons.WandSparkles,
  sparkles: Icons.Sparkles,
  code: Icons.Code,
  terminal: Icons.Terminal,
  "file-script": Icons.FileScript,
  cloud: Icons.Cloud,
  globe: Icons.Globe,
  internet: Icons.Internet,
  "smart-phone": Icons.SmartPhone,
  laptop: Icons.Laptop,
  computer: Icons.Computer,
  "app-window": Icons.AppWindow,
  "git-pull-request": Icons.GitPullRequest,
  "git-branch": Icons.GitBranch,
  "git-merge": Icons.GitMerge,
  "git-compare": Icons.GitCompare,
  shield: Icons.Shield,
  search: Icons.Search,
  bulb: Icons.Bulb,
  "ai-idea": Icons.AiIdea,
  "ai-chat": Icons.AiChat,
  bot: Icons.Bot,
  target: Icons.Target,
  flag: Icons.Flag,
  gauge: Icons.Gauge,
  "list-bullet": Icons.ListBullet,
  "list-filter": Icons.ListFilter,
  settings: Icons.Settings,
  sliders: Icons.SlidersHorizontal,
  wrench: Icons.Wrench,
  file: Icons.File,
  "file-diff": Icons.FileDiff,
  folder: Icons.Folder,
  note: Icons.StickyNote,
  quote: Icons.Quote,
  message: Icons.MessageSquare,
  bookmark: Icons.Bookmark,
  star: Icons.Star,
  tag: Icons.Tag,
  clock: Icons.Clock,
  lock: Icons.Lock,
  share: Icons.Share,
  download: Icons.Download,
  archive: Icons.Archive,
  inbox: Icons.Inbox,
  keyboard: Icons.Keyboard,
  activity: Icons.Activity,
  grid: Icons.Grid,
  eye: Icons.Eye,
};

/**
 * The icon to draw for one skill: the user's choice, then the AI helper's,
 * then the type's own icon. An id MonoCode does not know is ignored, so a
 * made-up answer can never leave a row without a picture.
 */
export function skillIconFor(
  name: string,
  stored: SkillTypeStore,
  type: SkillType,
): IconComponent {
  const mine = stored.icons[name];
  if (isSkillIconId(mine)) return SKILL_ICONS[mine];
  const auto = stored.auto[name]?.icon;
  if (isSkillIconId(auto)) return SKILL_ICONS[auto];
  return SKILL_ICONS[SKILL_TYPE_ICON[type]];
}
