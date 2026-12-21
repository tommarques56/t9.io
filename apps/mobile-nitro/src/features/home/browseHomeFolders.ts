import { driveProviderForWhere } from "@t9.io/client-runtime/projects/home-projects";
import type { NewProjectWhere } from "@t9.io/client-runtime/projects/new-project-wizard";
import { executeAtomQuery } from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentId } from "@t9.io/contracts";

import { cloudProjectEnvironment } from "../../state/cloudProjects.ts";
import { filesystemEnvironment } from "../../state/filesystem.ts";
import { appAtomRegistry } from "../../state/registry.ts";

export async function browseHomeFolders(input: {
  readonly where: NewProjectWhere;
  readonly browsePath: string;
  readonly environmentId: EnvironmentId | null;
  readonly cloudEnvironmentId: EnvironmentId | null;
  readonly signedIn: boolean;
}): Promise<{
  readonly parentPath: string;
  readonly entries: ReadonlyArray<{ name: string; fullPath: string }>;
} | null> {
  if (input.where === "local") {
    if (input.environmentId === null) return null;
    const result = await executeAtomQuery(
      appAtomRegistry,
      filesystemEnvironment.browse({
        environmentId: input.environmentId,
        input: { partialPath: input.browsePath },
      }),
      { label: "Browse local folders", reportFailure: false, refresh: true },
    );
    if (result._tag === "Failure") throw new Error("browse-failed");
    return { parentPath: result.value.parentPath, entries: result.value.entries };
  }
  if (input.cloudEnvironmentId === null || !input.signedIn) return null;
  if (input.where === "cloud") {
    const result = await executeAtomQuery(
      appAtomRegistry,
      cloudProjectEnvironment.cloudWorkspaceBrowse({
        environmentId: input.cloudEnvironmentId,
        input: input.browsePath === "~/" ? {} : { partialPath: input.browsePath },
      }),
      { label: "Browse cloud folders", reportFailure: false, refresh: true },
    );
    if (result._tag === "Failure") throw new Error("browse-failed");
    return { parentPath: result.value.parentPath, entries: result.value.entries };
  }
  const provider = driveProviderForWhere(input.where);
  if (provider === null) return null;
  const result = await executeAtomQuery(
    appAtomRegistry,
    cloudProjectEnvironment.remoteDriveBrowse({
      environmentId: input.cloudEnvironmentId,
      input: { provider, folderId: input.browsePath === "~/" ? "root" : input.browsePath },
    }),
    { label: "Browse drive folders", reportFailure: false, refresh: true },
  );
  if (result._tag === "Failure") throw new Error("browse-failed");
  return { parentPath: result.value.folderId, entries: result.value.entries };
}
