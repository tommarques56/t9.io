import {
  canSubmitNewProject,
  DEFAULT_NEW_PROJECT_WIZARD,
  nextNewProjectFields,
  type NewProjectWhere,
  type NewProjectWizardState,
} from "@t9.io/client-runtime/projects/new-project-wizard";
import { homeProjects, projectStorageOf } from "@t9.io/client-runtime/projects/home-projects";
import { runAtomCommand } from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t9.io/client-runtime/state/shell";
import type { EnvironmentId } from "@t9.io/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";

import { Button } from "../../components/ui/Button";
import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { confirm, prompt } from "../../components/ui/Dialog";
import { ListSection } from "../../components/ui/ListSection";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { Menu } from "../../components/ui/Menu";
import { SymbolView } from "../../components/ui/AppSymbol";
import { HomeDropdown } from "./HomeDropdown";
import { useAccountSession } from "../../hooks/useAccountSession";
import { projectEnvironment } from "../../state/projects";
import { appAtomRegistry } from "../../state/atom-registry";
import { browseHomeFolders } from "./browseHomeFolders";
import { createHomeProject } from "./createHomeProject";
import { importCloudProjectFile } from "./importCloudProjectFile";
import { openAccount } from "../layout/account-presentation";

const WHERE_VALUES: ReadonlyArray<NewProjectWhere> = [
  "local",
  "cloud",
  "google-drive",
  "icloud",
  "dropbox",
  "microvm",
];

