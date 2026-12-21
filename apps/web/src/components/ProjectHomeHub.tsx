import { homeProjects, projectStorageOf } from "@t9.io/client-runtime/projects/home-projects";
import type { EnvironmentProject } from "@t9.io/client-runtime/state/shell";
import { T } from "gt-react";
import { useState } from "react";

import { Button } from "./ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "./ui/empty";
import { SidebarInset } from "./ui/sidebar";
import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { AccountAuthPanel } from "./AccountAuthPanel";
import { AccountServicesPanel } from "./AccountServicesPanel";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useGT } from "gt-react";

export function ProjectHomeHub(props: {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly signedIn: boolean;
  readonly email: string | null;
  readonly onAccountChanged: () => void;
  readonly onNewProject: () => void;
  readonly onOpenProject: (project: EnvironmentProject) => void;
  readonly onRename: (project: EnvironmentProject) => void;
  readonly onPin: (project: EnvironmentProject) => void;
  readonly onArchive: (project: EnvironmentProject) => void;
  readonly onDelete: (project: EnvironmentProject) => void;
}) {
  const gt = useGT();
  const contentArea = workspaceAreaProps("home", 1, gt({ context: "the home screen" })`Home`);
  const [showArchived, setShowArchived] = useState(false);
  const visible = homeProjects(props.projects, props.signedIn, { includeArchived: showArchived });

  return (
    <SidebarInset {...contentArea} role="main" className="h-dvh min-h-0 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        {isElectron ? <WorkspacePageHeader electron /> : null}
        <Empty size="hero" className="flex-1 overflow-auto">
          <div className="w-full max-w-3xl px-8 py-10">
            <EmptyHeader className="max-w-none">
              <EmptyTitle>
                <T>Projects</T>
              </EmptyTitle>
              <EmptyDescription>
                {props.signedIn ? (
                  <T>Open a local or cloud folder, or start a new project.</T>
                ) : (
                  <T>Open a folder on a joined machine. Sign in for cloud projects.</T>
                )}
              </EmptyDescription>
              <div className="mt-4 flex justify-center">
                <Button size="sm" onClick={props.onNewProject}>
                  <T>New project</T>
                </Button>
              </div>
            </EmptyHeader>
            {props.signedIn ? null : (
              <div className="mt-6 flex justify-center">
                <AccountAuthPanel
                  signedIn={false}
                  email={null}
                  onChanged={props.onAccountChanged}
                />
              </div>
            )}
            {props.signedIn ? (
              <div className="mt-4 flex justify-center">
                <AccountAuthPanel signedIn email={props.email} onChanged={props.onAccountChanged} />
              </div>
            ) : null}
            <div className="mt-6 flex justify-end">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowArchived((value) => !value)}
              >
                {showArchived ? <T>Hide archived</T> : <T>Show archived</T>}
              </Button>
            </div>
            <AccountServicesPanel />
            <ul className="mt-4 flex flex-col gap-2">
              {visible.map((project) => (
                <li
                  key={`${project.environmentId}:${project.id}`}
                  className="flex items-center justify-between rounded-md border border-border px-3 py-2"
                >
                  <button
                    type="button"
                    className="text-left text-sm"
                    onClick={() => props.onOpenProject(project)}
                  >
                    <div className="font-medium">{project.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {projectStorageOf(project)} · {project.workspaceRoot}
                      {project.archivedAt != null ? (
                        <>
                          {" · "}
                          <T>Archived</T>
                        </>
                      ) : null}
                    </div>
                  </button>
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" onClick={() => props.onPin(project)}>
                      {project.pinnedAt != null ? <T>Unpin</T> : <T>Pin</T>}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => props.onRename(project)}>
                      <T>Rename</T>
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => props.onArchive(project)}>
                      {project.archivedAt != null ? <T>Unarchive</T> : <T>Archive</T>}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => props.onDelete(project)}>
                      <T>Delete</T>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Empty>
      </div>
    </SidebarInset>
  );
}
