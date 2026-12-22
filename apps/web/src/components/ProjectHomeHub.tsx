import { homeProjects } from "@t9.io/client-runtime/projects/home-projects";
import type { EnvironmentProject } from "@t9.io/client-runtime/state/shell";
import { T } from "gt-react";
import { MoreHorizontalIcon } from "lucide-react";

import { Button } from "./ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "./ui/empty";
import { SidebarInset } from "./ui/sidebar";
import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useGT } from "gt-react";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "./ui/menu";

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
  const visible = homeProjects(props.projects, props.signedIn, { includeArchived: false });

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
              <div className="mt-4 flex justify-center">
                <Button size="sm" onClick={props.onNewProject}>
                  <T>New project</T>
                </Button>
              </div>
            </EmptyHeader>
            <ul className="mt-8 flex flex-col gap-2">
              {visible.map((project) => (
                <li
                  key={`${project.environmentId}:${project.id}`}
                  className="flex items-center justify-between rounded-xl bg-card px-3 py-2"
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left text-sm font-medium"
                    onClick={() => props.onOpenProject(project)}
                  >
                    {project.title}
                  </button>
                  <Menu>
                    <MenuTrigger
                      render={
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={gt`Project actions`}
                        />
                      }
                    >
                      <MoreHorizontalIcon className="size-4" />
                    </MenuTrigger>
                    <MenuPopup align="end">
                      <MenuItem onClick={() => props.onPin(project)}>
                        {project.pinnedAt != null ? <T>Unpin</T> : <T>Pin</T>}
                      </MenuItem>
                      <MenuItem onClick={() => props.onRename(project)}>
                        <T>Rename</T>
                      </MenuItem>
                      <MenuItem onClick={() => props.onArchive(project)}>
                        {project.archivedAt != null ? <T>Unarchive</T> : <T>Archive</T>}
                      </MenuItem>
                      <MenuItem variant="destructive" onClick={() => props.onDelete(project)}>
                        <T>Delete</T>
                      </MenuItem>
                    </MenuPopup>
                  </Menu>
                </li>
              ))}
            </ul>
          </div>
        </Empty>
      </div>
    </SidebarInset>
  );
}
