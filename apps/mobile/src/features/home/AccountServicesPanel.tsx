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

import { Button } from "../../components/ui/Button";
import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { useAccountSession } from "../../hooks/useAccountSession";
import { cloudProjectEnvironment } from "../../state/cloudProjects";
import { appAtomRegistry } from "../../state/atom-registry";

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

  return (
    <View className="mt-3 gap-2">
      <Text className="text-sm font-t9-medium text-foreground">{gt`Plan and usage`}</Text>
      <Button
        label={gt`Refresh plan`}
        onPress={() => {
          if (props.environmentId === null) return;
          void bind().then(async (ok) => {
            if (!ok || props.environmentId === null) return;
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
          });
        }}
      />
      <Button
        label={gt`Upgrade`}
        onPress={() => {
          if (props.environmentId === null) return;
          void bind().then(async (ok) => {
            if (!ok || props.environmentId === null) return;
            const result = await runAtomCommand(
              appAtomRegistry,
              cloudProjectEnvironment.billingCheckout,
              { environmentId: props.environmentId, input: { plan: "pro" } },
              { label: "Billing checkout", reportFailure: false },
            );
            if (result._tag === "Success") setStatus(result.value.url);
          });
        }}
      />
      <Text className="text-sm font-t9-medium text-foreground">{gt`Drive, iCloud, and Dropbox`}</Text>
      {DRIVE_PROVIDERS.map((entry) => (
        <Button
          key={entry}
          label={entry}
          onPress={() => {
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
          }}
        />
      ))}
      {folders.map((entry) => (
        <Button
          key={entry.fullPath}
          label={entry.name}
          onPress={() => {
            if (props.environmentId === null) return;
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
      ))}
      <Text className="text-sm font-t9-medium text-foreground">{gt`Develop in the cloud`}</Text>
      <TextInput value={repository} onChangeText={setRepository} placeholder={gt`owner/repo`} />
      <Button
        label={gt`Start Firecracker session`}
        onPress={() => {
          if (props.environmentId === null || repository.trim().length === 0) return;
          void bind().then(async (ok) => {
            if (!ok || props.environmentId === null) return;
            const started = await runAtomCommand(
              appAtomRegistry,
              cloudProjectEnvironment.cloudVmStart,
              { environmentId: props.environmentId, input: { repository: repository.trim() } },
              { label: "Start cloud VM", reportFailure: false },
            );
            if (started._tag === "Success") {
              setStatus(
                `${started.value.state} dirty=${String(started.value.dirty)} ahead=${started.value.ahead} behind=${started.value.behind}${
                  started.value.guiUrl ? ` gui=${started.value.guiUrl}` : ""
                }`,
              );
            } else {
              setStatus(gt`Could not start the cloud VM.`);
            }
          });
        }}
      />
      <Button
        label={gt`Stop cloud VM`}
        onPress={() => {
          if (props.environmentId === null) return;
          void executeAtomQuery(
            appAtomRegistry,
            cloudProjectEnvironment.cloudVmList({ environmentId: props.environmentId, input: {} }),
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
        }}
      />
      <Text className="text-sm font-t9-medium text-foreground">{gt`Self-hosted tunnels`}</Text>
      <Button
        label={gt`List tunnels`}
        onPress={() => {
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
      {status.length === 0 ? null : (
        <Text className="text-xs text-foreground-muted">{status}</Text>
      )}
    </View>
  );
}
