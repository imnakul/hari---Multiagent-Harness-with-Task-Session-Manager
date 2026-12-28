import { router } from "expo-router";

import { CloudSyncPage } from "@/features/cloud/CloudSyncPage";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";

/** Fork (Hari, L-579): online sync, from an empty Resources list. */
export default function ResourcesSyncScreen() {
  usePlaceSwipes(() => router.back());
  return <CloudSyncPage />;
}
