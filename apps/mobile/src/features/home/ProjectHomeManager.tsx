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
import {
  hasSupabasePublicConfig,
  signInWithPassword,
  signOutAccount,
  signUpWithPassword,
} from "../../cloud/supabaseClient";
import { useAccountSession } from "../../hooks/useAccountSession";
import { projectEnvironment } from "../../state/projects";
import { appAtomRegistry } from "../../state/atom-registry";
import { browseHomeFolders } from "./browseHomeFolders";
import { createHomeProject } from "./createHomeProject";
import { importCloudProjectFile } from "./importCloudProjectFile";
import { AccountServicesPanel } from "./AccountServicesPanel";
import { OfflineProjectPanel } from "./OfflineProjectPanel";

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
}) {
  const gt = useGT();
  const account = useAccountSession();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [wizard, setWizard] = useState<NewProjectWizardState>(DEFAULT_NEW_PROJECT_WIZARD);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [error, setError] = useState<string | null>(null);
  const [browsePath, setBrowsePath] = useState("~/");
  const [entries, setEntries] = useState<ReadonlyArray<{ name: string; fullPath: string }>>([]);
  const visible = homeProjects(props.projects, account.signedIn, { includeArchived: true });
  const fields = useMemo(() => nextNewProjectFields(wizard.where), [wizard.where]);
  const cloudEnvironmentId = (props.machines[0]?.id as EnvironmentId | undefined) ?? null;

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

  return (
    <View className="mx-4 mb-3 rounded-xl bg-card px-4 py-3">
      <View className="mb-2 flex-row items-center justify-between">
        <Text className="text-base font-t9-medium text-foreground">{gt`Projects`}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`New project`}
          onPress={() => {
            setWizard({
              ...DEFAULT_NEW_PROJECT_WIZARD,
              environmentId: props.machines[0]?.id ?? null,
            });
            setBrowsePath("~/");
            setEntries([]);
            setError(null);
            setDialogOpen(true);
          }}
        >
          <Text className="text-sm font-t9-medium text-foreground">{gt`New project`}</Text>
        </Pressable>
      </View>
      {account.signedIn ? (
        <Pressable onPress={() => void signOutAccount().then(account.refresh)}>
          <Text className="mb-2 text-sm text-foreground-muted">
            {account.email ?? gt`Signed in`} · {gt`Sign out`}
          </Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => setAuthOpen(true)}>
          <Text className="mb-2 text-sm text-foreground-muted">
            {gt`Open a folder on a joined machine. Sign in for cloud projects.`}
          </Text>
        </Pressable>
      )}
      <AccountServicesPanel environmentId={cloudEnvironmentId} />
      {visible[0] ? <OfflineProjectPanel projectId={visible[0].id} /> : null}
      {visible.map((project) => (
        <View
          key={`${project.environmentId}:${project.id}`}
          className="border-t border-border py-2"
        >
          <Pressable
            onPress={() => {
              if (!account.signedIn && projectStorageOf(project) !== "local") {
                setAuthOpen(true);
                return;
              }
              props.onOpenProject(project);
            }}
          >
            <Text className="text-sm font-t9-medium text-foreground">{project.title}</Text>
            <Text className="text-xs text-foreground-muted">
              {projectStorageOf(project)} · {project.workspaceRoot}
            </Text>
          </Pressable>
          <View className="mt-2 flex-row flex-wrap gap-2">
            <Button
              label={project.pinnedAt != null ? gt`Unpin` : gt`Pin`}
              onPress={() => void updateProject(project, { pinned: project.pinnedAt == null })}
            />
            <Button
              label={gt`Rename`}
              onPress={() =>
                void prompt({
                  title: gt`Rename project`,
                  initialValue: project.title,
                  confirmText: gt`Rename`,
                  onConfirm: (value) => {
                    const title = value.trim();
                    if (title) void updateProject(project, { title });
                  },
                })
              }
            />
            <Button
              label={project.archivedAt != null ? gt`Unarchive` : gt`Archive`}
              onPress={() => void updateProject(project, { archived: project.archivedAt == null })}
            />
            <Button
              label={gt`Delete`}
              onPress={() =>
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
                })
              }
            />
            {projectStorageOf(project) === "cloud" && account.signedIn ? (
              <Button
                label={gt`Import files`}
                onPress={() => void importCloudProjectFile(project)}
              />
            ) : null}
          </View>
        </View>
      ))}

      <Modal visible={dialogOpen} animationType="slide" onRequestClose={() => setDialogOpen(false)}>
        <ScrollView className="flex-1 bg-screen px-4 pt-12">
          <Text className="mb-3 text-lg font-t9-medium text-foreground">{gt`New project`}</Text>
          <Text className="mb-1 text-sm text-foreground">{gt`Where to work`}</Text>
          {WHERE_VALUES.map((where) => (
            <Pressable
              key={where}
              className="py-2"
              onPress={() => {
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
            >
              <Text
                className={wizard.where === where ? "text-foreground" : "text-foreground-muted"}
              >
                {whereLabel(where)}
              </Text>
            </Pressable>
          ))}
          {fields.needsAccount && !account.signedIn ? (
            <Button
              label={gt`Sign in to use this cloud service`}
              onPress={() => setAuthOpen(true)}
            />
          ) : null}
          {fields.needsMachine
            ? props.machines.map((machine) => (
                <Pressable
                  key={machine.id}
                  className="py-2"
                  onPress={() =>
                    setWizard((current) => ({ ...current, environmentId: machine.id }))
                  }
                >
                  <Text
                    className={
                      wizard.environmentId === machine.id
                        ? "text-foreground"
                        : "text-foreground-muted"
                    }
                  >
                    {machine.label}
                  </Text>
                </Pressable>
              ))
            : null}
          {fields.needsFolder ? (
            <>
              <Pressable
                className="py-2"
                onPress={() =>
                  setWizard((current) => ({
                    ...current,
                    createNewFolder: !current.createNewFolder,
                  }))
                }
              >
                <Text className="text-sm text-foreground">
                  {wizard.createNewFolder ? gt`Create a new folder` : gt`Use an existing folder`}
                </Text>
              </Pressable>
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

      <Modal visible={authOpen} animationType="slide" onRequestClose={() => setAuthOpen(false)}>
        <View className="flex-1 bg-screen px-4 pt-12">
          <Text className="mb-3 text-lg font-t9-medium text-foreground">{gt`Sign in`}</Text>
          {hasSupabasePublicConfig() ? (
            <>
              <TextInput value={email} onChangeText={setEmail} placeholder={gt`Email`} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={gt`Password`}
                secureTextEntry
              />
              <Button
                label={authMode === "sign-in" ? gt`Sign in` : gt`Create account`}
                onPress={() => {
                  const action = authMode === "sign-in" ? signInWithPassword : signUpWithPassword;
                  void action(email, password).then((result) => {
                    if (result.error) setError(result.error.message);
                    else {
                      account.refresh();
                      setAuthOpen(false);
                    }
                  });
                }}
              />
              <Button
                label={authMode === "sign-in" ? gt`Need an account?` : gt`Have an account?`}
                onPress={() => setAuthMode(authMode === "sign-in" ? "sign-up" : "sign-in")}
              />
            </>
          ) : (
            <Text className="text-sm text-foreground-muted">
              {gt`Account login is not configured on this build. Local use still works as a guest.`}
            </Text>
          )}
          <Button label={gt`Cancel`} onPress={() => setAuthOpen(false)} />
        </View>
      </Modal>
    </View>
  );
}
