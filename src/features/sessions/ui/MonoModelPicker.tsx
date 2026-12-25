import {
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { hasInteractiveClaudeDiagnostics } from "../../../integrations/harness/providers/claude/claudeInteractive";
import {
  interactiveTerminalFor,
  interactiveTerminalRevision,
  subscribeInteractiveTerminals,
} from "../../../integrations/harness/providers/claude/claudeInteractiveTerminal";
import { ClaudeInteractiveTerminal } from "./ClaudeInteractiveTerminal";
import { ModelPicker } from "./ModelPicker";

/**
 * Fork (L-569): the model picker in a Mono's chat, with the Claude mode
 * switch and the way to Claude's own terminal that a normal chat has.
 */
export function MonoModelPicker({
  sessionId,
  busy,
  ...picker
}: Omit<ComponentProps<typeof ModelPicker>, "claudeExecution"> & {
  sessionId: string;
  busy: boolean;
}): ReactNode {
  const [terminalOpen, setTerminalOpen] = useState(false);
  useSyncExternalStore(
    subscribeInteractiveTerminals,
    interactiveTerminalRevision,
  );
  const live = !!interactiveTerminalFor(sessionId);
  const diagnostics = hasInteractiveClaudeDiagnostics(sessionId);
  // A terminal that ended must not open again by itself with the next one.
  if (terminalOpen && !live && !diagnostics) setTerminalOpen(false);
  const open = (): void => setTerminalOpen(true);
  return (
    <>
      {terminalOpen && picker.harness === "claude" ? (
        <ClaudeInteractiveTerminal
          sessionId={sessionId}
          onClose={() => setTerminalOpen(false)}
        />
      ) : null}
      <ModelPicker
        {...picker}
        claudeExecution={{
          disabled: busy,
          onOpenTerminal: live ? open : undefined,
          onOpenDiagnostics: diagnostics ? open : undefined,
        }}
      />
    </>
  );
}
