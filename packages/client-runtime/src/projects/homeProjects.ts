import type { EnvironmentProject } from "../state/models.ts";
import { accountRequiredForStorage } from "../account/session.ts";
import type { NewProjectWhere, NewProjectWizardState } from "./newProjectWizard.ts";

export function projectStorageOf(
  project: Pick<EnvironmentProject, "storage">,
): NonNullable<EnvironmentProject["storage"]> | "local" {
  return project.storage ?? "local";
}

export function projectVisibleOnHome(
  project: Pick<EnvironmentProject, "storage" | "archivedAt">,
  signedIn: boolean,
  options?: { readonly includeArchived?: boolean },
): boolean {
  if (project.archivedAt != null && options?.includeArchived !== true) return false;
  const storage = projectStorageOf(project);
  if (!signedIn && accountRequiredForStorage(storage)) return false;
  return true;
}

export function homeProjects(
  projects: ReadonlyArray<EnvironmentProject>,
  signedIn: boolean,
  options?: { readonly includeArchived?: boolean },
): ReadonlyArray<EnvironmentProject> {
  return projects.filter((project) => projectVisibleOnHome(project, signedIn, options));
}

export type NewProjectCreatePlan =
  | {
      readonly kind: "local-new";
      readonly environmentId: string;
      readonly name: string;
    }
  | {
      readonly kind: "local-open";
      readonly environmentId: string;
      readonly workspaceRoot: string;
    }
  | { readonly kind: "cloud-new"; readonly name: string }
  | { readonly kind: "cloud-open"; readonly workspaceRoot: string; readonly title?: string }
  | {
      readonly kind: "drive-open";
      readonly provider: Extract<NewProjectWhere, "google-drive" | "icloud" | "dropbox">;
      readonly folderId: string;
      readonly title?: string;
    }
  | {
      readonly kind: "drive-new";
      readonly provider: Extract<NewProjectWhere, "google-drive" | "icloud" | "dropbox">;
      readonly name: string;
      readonly parentFolderId: string;
    }
  | {
      readonly kind: "microvm";
      readonly repository: string;
      readonly branch: string;
      readonly title?: string;
    };

export function planNewProjectCreate(state: NewProjectWizardState): NewProjectCreatePlan | null {
  if (state.where === "local") {
    if (state.environmentId === null || state.environmentId.length === 0) return null;
    if (state.createNewFolder) {
      const name = state.newFolderName.trim();
      return name.length === 0
        ? null
        : { kind: "local-new", environmentId: state.environmentId, name };
    }
    const workspaceRoot = state.folderPath.trim();
    return workspaceRoot.length === 0
      ? null
      : { kind: "local-open", environmentId: state.environmentId, workspaceRoot };
  }
  if (state.where === "cloud") {
    if (state.createNewFolder) {
      const name = state.newFolderName.trim();
      return name.length === 0 ? null : { kind: "cloud-new", name };
    }
    const workspaceRoot = state.folderPath.trim();
    return workspaceRoot.length === 0 ? null : { kind: "cloud-open", workspaceRoot };
  }
  if (state.where === "google-drive" || state.where === "icloud" || state.where === "dropbox") {
    if (state.createNewFolder) {
      const name = state.newFolderName.trim();
      return name.length === 0
        ? null
        : {
            kind: "drive-new",
            provider: state.where,
            name,
            parentFolderId: state.folderPath.trim() || "root",
          };
    }
    const folderId = state.folderPath.trim() || "root";
    return {
      kind: "drive-open",
      provider: state.where,
      folderId,
    };
  }
  const repository = state.githubRepository.trim();
  if (repository.length === 0) return null;
  return {
    kind: "microvm",
    repository,
    branch: state.githubBranch.trim() || "main",
  };
}

export function driveProviderForWhere(
  where: NewProjectWhere,
): Extract<NewProjectWhere, "google-drive" | "icloud" | "dropbox"> | null {
  return where === "google-drive" || where === "icloud" || where === "dropbox" ? where : null;
}
