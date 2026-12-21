import { createCloudProjectEnvironmentAtoms } from "@t9.io/client-runtime/state/cloud-projects";

import { connectionAtomRuntime } from "../connection/runtime";

export const cloudProjectEnvironment = createCloudProjectEnvironmentAtoms(connectionAtomRuntime);
