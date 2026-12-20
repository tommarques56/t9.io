import { createEnvironmentCatalogAtoms } from "@t9.io/client-runtime/state/connections";

import { connectionAtomRuntime } from "../connection/runtime.ts";

export const environmentCatalog = createEnvironmentCatalogAtoms(connectionAtomRuntime);
