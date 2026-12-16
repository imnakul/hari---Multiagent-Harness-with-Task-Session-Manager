import type { NativeCommandProvider } from "../../core/nativeCommands";
import { registerHarness, type HarnessAdapter } from "../../core/registry";
import { refreshAntigravityCliCatalog } from "./antigravityCliCatalog";
import { runAntigravityCliHelperPrompt } from "./antigravityCliHelper";
import { warmupAntigravityCliHelper } from "./antigravityCliHelperPool";
import { REPORT_COMMAND_LIST } from "./antigravityCliProtocol";
import {
  bindCliSession,
  cancelCliTurn,
  cliSessionCommands,
  compactCliContext,
  forgetCliSession,
  respondCliApproval,
  respondCliQuestion,
  sendCliTurn,
  stopCliSession,
  subscribeCliCommands,
} from "./antigravityCli";

/** The CLI's read-only reports plus the commands the live `agy acp` session lists. */
export const antigravityCliCommandProvider: NativeCommandProvider = {
  async discover(context) {
    const live = context.sessionId ? cliSessionCommands(context.sessionId) : undefined;
    return [...REPORT_COMMAND_LIST, ...(live ?? [])];
  },
  subscribe(context, onCommands) {
    const current = context.sessionId ? cliSessionCommands(context.sessionId) : undefined;
    if (current) onCommands([...REPORT_COMMAND_LIST, ...current]);
    return subscribeCliCommands((threadId, commands) => {
      if (threadId === context.sessionId) onCommands([...REPORT_COMMAND_LIST, ...commands]);
    });
  },
};

export const antigravityCliAdapter: HarnessAdapter = {
  id: "antigravity-cli",
  live: true,
  canSteer: false,
  commands: antigravityCliCommandProvider,
  sendTurn: sendCliTurn,
  compactContext: compactCliContext,
  steerTurn: async (): Promise<void> => {
    throw new Error(
      "Antigravity does not support steering a running turn; queue a follow-up instead.",
    );
  },
  respondApproval: respondCliApproval,
  respondQuestion: respondCliQuestion,
  cancelTurn: cancelCliTurn,
  stopSession: stopCliSession,
  forgetSession: forgetCliSession,
  bindSession: bindCliSession,
  refreshCatalog: refreshAntigravityCliCatalog,
  runHelperPrompt: runAntigravityCliHelperPrompt,
  // L-542: starts the warm helper process ahead of a helper call.
  warmupText: () => warmupAntigravityCliHelper(),
};

let registered = false;
export function ensureAntigravityCliRegistered(): void {
  if (registered) return;
  registerHarness(antigravityCliAdapter);
  registered = true;
}
