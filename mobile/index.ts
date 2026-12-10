// Fork (Hari, L-303): Expo Router's entry, plus the share sheet's background
// task (Headless JS), which Android runs with no window when Hari's code
// isn't running. Loaded only when the task runs.
import "expo-router/entry";
import { AppRegistry } from "react-native";

AppRegistry.registerHeadlessTask("HariShareSend", () => async () => {
  const { runShareTask } = await import("./src/features/share/shareHeadless");
  await runShareTask();
});

// Fork (Hari, L-494): a scheduled prompt's alarm (HariScheduleTask).
AppRegistry.registerHeadlessTask("HariScheduleRun", () => async (data: unknown) => {
  const { runScheduleTask } = await import("./src/features/schedules/scheduleRun");
  await runScheduleTask(data);
});
