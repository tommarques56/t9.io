import { thrownErrorMessage } from "@t9.io/client-runtime/errors";
import { scopeProjectRef } from "@t9.io/client-runtime/environment";
import { planNewProjectCreate } from "@t9.io/client-runtime/projects/home-projects";
import type { NewProjectWizardState } from "@t9.io/client-runtime/projects/new-project-wizard";
import { inferProjectTitleFromPath } from "@t9.io/client-runtime/state/projects";
import {
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentId, ProjectId, ScopedProjectRef } from "@t9.io/contracts";
import { type M, msg, useMessages } from "gt-react";

import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { waitForProject } from "~/state/entities";
import { cloudProjectEnvironment } from "~/state/cloudProjects";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";
import { newProjectId } from "~/lib/utils";
import { useNewThreadHandler } from "./useHandleNewThread";

function failureText(result: AtomCommandResult<unknown, unknown>, m: M): string {
  if (result._tag !== "Failure") return m(msg("An error occurred."));
  return thrownErrorMessage(squashAtomCommandFailure(result), m) ?? m(msg("An error occurred."));
}

export function useCreateNewProject(options: {
  readonly signedIn: boolean;
  readonly accessToken: string | null;
  readonly cloudEnvironmentId: EnvironmentId | null;
}) {
  const m = useMessages();
  const openThread = useNewThreadHandler();
  const bindAccount = useAtomCommand(cloudProjectEnvironment.accountBind, { reportFailure: false });
  const createProject = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const createNew = useAtomCommand(projectEnvironment.createNew, { reportFailure: false });
  const createCloud = useAtomCommand(cloudProjectEnvironment.cloudWorkspaceCreate, {
    reportFailure: false,
  });
  const openCloud = useAtomCommand(cloudProjectEnvironment.cloudWorkspaceOpen, {
    reportFailure: false,
  });
  const openDrive = useAtomCommand(cloudProjectEnvironment.remoteDriveOpen, {
    reportFailure: false,
  });
  const connectDrive = useAtomCommand(cloudProjectEnvironment.remoteDriveConnect, {
    reportFailure: false,
  });
  const createDriveFolder = useAtomCommand(cloudProjectEnvironment.remoteDriveCreateFolder, {
    reportFailure: false,
  });
  const startVm = useAtomCommand(cloudProjectEnvironment.cloudVmStart, { reportFailure: false });

  const openCreated = async (environmentId: EnvironmentId, projectId: ProjectId) => {
    const projectRef = scopeProjectRef(environmentId, projectId);
    await waitForProject(projectRef);
    await openThread(projectRef);
  };

  return async (state: NewProjectWizardState): Promise<boolean> => {
    const plan = planNewProjectCreate(state);
    if (plan === null) return false;
    const cloudEnvironmentId = options.cloudEnvironmentId;
    const needsCloud = plan.kind !== "local-new" && plan.kind !== "local-open";
    if (needsCloud && (!options.signedIn || cloudEnvironmentId === null)) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: m(msg("Sign in to use this cloud service")),
        }),
      );
      return false;
    }
    if (options.signedIn && options.accessToken && cloudEnvironmentId) {
      const bound = await bindAccount({
        environmentId: cloudEnvironmentId,
        input: { accessToken: options.accessToken },
      });
      if (bound._tag === "Failure") {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: m(msg("Could not bind the signed-in account")),
            description: failureText(bound, m),
          }),
        );
        return false;
      }
    }

    try {
      if (plan.kind === "local-new") {
        const result = await createNew({
          environmentId: plan.environmentId as EnvironmentId,
          input: { name: plan.name },
        });
        if (result._tag === "Failure") throw new Error(failureText(result, m));
        await openCreated(plan.environmentId as EnvironmentId, result.value.projectId);
        return true;
      }
      if (plan.kind === "local-open") {
        const projectId = newProjectId();
        const result = await createProject({
          environmentId: plan.environmentId as EnvironmentId,
          input: {
            projectId,
            title: inferProjectTitleFromPath(plan.workspaceRoot),
            workspaceRoot: plan.workspaceRoot,
            createWorkspaceRootIfMissing: false,
            defaultModelSelection: null,
          },
        });
        if (result._tag === "Failure") throw new Error(failureText(result, m));
        await openCreated(plan.environmentId as EnvironmentId, projectId);
        return true;
      }
      if (cloudEnvironmentId === null) return false;
      if (plan.kind === "cloud-new") {
        const result = await createCloud({
          environmentId: cloudEnvironmentId,
          input: { name: plan.name },
        });
        if (result._tag === "Failure") throw new Error(failureText(result, m));
        await openCreated(cloudEnvironmentId, result.value.projectId);
        return true;
      }
      if (plan.kind === "cloud-open") {
        const result = await openCloud({
          environmentId: cloudEnvironmentId,
          input: {
            workspaceRoot: plan.workspaceRoot,
            ...(plan.title ? { title: plan.title } : {}),
          },
        });
        if (result._tag === "Failure") throw new Error(failureText(result, m));
        await openCreated(cloudEnvironmentId, result.value.projectId);
        return true;
      }
      if (plan.kind === "drive-open" || plan.kind === "drive-new") {
        await connectDrive({
          environmentId: cloudEnvironmentId,
          input: { provider: plan.provider },
        });
        let folderId = plan.kind === "drive-open" ? plan.folderId : plan.parentFolderId;
        let title = plan.kind === "drive-open" ? plan.title : plan.name;
        if (plan.kind === "drive-new") {
          const createdFolder = await createDriveFolder({
            environmentId: cloudEnvironmentId,
            input: {
              provider: plan.provider,
              name: plan.name,
              parentFolderId: plan.parentFolderId,
            },
          });
          if (createdFolder._tag === "Failure") throw new Error(failureText(createdFolder, m));
          folderId = createdFolder.value.folderId;
          title = createdFolder.value.name;
        }
        const result = await openDrive({
          environmentId: cloudEnvironmentId,
          input: {
            provider: plan.provider,
            folderId,
            ...(title ? { title } : {}),
          },
        });
        if (result._tag === "Failure") throw new Error(failureText(result, m));
        await openCreated(cloudEnvironmentId, result.value.projectId);
        return true;
      }
      const result = await startVm({
        environmentId: cloudEnvironmentId,
        input: {
          repository: plan.repository,
          branch: plan.branch,
          ...(plan.title ? { title: plan.title } : {}),
        },
      });
      if (result._tag === "Failure") throw new Error(failureText(result, m));
      if (result.value.projectId) {
        await openCreated(cloudEnvironmentId, result.value.projectId);
      } else {
        toastManager.add(
          stackedThreadToast({
            type: "success",
            title: m(msg("Cloud editing started")),
            description: result.value.repository,
          }),
        );
      }
      return true;
    } catch (error) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: m(msg("Could not create the project")),
          description: error instanceof Error ? error.message : m(msg("An error occurred.")),
        }),
      );
      return false;
    }
  };
}

export type { ScopedProjectRef };
