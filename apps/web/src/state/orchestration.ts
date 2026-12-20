import { ORCHESTRATION_V2_WS_METHODS } from "@t9.io/contracts";
import { createOrchestrationEnvironmentAtoms } from "@t9.io/client-runtime/state/orchestration";
import { createEnvironmentRpcCommand } from "@t9.io/client-runtime/state/runtime";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentShell } from "./shell";

export const orchestrationEnvironment = createOrchestrationEnvironmentAtoms(connectionAtomRuntime, {
  shellState: environmentShell.stateValueAtom,
});

export const threadTitlesRead = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:thread-titles-read",
  tag: ORCHESTRATION_V2_WS_METHODS.getThreadTitles,
});
