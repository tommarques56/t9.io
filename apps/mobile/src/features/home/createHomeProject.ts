import { planNewProjectCreate } from "@t9.io/client-runtime/projects/home-projects";
import type { NewProjectWizardState } from "@t9.io/client-runtime/projects/new-project-wizard";
import { inferProjectTitleFromPath } from "@t9.io/client-runtime/state/projects";
import { runAtomCommand, squashAtomCommandFailure } from "@t9.io/client-runtime/state/runtime";
import { EnvironmentId, ProjectId, type ScopedProjectRef } from "@t9.io/contracts";
import { getMessages, msg } from "gt-react-native";

import { queueAccountGithubCreate, readSupabaseSession } from "../../cloud/supabaseClient";
import { cloudProjectEnvironment } from "../../state/cloudProjects";
import { waitForProject } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { appAtomRegistry } from "../../state/atom-registry";
import { uuidv4 } from "../../lib/uuid";

export async function createHomeProject(input: {
  readonly state: NewProjectWizardState;
  readonly signedIn: boolean;
  readonly accessToken: string | null;
  readonly cloudEnvironmentId: EnvironmentId | null;
}): Promise<ScopedProjectRef | { readonly queuedGithub: true } | null> {
  const m = await getMessages();
  const plan = planNewProjectCreate(input.state);
  if (plan === null) return null;
  const needsCloud = plan.kind !== "local-new" && plan.kind !== "local-open";
  if (plan.kind === "microvm" && input.signedIn && input.cloudEnvironmentId === null) {
    const session = await readSupabaseSession();
    if (session === null) throw new Error(m(msg("Sign in to use this cloud service")));
    await queueAccountGithubCreate(session, {
      requestId: uuidv4(),
      repository: plan.repository,
      branch: plan.branch,
      error: null,
    });
    return { queuedGithub: true };
  }
  if (needsCloud && (!input.signedIn || input.cloudEnvironmentId === null)) {
    throw new Error(m(msg("Sign in to use this cloud service")));
  }
  if (input.signedIn && input.accessToken && input.cloudEnvironmentId) {
    const bound = await runAtomCommand(
      appAtomRegistry,
      cloudProjectEnvironment.accountBind,
      { environmentId: input.cloudEnvironmentId, input: { accessToken: input.accessToken } },
      { label: "Bind account", reportFailure: false },
    );
    if (bound._tag === "Failure") {
      throw squashAtomCommandFailure(bound);
    }
  }

  const fail = (result: { _tag: string }) => {
    if (result._tag === "Failure") throw squashAtomCommandFailure(result as never);
  };

  if (plan.kind === "local-new") {
    const result = await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.createNew,
      { environmentId: plan.environmentId as EnvironmentId, input: { name: plan.name } },
      { label: "Create project", reportFailure: false },
    );
    fail(result);
    if (result._tag !== "Success") return null;
    const ref = {
      environmentId: plan.environmentId as EnvironmentId,
      projectId: result.value.projectId,
    };
    await waitForProject(ref);
    return ref;
  }
  if (plan.kind === "local-open") {
    const projectId = ProjectId.make(uuidv4());
    const result = await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.create,
      {
        environmentId: plan.environmentId as EnvironmentId,
        input: {
          projectId,
          title: inferProjectTitleFromPath(plan.workspaceRoot),
          workspaceRoot: plan.workspaceRoot,
          createWorkspaceRootIfMissing: false,
          defaultModelSelection: null,
        },
      },
      { label: "Add project", reportFailure: false },
    );
    fail(result);
    const ref = { environmentId: plan.environmentId as EnvironmentId, projectId };
    await waitForProject(ref);
    return ref;
  }
  const environmentId = input.cloudEnvironmentId!;
  if (plan.kind === "cloud-new") {
    const result = await runAtomCommand(
      appAtomRegistry,
      cloudProjectEnvironment.cloudWorkspaceCreate,
      { environmentId, input: { name: plan.name } },
      { label: "Create cloud project", reportFailure: false },
    );
    fail(result);
    if (result._tag !== "Success") return null;
    const ref = { environmentId, projectId: result.value.projectId };
    await waitForProject(ref);
    return ref;
  }
  if (plan.kind === "cloud-open") {
    const result = await runAtomCommand(
      appAtomRegistry,
      cloudProjectEnvironment.cloudWorkspaceOpen,
      { environmentId, input: { workspaceRoot: plan.workspaceRoot } },
      { label: "Open cloud project", reportFailure: false },
    );
    fail(result);
    if (result._tag !== "Success") return null;
    const ref = { environmentId, projectId: result.value.projectId };
    await waitForProject(ref);
    return ref;
  }
  if (plan.kind === "drive-open" || plan.kind === "drive-new") {
    await runAtomCommand(
      appAtomRegistry,
      cloudProjectEnvironment.remoteDriveConnect,
      { environmentId, input: { provider: plan.provider } },
      { label: "Connect drive", reportFailure: false },
    );
    let folderId = plan.kind === "drive-open" ? plan.folderId : plan.parentFolderId;
    let title = plan.kind === "drive-open" ? plan.title : plan.name;
    if (plan.kind === "drive-new") {
      const createdFolder = await runAtomCommand(
        appAtomRegistry,
        cloudProjectEnvironment.remoteDriveCreateFolder,
        {
          environmentId,
          input: {
            provider: plan.provider,
            name: plan.name,
            parentFolderId: plan.parentFolderId,
          },
        },
        { label: "Create drive folder", reportFailure: false },
      );
      fail(createdFolder);
      if (createdFolder._tag !== "Success") return null;
      folderId = createdFolder.value.folderId;
      title = createdFolder.value.name;
    }
    const result = await runAtomCommand(
      appAtomRegistry,
      cloudProjectEnvironment.remoteDriveOpen,
      {
        environmentId,
        input: {
          provider: plan.provider,
          folderId,
          ...(title ? { title } : {}),
        },
      },
      { label: "Open drive project", reportFailure: false },
    );
    fail(result);
    if (result._tag !== "Success") return null;
    const ref = { environmentId, projectId: result.value.projectId };
    await waitForProject(ref);
    return ref;
  }
  const result = await runAtomCommand(
    appAtomRegistry,
    cloudProjectEnvironment.cloudVmStart,
    {
      environmentId,
      input: { repository: plan.repository, branch: plan.branch },
    },
    { label: "Start cloud VM", reportFailure: false },
  );
  fail(result);
  if (result._tag !== "Success" || result.value.projectId === null) return null;
  const ref = { environmentId, projectId: result.value.projectId };
  await waitForProject(ref);
  return ref;
}
