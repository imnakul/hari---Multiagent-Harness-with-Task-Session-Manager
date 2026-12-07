import { View } from "react-native";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { themedStyles } from "@/ui/theme";

import { useUnreadSakhas } from "./sakhaSeen";
import { useWorkspace } from "./WorkspaceProvider";

/** Whether any sakha has a reply the user hasn't seen, for the drawer's button. */
export function useAnyUnreadSakha() {
  const { sakhas } = useWorkspace();
  const desktop = useConnection().pairing?.desktop.fingerprint;
  return useUnreadSakhas(desktop, sakhas).size > 0;
}

/** The unread dot on the drawer's menu button, at its top right. */
export function UnreadDot() {
  const styles = useStyles();
  return <View pointerEvents="none" style={styles.dot} />;
}

const useStyles = themedStyles((colors) => ({
  dot: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.background,
    backgroundColor: colors.accent,
  },
}));