export function ProjectHomeManager(props: {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly machines: ReadonlyArray<{ id: string; label: string }>;
  readonly onOpenProject: (project: EnvironmentProject) => void;
  readonly compact?: boolean;
}) {
  const gt = useGT();
  const account = useAccountSession();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [wizard, setWizard] = useState<NewProjectWizardState>(DEFAULT_NEW_PROJECT_WIZARD);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [browsePath, setBrowsePath] = useState("~/");
  const [entries, setEntries] = useState<ReadonlyArray<{ name: string; fullPath: string }>>([]);
  const visible = homeProjects(props.projects, account.signedIn, { includeArchived: false });
  const fields = useMemo(() => nextNewProjectFields(wizard.where), [wizard.where]);
  const cloudEnvironmentId = (props.machines[0]?.id as EnvironmentId | undefined) ?? null;

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- folder listings come from the selected machine while the new-project wizard is open
  useEffect(() => {
    if (!dialogOpen || wizard.createNewFolder || fields.needsGithub) return;
    let cancelled = false;
    void browseHomeFolders({
      where: wizard.where,
      browsePath,
      environmentId: (wizard.environmentId as EnvironmentId | null) ?? null,
      cloudEnvironmentId,
      signedIn: account.signedIn,
    })
      .then((result) => {
        if (cancelled || result === null) return;
        setBrowsePath(result.parentPath);
        setEntries(result.entries);
        setWizard((current) => ({ ...current, folderPath: result.parentPath }));
      })
      .catch(() => {
        if (!cancelled) {
          setEntries([]);
          setError(gt`Could not browse that folder.`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    account.signedIn,
    browsePath,
    cloudEnvironmentId,
    dialogOpen,
    fields.needsGithub,
    gt,
    wizard.createNewFolder,
    wizard.environmentId,
    wizard.where,
  ]);

  const whereLabel = (where: NewProjectWhere) => {
    switch (where) {
      case "local":
        return gt`Local folder`;
      case "cloud":
        return gt`Cloud folder`;
      case "google-drive":
        return gt`Google Drive`;
      case "icloud":
        return gt`iCloud`;
      case "dropbox":
        return gt`Dropbox`;
      case "microvm":
        return gt`Cloud editing (Firecracker)`;
    }
  };

  const updateProject = async (
    project: EnvironmentProject,
    input: { title?: string; pinned?: boolean; archived?: boolean },
  ) => {
    await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.update,
      { environmentId: project.environmentId, input: { projectId: project.id, ...input } },
      { label: "Update project", reportFailure: true },
    );
  };

  const openWizard = () => {
    setWizard({
      ...DEFAULT_NEW_PROJECT_WIZARD,
      environmentId: props.machines[0]?.id ?? null,
    });
    setBrowsePath("~/");
    setEntries([]);
    setError(null);
    setDialogOpen(true);
  };

  return (
    <View className="mx-4 mb-3">
      {notice === null || !props.compact ? null : (
        <Text className="mb-2 text-sm text-foreground">{notice}</Text>
      )}
      {props.compact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`New project`}
          onPress={openWizard}
          className="rounded-xl bg-grouped-card px-4 py-3"
        >
          <Text className="text-base font-t9-medium text-foreground">{gt`New project`}</Text>
        </Pressable>
      ) : (
        <ListSection
          title={gt`Projects`}
          trailing={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`New project`}
              onPress={openWizard}
            >
              <Text className="text-sm font-t9-medium text-foreground">{gt`New project`}</Text>
            </Pressable>
          }
        >
          {notice === null ? null : (
            <View className="px-4 py-3">
              <Text className="text-sm text-foreground">{notice}</Text>
            </View>
          )}
          {visible.length === 0 ? (
            <View className="px-4 py-4">
              <Text className="text-sm text-foreground-muted">{gt`No projects yet`}</Text>
            </View>
          ) : (
            visible.map((project) => (
              <View
                key={`${project.environmentId}:${project.id}`}
                className="flex-row items-center bg-grouped-card"
              >
                <Pressable
                  className="min-w-0 flex-1"
                  onPress={() => {
                    if (!account.signedIn && projectStorageOf(project) !== "local") {
                      openAccount();
                      return;
                    }
                    props.onOpenProject(project);
                  }}
                >
                  <ListRowLayout icon="folder" label={project.title} />
                </Pressable>
                <Menu
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={gt`Project actions`}
                  actions={[
                    { id: "pin", title: project.pinnedAt != null ? gt`Unpin` : gt`Pin` },
                    { id: "rename", title: gt`Rename` },
                    {
                      id: "archive",
                      title: project.archivedAt != null ? gt`Unarchive` : gt`Archive`,
                    },
                    ...(projectStorageOf(project) === "cloud" && account.signedIn
                      ? [{ id: "import", title: gt`Import files` }]
                      : []),
                    { id: "delete", title: gt`Delete`, attributes: { destructive: true } },
                  ]}
                  onPressAction={({ nativeEvent }) => {
                    const id = nativeEvent.event;
                    if (id === "pin") {
                      void updateProject(project, { pinned: project.pinnedAt == null });
                      return;
                    }
                    if (id === "rename") {
                      void prompt({
                        title: gt`Rename project`,
                        initialValue: project.title,
                        confirmText: gt`Rename`,
                        onConfirm: (value) => {
                          const title = value.trim();
                          if (title) void updateProject(project, { title });
                        },
                      });
                      return;
                    }
                    if (id === "archive") {
                      void updateProject(project, { archived: project.archivedAt == null });
                      return;
                    }
                    if (id === "import") {
                      void importCloudProjectFile(project);
                      return;
                    }
                    if (id === "delete") {
                      void confirm({
                        title: gt`Delete this project?`,
                        confirmText: gt`Delete`,
                        destructive: true,
                        onConfirm: () => {
                          void runAtomCommand(
                            appAtomRegistry,
                            projectEnvironment.delete,
                            {
                              environmentId: project.environmentId,
                              input: { projectId: project.id, force: true },
                            },
                            { label: "Delete project", reportFailure: true },
                          );
                        },
                      });
                    }
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={gt`Project actions`}
                    className="size-11 items-center justify-center"
                  >
                    <SymbolView name="ellipsis" size={18} tintColorClassName="accent-icon-muted" />
                  </Pressable>
                </Menu>
              </View>
            ))
          )}
        </ListSection>
      )}

      <Modal visible={dialogOpen} animationType="slide" onRequestClose={() => setDialogOpen(false)}>
        <ScrollView className="flex-1 bg-screen px-4 pt-12">
          <Text className="mb-3 text-lg font-t9-medium text-foreground">{gt`New project`}</Text>
          <Text className="mb-1 text-sm text-foreground">{gt`Where to work`}</Text>
          <HomeDropdown
            label={whereLabel(wizard.where)}
            accessibilityLabel={gt`Where to work`}
            actions={WHERE_VALUES.map((where) => ({
              id: where,
              title: whereLabel(where),
              selected: wizard.where === where,
            }))}
            onSelect={(id) => {
              const where = WHERE_VALUES.find((value) => value === id);
              if (!where) return;
              setBrowsePath(where === "local" || where === "cloud" ? "~/" : "root");
              setEntries([]);
              setWizard((current) => ({
                ...current,
                where,
                folderPath:
                  where === "google-drive" || where === "icloud" || where === "dropbox"
                    ? "root"
                    : "",
              }));
            }}
          />
          {fields.needsAccount && !account.signedIn ? (
            <Button label={gt`Sign in to use this cloud service`} onPress={() => openAccount()} />
          ) : null}
          {fields.needsMachine ? (
            <View className="mt-3">
              <Text className="mb-1 text-sm text-foreground">{gt`Machine`}</Text>
              <HomeDropdown
                label={
                  props.machines.find((machine) => machine.id === wizard.environmentId)?.label ??
                  gt`Choose a machine`
                }
                accessibilityLabel={gt`Machine`}
                actions={props.machines.map((machine) => ({
                  id: machine.id,
                  title: machine.label,
                  selected: wizard.environmentId === machine.id,
                }))}
                onSelect={(id) => setWizard((current) => ({ ...current, environmentId: id }))}
              />
            </View>
          ) : null}
          {fields.needsFolder ? (
            <>
              <View className="mt-3">
                <HomeDropdown
                  label={
                    wizard.createNewFolder ? gt`Create a new folder` : gt`Use an existing folder`
                  }
                  accessibilityLabel={gt`Folder`}
                  actions={[
                    {
                      id: "existing",
                      title: gt`Use an existing folder`,
                      selected: !wizard.createNewFolder,
                    },
                    {
                      id: "new",
                      title: gt`Create a new folder`,
                      selected: wizard.createNewFolder,
                    },
                  ]}
                  onSelect={(id) =>
                    setWizard((current) => ({
                      ...current,
                      createNewFolder: id === "new",
                    }))
                  }
                />
              </View>
              {wizard.createNewFolder ? (
                <TextInput
                  value={wizard.newFolderName}
                  onChangeText={(newFolderName) =>
                    setWizard((current) => ({ ...current, newFolderName }))
                  }
                  placeholder={gt`Project name`}
                />
              ) : (
                <View>
                  <Text className="text-xs text-foreground-muted">
                    {wizard.folderPath || browsePath}
                  </Text>
                  {entries.map((entry) => (
                    <Pressable
                      key={entry.fullPath}
                      className="py-1"
                      onPress={() => setBrowsePath(entry.fullPath)}
                    >
                      <Text className="text-sm text-foreground">{entry.name}</Text>
                    </Pressable>
                  ))}
                  <Button
                    label={gt`Use this folder`}
                    onPress={() => setWizard((current) => ({ ...current, folderPath: browsePath }))}
                  />
                </View>
              )}
            </>
          ) : null}
          {fields.needsGithub ? (
            <TextInput
              value={wizard.githubRepository}
              onChangeText={(githubRepository) =>
                setWizard((current) => ({ ...current, githubRepository }))
              }
              placeholder={gt`owner/repository`}
            />
          ) : null}
          {error === null ? null : <Text className="mt-2 text-sm text-destructive">{error}</Text>}
          <View className="mt-4 flex-row gap-2">
            <Button label={gt`Cancel`} onPress={() => setDialogOpen(false)} />
            <Button
              label={gt`Create`}
              disabled={!canSubmitNewProject(wizard, account.signedIn)}
              onPress={() => {
                setError(null);
                void createHomeProject({
                  state: wizard,
                  signedIn: account.signedIn,
                  accessToken: account.accessToken,
                  cloudEnvironmentId,
                })
                  .then((ref) => {
                    setDialogOpen(false);
                    if (ref === null) return;
                    if ("queuedGithub" in ref) {
                      setNotice(gt`Your computer will clone this GitHub repository.`);
                      return;
                    }
                    const project = props.projects.find(
                      (candidate) =>
                        candidate.environmentId === ref.environmentId &&
                        candidate.id === ref.projectId,
                    );
                    if (project) props.onOpenProject(project);
                  })
                  .catch((cause: unknown) => {
                    setError(
                      cause instanceof Error ? cause.message : gt`Could not create the project`,
                    );
                  });
              }}
            />
          </View>
        </ScrollView>
      </Modal>
    </View>
  );
}
