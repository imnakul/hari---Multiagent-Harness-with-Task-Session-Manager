import { spaceState, syncCloudSpace, useCloudSync } from "@/features/cloud/cloudSync";
import { CLOUD_SPACES } from "@/features/cloud/cloudSpaces";
import { useConnection } from "@/features/connection/ConnectionProvider";

import { resourceLink } from "./resourceFiles";

export type ResourceSync = {
  /** Something keeps this phone's copy up to date now. */
  linked: boolean;
  /** Connected to a computer whose Hari can't send Resources yet. */
  outdated: boolean;
  syncing: boolean;
  /** When it last matched the online copy; null without one. */
  syncedAt: number | null;
  error: string;
  refresh: () => Promise<void>;
};

/** Fork (Hari, L-579): how fresh the phone's library is, whichever way it syncs. */
export function useResourceSync(): ResourceSync {
  const { connected, catalog } = useConnection();
  const cloud = useCloudSync();
  const online = spaceState(cloud, "resources");
  const direct = connected && catalog.resources === true;
  return {
    linked: direct || cloud.on,
    outdated: connected && !catalog.resources,
    syncing: online.syncing,
    syncedAt: online.syncedAt,
    error: cloud.on ? online.error || cloud.error : "",
    async refresh() {
      const space = CLOUD_SPACES.find(({ id }) => id === "resources");
      const ways = [...(direct ? [resourceLink.sync()] : []), ...(cloud.on && space ? [syncCloudSpace(space)] : [])];
      const results = await Promise.allSettled(ways);
      const failed = results.find((result) => result.status === "rejected");
      // One way is enough.
      if (failed && results.every((result) => result.status === "rejected")) throw failed.reason;
    },
  };
}
