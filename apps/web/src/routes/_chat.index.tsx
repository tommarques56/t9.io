import { scopeProjectRef } from "@t9.io/client-runtime/environment";
import { homeProjects } from "@t9.io/client-runtime/projects/home-projects";
import type { EnvironmentProject } from "@t9.io/client-runtime/state/shell";
import { createFileRoute } from "@tanstack/react-router";
import { msg, useGT, useMessages } from "gt-react";

import { HostedEmptyState } from "../components/HostedEmptyState";
import { ProjectHomeHub } from "../components/ProjectHomeHub";
import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { useAccountSession } from "../hooks/useAccountSession";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { useProjectGroupUpdate } from "../hooks/useProjectGroupUpdate";
import { useNewProjectDialogStore } from "../newProjectDialogStore";
import { useProjects } from "../state/entities";
import { useEnvironments } from "../state/environments";
import { projectEnvironment } from "../state/projects";
import { useAtomCommand } from "../state/use-atom-command";

function ChatIndexRouteView() {
  const { authGateState } = Route.useRouteContext();
  const { environments, isReady } = useEnvironments();

  if (authGateState.status === "hosted-static") {
    if (!isReady) return null;
    if (environments.length === 0) return <HostedEmptyState />;
  }

  return <ProjectHomeRoute />;
}

function ProjectHomeRoute() {
  const gt = useGT();
  const m = useMessages();
  const account = useAccountSession();
  const projects = useProjects();
  const handleNewThread = useNewThreadHandler();
  const { updateProjectGroup } = useProjectGroupUpdate();
  const deleteProject = useAtomCommand(projectEnvironment.delete, { reportFailure: false });
  const openDialog = useNewProjectDialogStore((state) => state.openDialog);
  const openAuth = useNewProjectDialogStore((state) => state.openAuth);

  const openProject = (project: EnvironmentProject) => {
    const storage = project.storage ?? "local";
    if (!account.signedIn && storage !== "local") {
      openAuth();
      return;
    }
    void handleNewThread(scopeProjectRef(project.environmentId, project.id));
  };

  const member = (project: EnvironmentProject) => ({
    environmentId: project.environmentId,
    id: project.id,
    environmentLabel: null,
  });

  return (
    <ProjectHomeHub
      projects={homeProjects(projects, account.signedIn, { includeArchived: true })}
      signedIn={account.signedIn}
      email={account.email}
      onAccountChanged={account.refresh}
      onNewProject={openDialog}
      onOpenProject={openProject}
      onRename={(project) => {
        const title = window.prompt(gt`Rename project`, project.title)?.trim();
        if (!title) return;
        void updateProjectGroup([member(project)], { title }, m(msg("Failed to rename project")));
      }}
      onPin={(project) => {
        void updateProjectGroup(
          [member(project)],
          { pinned: project.pinnedAt == null },
          project.pinnedAt == null
            ? m(msg("Failed to pin project"))
            : m(msg("Failed to unpin project")),
        );
      }}
      onArchive={(project) => {
        void updateProjectGroup(
          [member(project)],
          { archived: project.archivedAt == null },
          project.archivedAt == null
            ? m(msg("Failed to archive project"))
            : m(msg("Failed to unarchive project")),
        );
      }}
      onDelete={(project) => {
        if (!window.confirm(gt`Delete this project?`)) return;
        void deleteProject({
          environmentId: project.environmentId,
          input: { projectId: project.id, force: true },
        }).then((result) => {
          if (result._tag === "Failure") {
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: m(msg("Failed to delete project")),
              }),
            );
          }
        });
      }}
    />
  );
}

export const Route = createFileRoute("/_chat/")({
  component: ChatIndexRouteView,
});
