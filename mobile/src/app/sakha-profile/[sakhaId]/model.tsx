import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { ModelList } from "@/features/models/ModelPicker";
import { sakhaConversationId } from "@/features/workspace/WorkspaceProvider";

// The Sakha's model, picked from every provider's, pushed inside its profile
// rather than in a sheet of its own; searched from the header.
export default function SakhaModelScreen() {
  const { sakhaId } = useLocalSearchParams<{ sakhaId: string }>();
  const [query, setQuery] = useState("");
  return (
    <>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placeholder: "Find a model",
            hideWhenScrolling: false,
            autoCapitalize: "none",
            onChangeText: (event) => setQuery(event.nativeEvent.text),
          },
        }}
      />
      <ModelList
        projectId=""
        sessionId={sakhaConversationId(sakhaId)}
        query={query}
        onOpenOptions={() =>
          router.push({ pathname: "/sakha-profile/[sakhaId]/model-options", params: { sakhaId } })
        }
      />
    </>
  );
}
