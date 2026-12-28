import { router } from "expo-router";

import { CloudSyncPage } from "@/features/cloud/CloudSyncPage";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";

/** Fork (Hari, L-565): online sync, from Learn's menu. */
export default function LearnSyncScreen() {
  usePlaceSwipes(() => router.back());
  return <CloudSyncPage />;
}
