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

import {
  hasSupabasePublicConfig,
  readSupabaseSession,
  signInWithPassword,
  signOutAccount,
  signUpWithPassword,
} from "../../cloud/supabaseClient.ts";
import { useMessages } from "../../i18n/messages.ts";
import { projectEnvironment } from "../../state/projects.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import { confirm, prompt } from "../../ui/uikit.ts";
import { useTheme } from "../../ui/theme.ts";
import { browseHomeFolders } from "./browseHomeFolders.ts";
import { createHomeProject } from "./createHomeProject.ts";
import { importCloudProjectFile } from "./importCloudProjectFile.ts";
import { AccountServicesPanel } from "./AccountServicesPanel.tsx";
import { OfflineProjectPanel } from "./OfflineProjectPanel.tsx";
import { setHostedModelsSignedIn } from "../../cloud/hostedModelsGate.ts";
import { syncAccountSnapshot } from "../../cloud/supabaseClient.ts";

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
  const m = useMessages();
  const theme = useTheme();
  const [account, setAccount] = useState<AccountSessionSnapshot>(GUEST_ACCOUNT);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [wizard, setWizard] = useState<NewProjectWizardState>(DEFAULT_NEW_PROJECT_WIZARD);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [browsePath, setBrowsePath] = useState("~/");
  const [entries, setEntries] = useState<ReadonlyArray<{ name: string; fullPath: string }>>([]);
  const fields = useMemo(() => nextNewProjectFields(wizard.where), [wizard.where]);
  const visible = homeProjects(props.projects, account.signedIn, { includeArchived: true });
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

  useEffect(() => {
    refreshAccount();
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

  return (
    <View
      layout={{ paddingLeft: 16, paddingRight: 16, paddingTop: 8, paddingBottom: 8, gap: 8 }}
      style={{ background: theme.groupedCard, cornerRadius: 16 }}
    >
      <View
        layout={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
      >
        <Text fontSize={16} fontWeight="semibold" color={theme.foreground}>
          {m(msg("Projects"))}
        </Text>
        <Pressable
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
          <Text fontSize={14} color={theme.foreground}>
            {m(msg("New project"))}
          </Text>
        </Pressable>
      </View>
      <Pressable
        onPress={() =>
          account.signedIn ? void signOutAccount().then(refreshAccount) : setAuthOpen(true)
        }
      >
        <Text fontSize={13} color={theme.secondary}>
          {account.signedIn
            ? `${account.email ?? m(msg("Signed in"))} · ${m(msg("Sign out"))}`
            : m(msg("Open a folder on a joined machine. Sign in for cloud projects."))}
        </Text>
      </Pressable>
      <AccountServicesPanel environmentId={cloudEnvironmentId} />
      {visible[0] ? <OfflineProjectPanel projectId={visible[0].id} /> : null}
      {visible.map((project) => (
        <View key={`${project.environmentId}:${project.id}`} layout={{ gap: 6, paddingTop: 8 }}>
          <Pressable
            onPress={() => {
              if (!account.signedIn && projectStorageOf(project) !== "local") {
                setAuthOpen(true);
                return;
              }
              props.onOpenProject(project);
            }}
          >
            <Text fontSize={14} fontWeight="semibold" color={theme.foreground}>
              {project.title}
            </Text>
            <Text fontSize={12} color={theme.secondary}>
              {`${projectStorageOf(project)} · ${project.workspaceRoot}`}
            </Text>
          </Pressable>
          <View layout={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Pressable
              onPress={() => void updateProject(project, { pinned: project.pinnedAt == null })}
            >
              <Text fontSize={12} color={theme.foreground}>
                {project.pinnedAt != null ? m(msg("Unpin")) : m(msg("Pin"))}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void prompt({
                  title: m(msg("Rename project")),
                  initialValue: project.title,
                  confirmText: m(msg("Rename")),
                }).then((value) => {
                  const title = value?.trim();
                  if (title) void updateProject(project, { title });
                });
              }}
            >
              <Text fontSize={12} color={theme.foreground}>
                {m(msg("Rename"))}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void updateProject(project, { archived: project.archivedAt == null })}
            >
              <Text fontSize={12} color={theme.foreground}>
                {project.archivedAt != null ? m(msg("Unarchive")) : m(msg("Archive"))}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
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
              }}
            >
              <Text fontSize={12} color={theme.foreground}>
                {m(msg("Delete"))}
              </Text>
            </Pressable>
            {projectStorageOf(project) === "cloud" && account.signedIn ? (
              <Pressable onPress={() => void importCloudProjectFile(project)}>
                <Text fontSize={12} color={theme.foreground}>
                  {m(msg("Import files"))}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ))}
      {dialogOpen ? (
        <View layout={{ gap: 8, paddingTop: 8 }}>
          <Text fontSize={16} fontWeight="semibold" color={theme.foreground}>
            {m(msg("New project"))}
          </Text>
          {WHERE_VALUES.map((where) => (
            <Pressable
              key={where}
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
                fontSize={14}
                color={wizard.where === where ? theme.foreground : theme.secondary}
              >
                {whereLabel(where)}
              </Text>
            </Pressable>
          ))}
          {fields.needsAccount && !account.signedIn ? (
            <Pressable onPress={() => setAuthOpen(true)}>
              <Text fontSize={14} color={theme.foreground}>
                {m(msg("Sign in to use this cloud service"))}
              </Text>
            </Pressable>
          ) : null}
          {fields.needsMachine
            ? props.machines.map((machine) => (
                <Pressable
                  key={machine.id}
                  onPress={() =>
                    setWizard((current) => ({ ...current, environmentId: machine.id }))
                  }
                >
                  <Text
                    fontSize={14}
                    color={wizard.environmentId === machine.id ? theme.foreground : theme.secondary}
                  >
                    {machine.label}
                  </Text>
                </Pressable>
              ))
            : null}
          {fields.needsFolder ? (
            <>
              <Pressable
                onPress={() =>
                  setWizard((current) => ({
                    ...current,
                    createNewFolder: !current.createNewFolder,
                  }))
                }
              >
                <Text fontSize={14} color={theme.foreground}>
                  {wizard.createNewFolder
                    ? m(msg("Create a new folder"))
                    : m(msg("Use an existing folder"))}
                </Text>
              </Pressable>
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
      {authOpen ? (
        <View layout={{ gap: 8 }}>
          {hasSupabasePublicConfig() ? (
            <>
              <TextInput
                defaultValue={email}
                placeholder={m(msg("Email"))}
                onTextChanged={(change) => setEmail(change.text)}
              />
              <TextInput
                defaultValue={password}
                placeholder={m(msg("Password"))}
                onTextChanged={(change) => setPassword(change.text)}
              />
              <Pressable
                onPress={() => {
                  void signInWithPassword(email, password).then((result) => {
                    if (result.error) setError(result.error.message);
                    else {
                      refreshAccount();
                      setAuthOpen(false);
                    }
                  });
                }}
              >
                <Text fontSize={14} color={theme.foreground}>
                  {m(msg("Sign in"))}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void signUpWithPassword(email, password).then((result) => {
                    if (result.error) setError(result.error.message);
                    else {
                      refreshAccount();
                      setAuthOpen(false);
                    }
                  });
                }}
              >
                <Text fontSize={14} color={theme.foreground}>
                  {m(msg("Create account"))}
                </Text>
              </Pressable>
            </>
          ) : (
            <Text fontSize={13} color={theme.secondary}>
              {m(
                msg(
                  "Account login is not configured on this build. Local use still works as a guest.",
                ),
              )}
            </Text>
          )}
          <Pressable onPress={() => setAuthOpen(false)}>
            <Text fontSize={14} color={theme.foreground}>
              {m(msg("Cancel"))}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
