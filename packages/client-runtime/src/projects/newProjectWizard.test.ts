import { describe, expect, it } from "vite-plus/test";

import {
  canSubmitNewProject,
  DEFAULT_NEW_PROJECT_WIZARD,
  nextNewProjectFields,
} from "./newProjectWizard.ts";

describe("newProjectWizard", () => {
  it("requires a machine for a local folder and GitHub for a microVM", () => {
    expect(nextNewProjectFields("local").needsMachine).toBe(true);
    expect(nextNewProjectFields("microvm").needsGithub).toBe(true);
    expect(
      canSubmitNewProject(
        { ...DEFAULT_NEW_PROJECT_WIZARD, environmentId: "env-1", newFolderName: "demo" },
        false,
      ),
    ).toBe(true);
    expect(
      canSubmitNewProject(
        { ...DEFAULT_NEW_PROJECT_WIZARD, where: "cloud", newFolderName: "demo" },
        false,
      ),
    ).toBe(false);
  });
});
