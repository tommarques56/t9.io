import { WS_METHODS } from "@t9.io/contracts";

import type { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand, createEnvironmentRpcQueryAtomFamily } from "./runtime.ts";

export function createCloudProjectEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    accountBind: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:account:bind",
      tag: WS_METHODS.accountBind,
    }),
    accountStatus: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:account:status",
      tag: WS_METHODS.accountStatus,
      staleTimeMs: 5_000,
    }),
    accountUnbind: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:account:unbind",
      tag: WS_METHODS.accountUnbind,
    }),
    cloudWorkspaceDescribe: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:cloud-workspace:describe",
      tag: WS_METHODS.cloudWorkspaceDescribe,
      staleTimeMs: 5_000,
    }),
    cloudWorkspaceList: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:cloud-workspace:list",
      tag: WS_METHODS.cloudWorkspaceList,
      staleTimeMs: 0,
    }),
    cloudWorkspaceBrowse: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:cloud-workspace:browse",
      tag: WS_METHODS.cloudWorkspaceBrowse,
      staleTimeMs: 0,
    }),
    cloudWorkspaceCreate: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:cloud-workspace:create",
      tag: WS_METHODS.cloudWorkspaceCreate,
    }),
    cloudWorkspaceOpen: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:cloud-workspace:open",
      tag: WS_METHODS.cloudWorkspaceOpen,
    }),
    cloudWorkspaceImportFile: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:cloud-workspace:import-file",
      tag: WS_METHODS.cloudWorkspaceImportFile,
    }),
    remoteDriveList: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:remote-drive:list",
      tag: WS_METHODS.remoteDriveList,
      staleTimeMs: 5_000,
    }),
    remoteDriveConnect: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:remote-drive:connect",
      tag: WS_METHODS.remoteDriveConnect,
    }),
    remoteDriveBrowse: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:remote-drive:browse",
      tag: WS_METHODS.remoteDriveBrowse,
      staleTimeMs: 0,
    }),
    remoteDriveOpen: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:remote-drive:open",
      tag: WS_METHODS.remoteDriveOpen,
    }),
    remoteDriveCreateFolder: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:remote-drive:create-folder",
      tag: WS_METHODS.remoteDriveCreateFolder,
    }),
    remoteDriveDisconnect: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:remote-drive:disconnect",
      tag: WS_METHODS.remoteDriveDisconnect,
    }),
    remoteDriveSync: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:remote-drive:sync",
      tag: WS_METHODS.remoteDriveSync,
    }),
    cloudVmList: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:cloud-vm:list",
      tag: WS_METHODS.cloudVmList,
      staleTimeMs: 5_000,
    }),
    cloudVmStart: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:cloud-vm:start",
      tag: WS_METHODS.cloudVmStart,
    }),
    cloudVmStop: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:cloud-vm:stop",
      tag: WS_METHODS.cloudVmStop,
    }),
    cloudVmStatus: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:cloud-vm:status",
      tag: WS_METHODS.cloudVmStatus,
      staleTimeMs: 2_000,
    }),
    cloudVmPush: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:cloud-vm:push",
      tag: WS_METHODS.cloudVmPush,
    }),
    billingStatus: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:billing:status",
      tag: WS_METHODS.billingStatus,
      staleTimeMs: 5_000,
    }),
    billingCheckout: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:billing:checkout",
      tag: WS_METHODS.billingCheckout,
    }),
  };
}
