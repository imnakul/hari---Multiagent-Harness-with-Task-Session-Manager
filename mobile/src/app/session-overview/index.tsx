import { useLocalSearchParams } from "expo-router";

import { SessionOverviewScreen, type OverviewTab } from "@/features/sessions/SessionOverviewScreen";

const TABS: readonly OverviewTab[] = ["summary", "timeline", "bookmarks", "files", "tasks", "notes"];

// Fork (Hari, L-452): the read-only Session overview of one chat.
export default function SessionOverviewRoute() {
  const { conversationId, tab } = useLocalSearchParams<{ conversationId: string; tab?: string }>();
  const initialTab = TABS.find((value) => value === tab) ?? "summary";
  return <SessionOverviewScreen conversationId={conversationId ?? ""} initialTab={initialTab} />;
}
