import { useLocalSearchParams } from "expo-router";

import { ModelOptions } from "@/features/models/ModelPicker";
import { sakhaConversationId } from "@/features/workspace/WorkspaceProvider";

// The Sakha's model options and access, pushed from its model list.
export default function SakhaModelOptionsScreen() {
  const { sakhaId } = useLocalSearchParams<{ sakhaId: string }>();
  return <ModelOptions projectId="" sessionId={sakhaConversationId(sakhaId)} />;
}
