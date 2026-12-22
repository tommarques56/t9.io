import {
  listSelfHostedTunnels,
  preferLanThenTunnel,
  resolveSelfHostedRelayUrl,
} from "@t9.io/client-runtime/tunnel/self-hosted";
import { executeAtomQuery, runAtomCommand } from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentId } from "@t9.io/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { queueAccountGithubCreate, readSupabaseSession } from "../../cloud/supabaseClient";
import { uuidv4 } from "../../lib/uuid";
import { useAccountSession } from "../../hooks/useAccountSession";
import { cloudProjectEnvironment } from "../../state/cloudProjects";
import { appAtomRegistry } from "../../state/atom-registry";
import { HomeDropdown } from "./HomeDropdown";

const DRIVE_PROVIDERS = ["google-drive", "icloud", "dropbox"] as const;

export function AccountServicesPanel(props: { readonly environmentId: EnvironmentId | null }) {
  const gt = useGT();
  const account = useAccountSession();
  const [status, setStatus] = useState("");
  const [repository, setRepository] = useState("");
  const [folders, setFolders] = useState<ReadonlyArray<{ name: string; fullPath: string }>>([]);
  const [provider, setProvider] = useState<(typeof DRIVE_PROVIDERS)[number]>("google-drive");

  const bind = async () => {
    if (!account.accessToken || props.environmentId === null) {
      setStatus(gt`Sign in and connect a machine first.`);
      return false;
    }
    const result = await runAtomCommand(
      appAtomRegistry,
      cloudProjectEnvironment.accountBind,
      { environmentId: props.environmentId, input: { accessToken: account.accessToken } },
      { label: "Bind account", reportFailure: false },
    );
    return result._tag === "Success";
  };

  const driveLabel = (entry: (typeof DRIVE_PROVIDERS)[number]) => {
    switch (entry) {
      case "google-drive":
        return gt`Google Drive`;
      case "icloud":
        return gt`iCloud`;
      case "dropbox":
        return gt`Dropbox`;
    }
  };

  const connectDrive = (entry: (typeof DRIVE_PROVIDERS)[number]) => {
    if (props.environmentId === null) return;
    setProvider(entry);
    void bind().then(async (ok) => {
      if (!ok || props.environmentId === null) return;
      await runAtomCommand(
        appAtomRegistry,
        cloudProjectEnvironment.remoteDriveConnect,
        { environmentId: props.environmentId, input: { provider: entry } },
        { label: "Connect drive", reportFailure: false },
      );
      const browsed = await executeAtomQuery(
        appAtomRegistry,
        cloudProjectEnvironment.remoteDriveBrowse({
          environmentId: props.environmentId,
          input: { provider: entry, folderId: "root" },
        }),
        { label: "Browse drive", reportFailure: false, refresh: true },
      );
      if (browsed._tag === "Success") setFolders(browsed.value.entries);
    });
  };

  return (
    <View className="mt-3 gap-3">
      <View className="gap-2">
        <Text className="text-sm font-t9-medium text-foreground">{gt`Plan and usage`}</Text>
        <HomeDropdown
          label={gt`Plan`}
          accessibilityLabel={gt`Plan and usage`}
          actions={[
            { id: "refresh", title: gt`Refresh plan` },
            { id: "upgrade", title: gt`Upgrade` },
          ]}
          onSelect={(id) => {
            if (props.environmentId === null) return;
            void bind().then(async (ok) => {
              if (!ok || props.environmentId === null) return;
              if (id === "refresh") {
                const result = await executeAtomQuery(
                  appAtomRegistry,
                  cloudProjectEnvironment.billingStatus({
                    environmentId: props.environmentId,
                    input: {},
                  }),
                  { label: "Billing status", reportFailure: false, refresh: true },
                );
                if (result._tag === "Success") {
                  setStatus(
                    `${result.value.plan} · ${result.value.usage
                      .map((entry) => `${entry.meter} ${entry.used}/${entry.limit}`)
                      .join(", ")}`,
                  );
                }
                return;
              }
              if (id === "upgrade") {
                const result = await runAtomCommand(
                  appAtomRegistry,
                  cloudProjectEnvironment.billingCheckout,
                  { environmentId: props.environmentId, input: { plan: "pro" } },
                  { label: "Billing checkout", reportFailure: false },
                );
                if (result._tag === "Success") setStatus(result.value.url);
              }
            });
          }}
        />
      </View>
      <View className="gap-2">
        <Text className="text-sm font-t9-medium text-foreground">{gt`Drive, iCloud, and Dropbox`}</Text>
        <HomeDropdown
          label={driveLabel(provider)}
          accessibilityLabel={gt`Drive, iCloud, and Dropbox`}
          actions={DRIVE_PROVIDERS.map((entry) => ({
            id: entry,
            title: driveLabel(entry),
            selected: provider === entry,
          }))}
          onSelect={(id) => {
            const entry = DRIVE_PROVIDERS.find((value) => value === id);
            if (entry) connectDrive(entry);
          }}
        />
        {folders.length === 0 ? null : (
          <HomeDropdown
            label={gt`Open a folder`}
            accessibilityLabel={gt`Open a folder`}
            actions={folders.map((entry) => ({ id: entry.fullPath, title: entry.name }))}
            onSelect={(id) => {
              if (props.environmentId === null) return;
              const entry = folders.find((folder) => folder.fullPath === id);
              if (!entry) return;
              void runAtomCommand(
                appAtomRegistry,
                cloudProjectEnvironment.remoteDriveOpen,
                {
                  environmentId: props.environmentId,
                  input: { provider, folderId: entry.fullPath, title: entry.name },
                },
                { label: "Open drive folder", reportFailure: true },
              );
            }}
          />
        )}
      </View>
      <View className="gap-2">
        <Text className="text-sm font-t9-medium text-foreground">{gt`Develop in the cloud`}</Text>
        <TextInput value={repository} onChangeText={setRepository} placeholder={gt`owner/repo`} />
        <HomeDropdown
          label={gt`Cloud session`}
          accessibilityLabel={gt`Develop in the cloud`}
          actions={[
            { id: "start", title: gt`Start Firecracker session` },
            { id: "stop", title: gt`Stop cloud VM` },
          ]}
          onSelect={(id) => {
            if (id === "start") {
              if (repository.trim().length === 0) return;
              if (props.environmentId === null) {
                void readSupabaseSession().then(async (session) => {
                  if (session === null) {
                    setStatus(gt`Sign in to use this cloud service`);
                    return;
                  }
                  await queueAccountGithubCreate(session, {
                    requestId: uuidv4(),
                    repository: repository.trim(),
                    branch: "main",
                    error: null,
                  });
                  setStatus(gt`Your computer will clone this GitHub repository.`);
                });
                return;
              }
              void bind().then(async (ok) => {
                if (!ok || props.environmentId === null) return;
                const started = await runAtomCommand(
                  appAtomRegistry,
                  cloudProjectEnvironment.cloudVmStart,
                  { environmentId: props.environmentId, input: { repository: repository.trim() } },
                  { label: "Start cloud VM", reportFailure: false },
                );
                if (started._tag === "Success") {
                  const vmStatus = `${started.value.state} dirty=${String(started.value.dirty)} ahead=${started.value.ahead} behind=${started.value.behind}${
                    started.value.guiUrl ? ` gui=${started.value.guiUrl}` : ""
                  }`;
                  setStatus(vmStatus);
                } else {
                  setStatus(gt`Could not start the cloud VM.`);
                }
              });
              return;
            }
            if (props.environmentId === null) return;
            if (id === "stop") {
              void executeAtomQuery(
                appAtomRegistry,
                cloudProjectEnvironment.cloudVmList({
                  environmentId: props.environmentId,
                  input: {},
                }),
                { label: "List cloud VMs", reportFailure: false, refresh: true },
              ).then(async (listed) => {
                if (listed._tag !== "Success" || props.environmentId === null) return;
                const session = listed.value.sessions[0];
                if (!session) return;
                const stopped = await runAtomCommand(
                  appAtomRegistry,
                  cloudProjectEnvironment.cloudVmStop,
                  { environmentId: props.environmentId, input: { sessionId: session.sessionId } },
                  { label: "Stop cloud VM", reportFailure: false },
                );
                setStatus(
                  stopped._tag === "Success"
                    ? stopped.value.state
                    : gt`Stop refused until GitHub sync succeeds.`,
                );
              });
            }
          }}
        />
      </View>
      <View className="gap-2">
        <Text className="text-sm font-t9-medium text-foreground">{gt`Self-hosted tunnels`}</Text>
        <HomeDropdown
          label={gt`Tunnels`}
          accessibilityLabel={gt`Self-hosted tunnels`}
          actions={[{ id: "list", title: gt`List tunnels` }]}
          onSelect={() => {
            if (!account.accessToken) {
              setStatus(gt`Sign in to list self-hosted tunnels.`);
              return;
            }
            const relayUrl = resolveSelfHostedRelayUrl(process.env.EXPO_PUBLIC_T9IO_RELAY_URL);
            void listSelfHostedTunnels({ relayUrl, accessToken: account.accessToken })
              .then((listed) => {
                const ordered = preferLanThenTunnel(
                  listed.map((entry) => ({
                    ...entry,
                    lan:
                      entry.httpBaseUrl.includes("127.0.0.1") ||
                      entry.httpBaseUrl.includes("localhost"),
                  })),
                );
                setStatus(ordered.map((entry) => `${entry.id} ${entry.httpBaseUrl}`).join(" · "));
              })
              .catch((cause: unknown) => {
                setStatus(cause instanceof Error ? cause.message : gt`Could not list tunnels.`);
              });
          }}
        />
      </View>
      {status.length === 0 ? null : <Text className="text-xs text-foreground-muted">{status}</Text>}
    </View>
  );
}
