import { runAtomCommand, squashAtomCommandFailure } from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t9.io/client-runtime/state/shell";
import { getMessages, msg } from "gt-react-native";

import { cloudProjectEnvironment } from "../../state/cloudProjects";
import { projectEnvironment } from "../../state/projects";
import { appAtomRegistry } from "../../state/atom-registry";

export async function importCloudProjectFile(project: EnvironmentProject): Promise<void> {
  const m = await getMessages();
  const { getDocumentAsync } = await import("expo-document-picker");
  const picked = await getDocumentAsync({ multiple: false, copyToCacheDirectory: true });
  if (picked.canceled || picked.assets[0] === undefined) return;
  const asset = picked.assets[0];
  const { File } = await import("expo-file-system");
  const file = new File(asset.uri);
  const contents = await file.text();
  const relativePath = asset.name.trim() || "imported-file";
  const imported = await runAtomCommand(
    appAtomRegistry,
    cloudProjectEnvironment.cloudWorkspaceImportFile,
    {
      environmentId: project.environmentId,
      input: { projectId: project.id, relativePath, contents, encoding: "utf8" },
    },
    { label: "Import cloud file", reportFailure: false },
  );
  if (imported._tag === "Failure") {
    const written = await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.writeFile,
      {
        environmentId: project.environmentId,
        input: { cwd: project.workspaceRoot, relativePath, contents },
      },
      { label: "Write project file", reportFailure: false },
    );
    if (written._tag === "Failure") {
      throw squashAtomCommandFailure(written) ?? new Error(m(msg("Could not import the file.")));
    }
  }
}
