export type NewProjectWhere = "local" | "cloud" | "google-drive" | "icloud" | "dropbox" | "microvm";

export type NewProjectWizardState = {
  readonly where: NewProjectWhere;
  readonly environmentId: string | null;
  readonly folderPath: string;
  readonly newFolderName: string;
  readonly createNewFolder: boolean;
  readonly githubRepository: string;
  readonly githubBranch: string;
};

export const DEFAULT_NEW_PROJECT_WIZARD: NewProjectWizardState = {
  where: "local",
  environmentId: null,
  folderPath: "",
  newFolderName: "",
  createNewFolder: true,
  githubRepository: "",
  githubBranch: "main",
};

export function nextNewProjectFields(where: NewProjectWhere): {
  readonly needsMachine: boolean;
  readonly needsFolder: boolean;
  readonly needsGithub: boolean;
  readonly needsAccount: boolean;
} {
  return {
    needsMachine: where === "local",
    needsFolder: where !== "microvm",
    needsGithub: where === "microvm",
    needsAccount: where !== "local",
  };
}

export function canSubmitNewProject(state: NewProjectWizardState, signedIn: boolean): boolean {
  const fields = nextNewProjectFields(state.where);
  if (fields.needsAccount && !signedIn) return false;
  if (fields.needsMachine && (state.environmentId === null || state.environmentId.length === 0)) {
    return false;
  }
  if (fields.needsGithub && state.githubRepository.trim().length === 0) return false;
  if (fields.needsFolder && state.createNewFolder && state.newFolderName.trim().length === 0) {
    return false;
  }
  if (fields.needsFolder && !state.createNewFolder && state.folderPath.trim().length === 0) {
    return false;
  }
  return true;
}
