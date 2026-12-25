import type { ReactNode } from "react";
import { ModelControlPills, ModelPicker } from "../../sessions/ui/ModelPicker";
import { agentFor, isLearnProvider, LEARN_PROVIDERS } from "../model/prefs";
import { AccountChoice } from "./AccountChoice";
import { useLearnPage } from "./learnPage";

/** Who marks answers, replies and writes new questions. One choice for the page. */
export function AgentChoice(): ReactNode {
  const { agent, setAgent } = useLearnPage();
  return (
    <div className="flex min-w-0 items-center gap-1">
      <ModelPicker
        harness={agent.provider}
        model={agent.model}
        values={agent.settings}
        allowedHarnesses={LEARN_PROVIDERS}
        hideSettings
        side="bottom"
        variant="text"
        onChange={(harness, model) => {
          if (!isLearnProvider(harness)) return;
          const kept = harness === agent.provider ? agent.accountId : undefined;
          setAgent({ ...agentFor(harness, model), ...(kept ? { accountId: kept } : {}) });
        }}
        onSettingsChange={(settings) => setAgent({ ...agent, settings })}
      />
      <ModelControlPills
        harness={agent.provider}
        model={agent.model}
        values={agent.settings}
        variant="text"
        onSettingsChange={(settings) => setAgent({ ...agent, settings })}
      />
      <AccountChoice />
    </div>
  );
}
