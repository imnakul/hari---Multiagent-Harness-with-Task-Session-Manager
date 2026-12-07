import { Tabs } from "expo-router";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { HariTabBar } from "@/features/tabs/HariTabBar";
import { readTabsMemory, tabRoute } from "@/features/tabs/tabsMemory";

/**
 * Fork (Hari, L-412): the Tabs layout's five tabs, Sessions in the middle
 * (L-422: Share, Computer, Sessions, Recent (route `running`, L-427), More; Sakhas opens from More);
 * each loads on first visit and freezes when left. The scenes are clear, so
 * the wallpaper the root stack draws behind them shows through. The
 * navigator's own animation stays off, or no tab ever freezes: TabScreen
 * slides each tab in itself (see tabTransition.ts).
 */
export default function TabsLayout() {
  const fingerprint = useConnection().pairing?.desktop.fingerprint ?? "";
  return (
    <Tabs
      initialRouteName={tabRoute(readTabsMemory(fingerprint).tab)}
      tabBar={(props) => <HariTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        animation: "none",
        sceneStyle: { backgroundColor: "transparent" },
      }}
    >
      <Tabs.Screen name="share-tab" />
      <Tabs.Screen name="computer-tab" />
      <Tabs.Screen name="sessions" />
      <Tabs.Screen name="running" />
      <Tabs.Screen name="more" />
      {/* Fork (Hari, L-422): off the bar, opened from More. */}
      <Tabs.Screen name="sakhas" options={{ href: null }} />
    </Tabs>
  );
}
