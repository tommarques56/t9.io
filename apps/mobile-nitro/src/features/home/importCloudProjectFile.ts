import { runAtomCommand, squashAtomCommandFailure } from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t9.io/client-runtime/state/shell";
import { T9UIKit } from "app-t9uikit";
import { msg } from "gt-i18n";

import { m } from "../../i18n/messages.ts";
import { t9Platform } from "../../platform/native.ts";
import { cloudProjectEnvironment } from "../../state/cloudProjects.ts";
import { projectEnvironment } from "../../state/projects.ts";
import { appAtomRegistry } from "../../state/registry.ts";

export async function importCloudProjectFile(project: EnvironmentProject): Promise<void> {
  const picker = new T9UIKit();
  const result = await picker.pickDocuments({
    selectionLimit: 1,
    includeVideos: false,
    maxImageBytes: 8 * 1024 * 1024,
    maxImageEdge: 2048,
    imageMimeTypes: [],
    maxVideoBytes: 0,
    shutterLabel: m(msg("Take Photo")),
    recordingLabel: m(msg("Recording video")),
    startVideoLabel: m(msg("Record video")),
    stopVideoLabel: m(msg("Stop recording video")),
  });
  const picked = result.attachments[0];
  if (picked === undefined) return;
  const contents = (await t9Platform().readCacheFile(picked.path)) ?? "";
  const relativePath = picked.name.trim() || "imported-file";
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
