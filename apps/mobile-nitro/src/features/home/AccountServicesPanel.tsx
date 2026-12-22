import {
  listSelfHostedTunnels,
  preferLanThenTunnel,
  resolveSelfHostedRelayUrl,
} from "@t9.io/client-runtime/tunnel/self-hosted";
import { executeAtomQuery, runAtomCommand } from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentId } from "@t9.io/contracts";
import { msg } from "gt-i18n";
import { useState } from "react";
import { Text, TextInput, View } from "nitro-ui-renderer";

import { queueAccountGithubCreate, readSupabaseSession } from "../../cloud/supabaseClient.ts";
import { randomUUID } from "../../platform/native.ts";
import { useMessages } from "../../i18n/messages.ts";
import { cloudProjectEnvironment } from "../../state/cloudProjects.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { useTheme } from "../../ui/theme.ts";
import { HomeDropdown } from "./HomeDropdown.tsx";

const DRIVE_PROVIDERS = ["google-drive", "icloud", "dropbox"] as const;

export function AccountServicesPanel(props: { readonly environmentId: EnvironmentId | null }) {
  const m = useMessages();
  const theme = useTheme();
  const [status, setStatus] = useState("");
  const [repository, setRepository] = useState("");
  const [folders, setFolders] = useState<ReadonlyArray<{ name: string; fullPath: string }>>([]);
  const [provider, setProvider] = useState<(typeof DRIVE_PROVIDERS)[number]>("google-drive");

  const bind = async () => {
    const session = await readSupabaseSession();
    if (!session || props.environmentId === null) {
      setStatus(m(msg("Sign in and connect a machine first.")));
      return null;
    }
    const result = await runAtomCommand(
      appAtomRegistry,
      cloudProjectEnvironment.accountBind,
      { environmentId: props.environmentId, input: { accessToken: session.access_token } },
      { label: "Bind account", reportFailure: false },
    );
    return result._tag === "Success" ? session : null;
  };

  const driveLabel = (entry: (typeof DRIVE_PROVIDERS)[number]) => {
    switch (entry) {
      case "google-drive":
        return m(msg("Google Drive"));
      case "icloud":
        return m(msg("iCloud"));
      case "dropbox":
        return m(msg("Dropbox"));
    }
  };

  return (
    <View layout={{ gap: 8, paddingTop: 8 }}>
      <Text fontSize={14} color={theme.foreground}>
        {m(msg("Plan and usage"))}
      </Text>
      <HomeDropdown
        label={m(msg("Plan"))}
        items={[
          { id: "refresh", title: m(msg("Refresh plan")), group: "", on: false },
          { id: "upgrade", title: m(msg("Upgrade")), group: "", on: false },
        ]}
        onSelect={(id) => {
          void bind().then(async (session) => {
            if (!session || props.environmentId === null) return;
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
      <Text fontSize={14} color={theme.foreground}>
        {m(msg("Drive, iCloud, and Dropbox"))}
      </Text>
      <HomeDropdown
        label={driveLabel(provider)}
        items={DRIVE_PROVIDERS.map((entry) => ({
          id: entry,
          title: driveLabel(entry),
          group: "",
          on: provider === entry,
        }))}
        onSelect={(id) => {
          const entry = DRIVE_PROVIDERS.find((value) => value === id);
          if (!entry) return;
          setProvider(entry);
          void bind().then(async (session) => {
            if (!session || props.environmentId === null) return;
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
        }}
      />
      {folders.length === 0 ? null : (
        <HomeDropdown
          label={m(msg("Open a folder"))}
          items={folders.map((entry) => ({
            id: entry.fullPath,
            title: entry.name,
            group: "",
            on: false,
          }))}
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
      <Text fontSize={14} color={theme.foreground}>
        {m(msg("Develop in the cloud"))}
      </Text>
      <TextInput
        defaultValue={repository}
        placeholder={m(msg("owner/repo"))}
        onTextChanged={(change) => setRepository(change.text)}
      />
      <HomeDropdown
        label={m(msg("Cloud session"))}
        items={[
          { id: "start", title: m(msg("Start Firecracker session")), group: "", on: false },
          { id: "stop", title: m(msg("Stop cloud VM")), group: "", on: false },
        ]}
        onSelect={(id) => {
          if (id === "start") {
            if (repository.trim().length === 0) return;
            if (props.environmentId === null) {
              void readSupabaseSession().then(async (session) => {
                if (session === null) {
                  setStatus(m(msg("Sign in to use this cloud service")));
                  return;
                }
                await queueAccountGithubCreate(session, {
                  requestId: randomUUID(),
                  repository: repository.trim(),
                  branch: "main",
                  error: null,
                });
                setStatus(m(msg("Your computer will clone this GitHub repository.")));
              });
              return;
            }
            void bind().then(async (session) => {
              if (!session || props.environmentId === null || repository.trim().length === 0)
                return;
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
                setStatus(m(msg("Could not start the cloud VM.")));
              }
            });
            return;
          }
          if (id === "stop" && props.environmentId !== null) {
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
                  : m(msg("Stop refused until GitHub sync succeeds.")),
              );
            });
          }
        }}
      />
      <Text fontSize={14} color={theme.foreground}>
        {m(msg("Self-hosted tunnels"))}
      </Text>
      <HomeDropdown
        label={m(msg("Tunnels"))}
        items={[{ id: "list", title: m(msg("List tunnels")), group: "", on: false }]}
        onSelect={() => {
          void readSupabaseSession().then((session) => {
            if (!session) {
              setStatus(m(msg("Sign in to list self-hosted tunnels.")));
              return;
            }
            const relayUrl = resolveSelfHostedRelayUrl(process.env.EXPO_PUBLIC_T9IO_RELAY_URL);
            void listSelfHostedTunnels({ relayUrl, accessToken: session.access_token })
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
                setStatus(
                  cause instanceof Error ? cause.message : m(msg("Could not list tunnels.")),
                );
              });
          });
        }}
      />
      {status.length === 0 ? null : (
        <Text fontSize={12} color={theme.secondary}>
          {status}
        </Text>
      )}
    </View>
  );
}
