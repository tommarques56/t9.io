import {
  canSubmitNewProject,
  DEFAULT_NEW_PROJECT_WIZARD,
  nextNewProjectFields,
  type NewProjectWhere,
  type NewProjectWizardState,
} from "@t9.io/client-runtime/projects/new-project-wizard";
import { homeProjects, projectStorageOf } from "@t9.io/client-runtime/projects/home-projects";
import { GUEST_ACCOUNT, type AccountSessionSnapshot } from "@t9.io/client-runtime/account/session";
import { runAtomCommand } from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t9.io/client-runtime/state/shell";
import type { EnvironmentId } from "@t9.io/contracts";
import { msg } from "gt-i18n";
import { useEffect, useMemo, useState } from "react";
import { Text, TextInput, View } from "nitro-ui-renderer";

import { getNitroSupabaseClient, readSupabaseSession } from "../../cloud/supabaseClient.ts";
import { useMessages } from "../../i18n/messages.ts";
import { projectEnvironment } from "../../state/projects.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import { confirm, prompt } from "../../ui/uikit.ts";
import { useTheme } from "../../ui/theme.ts";
import { browseHomeFolders } from "./browseHomeFolders.ts";
import { createHomeProject } from "./createHomeProject.ts";
import { importCloudProjectFile } from "./importCloudProjectFile.ts";
import { HomeDropdown } from "./HomeDropdown.tsx";
import { MenuOverlay } from "../../ui/MenuButton.tsx";
import { setHostedModelsSignedIn } from "../../cloud/hostedModelsGate.ts";
import { syncAccountSnapshot } from "../../cloud/supabaseClient.ts";
import { openAccount } from "../settings/T9ConnectProfilePage.tsx";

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
  const m = useMessages();
  const theme = useTheme();
  const [account, setAccount] = useState<AccountSessionSnapshot>(GUEST_ACCOUNT);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [wizard, setWizard] = useState<NewProjectWizardState>(DEFAULT_NEW_PROJECT_WIZARD);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [browsePath, setBrowsePath] = useState("~/");
  const [entries, setEntries] = useState<ReadonlyArray<{ name: string; fullPath: string }>>([]);
  const fields = useMemo(() => nextNewProjectFields(wizard.where), [wizard.where]);
  const visible = homeProjects(props.projects, account.signedIn, { includeArchived: false });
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
          setError(m(msg("Could not browse that folder.")));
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
    m,
    wizard.createNewFolder,
    wizard.environmentId,
    wizard.where,
  ]);

  useEffect(() => {
    const refreshAccount = () => {
      void readSupabaseSession().then((session) => {
        if (session === null) {
          setHostedModelsSignedIn(false);
          setAccount(GUEST_ACCOUNT);
          return;
        }
        setHostedModelsSignedIn(true);
        setAccount({
          signedIn: true,
          accountId: session.user.id,
          email: session.user.email ?? null,
          accessToken: session.access_token,
        });
        void syncAccountSnapshot(session).catch(() => undefined);
      });
    };
    refreshAccount();
    const subscription = getNitroSupabaseClient()?.auth.onAuthStateChange(() => {
      refreshAccount();
    }).data.subscription;
    return () => subscription?.unsubscribe();
  }, []);

  const whereLabel = (where: NewProjectWhere) => {
    switch (where) {
      case "local":
        return m(msg("Local folder"));
      case "cloud":
        return m(msg("Cloud folder"));
      case "google-drive":
        return m(msg("Google Drive"));
      case "icloud":
        return m(msg("iCloud"));
      case "dropbox":
        return m(msg("Dropbox"));
      case "microvm":
        return m(msg("Cloud editing (Firecracker)"));
    }
  };

  const updateProject = (
    project: EnvironmentProject,
    input: { title?: string; pinned?: boolean; archived?: boolean },
  ) =>
    runAtomCommand(
      appAtomRegistry,
      projectEnvironment.update,
      { environmentId: project.environmentId, input: { projectId: project.id, ...input } },
      { label: "Update project", reportFailure: true },
    );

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
    <View
      layout={{ paddingLeft: 16, paddingRight: 16, paddingTop: 8, paddingBottom: 8, gap: 8 }}
      style={{ background: theme.groupedCard, cornerRadius: 16 }}
    >
      <View
        layout={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
      >
        {props.compact ? null : (
          <Text fontSize={16} fontWeight="semibold" color={theme.foreground}>
            {m(msg("Projects"))}
          </Text>
        )}
        <Pressable onPress={openWizard}>
          <Text fontSize={14} color={theme.foreground}>
            {m(msg("New project"))}
          </Text>
        </Pressable>
      </View>
      {notice === null ? null : (
        <Text fontSize={14} color={theme.foreground}>
          {notice}
        </Text>
      )}
      {props.compact
        ? null
        : visible.map((project) => (
            <View key={`${project.environmentId}:${project.id}`} layout={{ paddingTop: 8 }}>
              <Pressable
                onPress={() => {
                  if (!account.signedIn && projectStorageOf(project) !== "local") {
                    openAccount();
                    return;
                  }
                  props.onOpenProject(project);
                }}
              >
                <Text fontSize={14} fontWeight="semibold" color={theme.foreground}>
                  {project.title}
                </Text>
                <MenuOverlay
                  accessibilityTitle={m(msg("Project actions"))}
                  onPress={() => {
                    if (!account.signedIn && projectStorageOf(project) !== "local") {
                      openAccount();
                      return;
                    }
                    props.onOpenProject(project);
                  }}
                  items={[
                    {
                      id: "pin",
                      title: project.pinnedAt != null ? m(msg("Unpin")) : m(msg("Pin")),
                      group: "",
                      on: false,
                    },
                    { id: "rename", title: m(msg("Rename")), group: "", on: false },
                    {
                      id: "archive",
                      title: project.archivedAt != null ? m(msg("Unarchive")) : m(msg("Archive")),
                      group: "",
                      on: false,
                    },
                    ...(projectStorageOf(project) === "cloud" && account.signedIn
                      ? [{ id: "import", title: m(msg("Import files")), group: "", on: false }]
                      : []),
                    {
                      id: "delete",
                      title: m(msg("Delete")),
                      group: "",
                      on: false,
                      destructive: true,
                    },
                  ]}
                  onSelect={(id) => {
                    if (id === "pin") {
                      void updateProject(project, { pinned: project.pinnedAt == null });
                      return;
                    }
                    if (id === "rename") {
                      void prompt({
                        title: m(msg("Rename project")),
                        initialValue: project.title,
                        confirmText: m(msg("Rename")),
                      }).then((value) => {
                        const title = value?.trim();
                        if (title) void updateProject(project, { title });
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
                        title: m(msg("Delete this project?")),
                        message: project.title,
                        confirmText: m(msg("Delete")),
                        destructive: true,
                      }).then((ok) => {
                        if (!ok) return;
                        void runAtomCommand(
                          appAtomRegistry,
                          projectEnvironment.delete,
                          {
                            environmentId: project.environmentId,
                            input: { projectId: project.id, force: true },
                          },
                          { label: "Delete project", reportFailure: true },
                        );
                      });
                    }
                  }}
                />
              </Pressable>
            </View>
          ))}
      {dialogOpen ? (
        <View layout={{ gap: 8, paddingTop: 8 }}>
          <Text fontSize={16} fontWeight="semibold" color={theme.foreground}>
            {m(msg("New project"))}
          </Text>
          <HomeDropdown
            label={whereLabel(wizard.where)}
            accessibilityTitle={m(msg("Where to work"))}
            items={WHERE_VALUES.map((where) => ({
              id: where,
              title: whereLabel(where),
              group: "",
              on: wizard.where === where,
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
            <Pressable onPress={() => openAccount()}>
              <Text fontSize={14} color={theme.foreground}>
                {m(msg("Sign in to use this cloud service"))}
              </Text>
            </Pressable>
          ) : null}
          {fields.needsMachine ? (
            <HomeDropdown
              label={
                props.machines.find((machine) => machine.id === wizard.environmentId)?.label ??
                m(msg("Choose a machine"))
              }
              accessibilityTitle={m(msg("Machine"))}
              items={props.machines.map((machine) => ({
                id: machine.id,
                title: machine.label,
                group: "",
                on: wizard.environmentId === machine.id,
              }))}
              onSelect={(id) => setWizard((current) => ({ ...current, environmentId: id }))}
            />
          ) : null}
          {fields.needsFolder ? (
            <>
              <HomeDropdown
                label={
                  wizard.createNewFolder
                    ? m(msg("Create a new folder"))
                    : m(msg("Use an existing folder"))
                }
                accessibilityTitle={m(msg("Folder"))}
                items={[
                  {
                    id: "existing",
                    title: m(msg("Use an existing folder")),
                    group: "",
                    on: !wizard.createNewFolder,
                  },
                  {
                    id: "new",
                    title: m(msg("Create a new folder")),
                    group: "",
                    on: wizard.createNewFolder,
                  },
                ]}
                onSelect={(id) =>
                  setWizard((current) => ({
                    ...current,
                    createNewFolder: id === "new",
                  }))
                }
              />
              {wizard.createNewFolder ? (
                <TextInput
                  defaultValue={wizard.newFolderName}
                  placeholder={m(msg("Project name"))}
                  onTextChanged={(change) =>
                    setWizard((current) => ({ ...current, newFolderName: change.text }))
                  }
                />
              ) : (
                <View layout={{ gap: 4 }}>
                  <Text fontSize={12} color={theme.secondary}>
                    {wizard.folderPath || browsePath}
                  </Text>
                  {entries.map((entry) => (
                    <Pressable key={entry.fullPath} onPress={() => setBrowsePath(entry.fullPath)}>
                      <Text fontSize={14} color={theme.foreground}>
                        {entry.name}
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => setWizard((current) => ({ ...current, folderPath: browsePath }))}
                  >
                    <Text fontSize={14} color={theme.foreground}>
                      {m(msg("Use this folder"))}
                    </Text>
                  </Pressable>
                </View>
              )}
            </>
          ) : null}
          {fields.needsGithub ? (
            <TextInput
              defaultValue={wizard.githubRepository}
              placeholder={m(msg("owner/repository"))}
              onTextChanged={(change) =>
                setWizard((current) => ({ ...current, githubRepository: change.text }))
              }
            />
          ) : null}
          {error === null ? null : (
            <Text fontSize={13} color={theme.danger ?? theme.foreground}>
              {error}
            </Text>
          )}
          <View layout={{ flexDirection: "row", gap: 12 }}>
            <Pressable onPress={() => setDialogOpen(false)}>
              <Text fontSize={14} color={theme.foreground}>
                {m(msg("Cancel"))}
              </Text>
            </Pressable>
            <Pressable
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
                      setNotice(m(msg("Your computer will clone this GitHub repository.")));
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
                      cause instanceof Error
                        ? cause.message
                        : m(msg("Could not create the project")),
                    );
                  });
              }}
            >
              <Text fontSize={14} color={theme.foreground}>
                {m(msg("Create"))}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
