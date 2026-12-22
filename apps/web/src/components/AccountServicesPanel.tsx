import {
  listSelfHostedTunnels,
  preferLanThenTunnel,
  resolveSelfHostedRelayUrl,
} from "@t9.io/client-runtime/tunnel/self-hosted";
import type { EnvironmentId } from "@t9.io/contracts";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import { resolveCloudPublicConfig } from "../cloud/publicConfig";
import { useAccountSession } from "../hooks/useAccountSession";
import { cloudProjectEnvironment } from "../state/cloudProjects";
import { usePrimaryEnvironmentId } from "../state/environments";
import { squashAtomCommandFailure } from "@t9.io/client-runtime/state/runtime";
import { useAtomCommand } from "../state/use-atom-command";
import { useAtomQueryRunner } from "../state/use-atom-query-runner";
import { Button } from "./ui/button";

const DRIVE_PROVIDERS = ["google-drive", "icloud", "dropbox"] as const;

export function AccountServicesPanel() {
  const gt = useGT();
  const account = useAccountSession();
  const environmentId = usePrimaryEnvironmentId() as EnvironmentId | null;
  const bindAccount = useAtomCommand(cloudProjectEnvironment.accountBind, { reportFailure: false });
  const connectDrive = useAtomCommand(cloudProjectEnvironment.remoteDriveConnect, {
    reportFailure: false,
  });
  const openDrive = useAtomCommand(cloudProjectEnvironment.remoteDriveOpen, {
    reportFailure: false,
  });
  const startVm = useAtomCommand(cloudProjectEnvironment.cloudVmStart, { reportFailure: false });
  const stopVm = useAtomCommand(cloudProjectEnvironment.cloudVmStop, { reportFailure: false });
  const checkout = useAtomCommand(cloudProjectEnvironment.billingCheckout, {
    reportFailure: false,
  });
  const listDrives = useAtomQueryRunner(cloudProjectEnvironment.remoteDriveList, {
    reportFailure: false,
    refresh: true,
  });
  const browseDrive = useAtomQueryRunner(cloudProjectEnvironment.remoteDriveBrowse, {
    reportFailure: false,
    refresh: true,
  });
  const listVms = useAtomQueryRunner(cloudProjectEnvironment.cloudVmList, {
    reportFailure: false,
    refresh: true,
  });
  const billingStatus = useAtomQueryRunner(cloudProjectEnvironment.billingStatus, {
    reportFailure: false,
    refresh: true,
  });

  const [driveFolders, setDriveFolders] = useState<
    ReadonlyArray<{ name: string; fullPath: string }>
  >([]);
  const [driveProvider, setDriveProvider] =
    useState<(typeof DRIVE_PROVIDERS)[number]>("google-drive");
  const [repository, setRepository] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [usage, setUsage] = useState<string>("");
  const [vms, setVms] = useState<
    ReadonlyArray<{
      sessionId: string;
      dirty: boolean;
      ahead: number;
      behind: number;
      guiUrl: string | null;
      state: string;
    }>
  >([]);
  const [tunnels, setTunnels] = useState<ReadonlyArray<{ id: string; httpBaseUrl: string }>>([]);

  const ensureBound = async () => {
    if (!account.signedIn || !account.accessToken || environmentId === null) {
      setStatus(gt`Sign in and connect a machine first.`);
      return false;
    }
    const bound = await bindAccount({
      environmentId,
      input: { accessToken: account.accessToken },
    });
    return bound._tag === "Success";
  };

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- binds the account and fetches billing and VM state with retries; results stay in local state until the account or environment changes
  useEffect(() => {
    if (!account.signedIn || !account.accessToken || environmentId === null) return;
    let cancelled = false;
    const load = async () => {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        if (cancelled) return;
        const bound = await bindAccount({
          environmentId,
          input: { accessToken: account.accessToken! },
        });
        if (bound._tag !== "Success") {
          await new Promise((resolve) => setTimeout(resolve, 500));
          continue;
        }
        const billing = await billingStatus({ environmentId, input: {} });
        if (cancelled) return;
        if (billing._tag === "Success") {
          setPlan(billing.value.plan);
          setUsage(
            billing.value.usage
              .map((entry) => `${entry.meter}: ${entry.used}/${entry.limit}`)
              .join(" · "),
          );
        } else {
          setStatus(gt`Could not load plan and usage.`);
        }
        const sessions = await listVms({ environmentId, input: {} });
        if (!cancelled && sessions._tag === "Success") setVms(sessions.value.sessions);
        return;
      }
      if (!cancelled) setStatus(gt`Sign in and connect a machine first.`);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    account.signedIn,
    account.accessToken,
    environmentId,
    bindAccount,
    billingStatus,
    gt,
    listVms,
  ]);

  return (
    <div className="mt-6 flex w-full flex-col gap-4 text-left">
      <section className="rounded-md border border-border p-3">
        <h2 className="text-sm font-medium">
          <T>Plan and usage</T>
        </h2>
        {account.signedIn ? (
          <>
            <p className="mt-1 text-xs text-muted-foreground">
              {plan ?? gt`Loading plan…`} {usage}
            </p>
            <Button
              size="sm"
              className="mt-2"
              onClick={() => {
                if (environmentId === null) return;
                void checkout({ environmentId, input: { plan: "pro" } }).then((result) => {
                  if (result._tag === "Success") window.open(result.value.url, "_blank");
                });
              }}
            >
              <T>Upgrade</T>
            </Button>
          </>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">
            <T>Sign in to see plan, usage, and upgrades.</T>
          </p>
        )}
      </section>

      <section className="rounded-md border border-border p-3">
        <h2 className="text-sm font-medium">
          <T>Drive, iCloud, and Dropbox</T>
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          <T>Connect a drive account on the T9 server, then pick a folder to open as a project.</T>
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {DRIVE_PROVIDERS.map((provider) => (
            <Button
              key={provider}
              size="sm"
              variant="outline"
              onClick={() => {
                void ensureBound().then(async (ok) => {
                  if (!ok || environmentId === null) return;
                  setDriveProvider(provider);
                  await connectDrive({ environmentId, input: { provider } });
                  const listed = await listDrives({ environmentId, input: {} });
                  if (listed._tag === "Success") {
                    setStatus(
                      listed.value.connections
                        .map((entry) => `${entry.provider}:${entry.connected ? "on" : "off"}`)
                        .join(" "),
                    );
                  }
                  const browsed = await browseDrive({
                    environmentId,
                    input: { provider, folderId: "root" },
                  });
                  if (browsed._tag === "Success") setDriveFolders(browsed.value.entries);
                });
              }}
            >
              {provider}
            </Button>
          ))}
        </div>
        <ul className="mt-2 flex flex-col gap-1">
          {driveFolders.map((entry) => (
            <li key={entry.fullPath}>
              <button
                type="button"
                className="text-xs underline"
                onClick={() => {
                  if (environmentId === null) return;
                  void openDrive({
                    environmentId,
                    input: { provider: driveProvider, folderId: entry.fullPath, title: entry.name },
                  });
                }}
              >
                {entry.name}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-md border border-border p-3">
        <h2 className="text-sm font-medium">
          <T>Develop in the cloud</T>
        </h2>
        <input
          className="mt-2 w-full rounded-md border border-border bg-background px-2 py-1 text-sm"
          value={repository}
          onChange={(event) => setRepository(event.target.value)}
          placeholder={gt`owner/repo`}
        />
        <Button
          size="sm"
          className="mt-2"
          onClick={() => {
            void ensureBound().then(async (ok) => {
              if (!ok || environmentId === null || repository.trim().length === 0) return;
              const started = await startVm({
                environmentId,
                input: { repository: repository.trim() },
              });
              if (started._tag === "Failure") {
                const cause = squashAtomCommandFailure(started);
                setStatus(
                  cause instanceof Error ? cause.message : gt`Could not start the cloud VM.`,
                );
                return;
              }
              const sessions = await listVms({ environmentId, input: {} });
              if (sessions._tag === "Success") setVms(sessions.value.sessions);
            });
          }}
        >
          <T>Start Firecracker session</T>
        </Button>
        <ul className="mt-2 flex flex-col gap-2">
          {vms.map((session) => (
            <li key={session.sessionId} className="text-xs">
              {gt`${{ state: session.state }} · dirty ${{ dirty: String(session.dirty) }} · ahead ${{
                ahead: String(session.ahead),
              }} · behind ${{ behind: String(session.behind) }}`}
              {session.guiUrl ? (
                <a
                  className="ml-2 underline"
                  href={session.guiUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <T>GUI test stream</T>
                </a>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                className="ml-2"
                onClick={() => {
                  if (environmentId === null) return;
                  void stopVm({ environmentId, input: { sessionId: session.sessionId } }).then(
                    (result) => {
                      if (result._tag === "Failure") {
                        setStatus(gt`Stop refused until GitHub sync succeeds.`);
                      }
                    },
                  );
                }}
              >
                <T>Stop</T>
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-md border border-border p-3">
        <h2 className="text-sm font-medium">
          <T>Self-hosted tunnels</T>
        </h2>
        <Button
          size="sm"
          className="mt-2"
          onClick={() => {
            if (!account.accessToken) {
              setStatus(gt`Sign in to list self-hosted tunnels.`);
              return;
            }
            const relayUrl = resolveSelfHostedRelayUrl(resolveCloudPublicConfig().relayUrl);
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
                setTunnels(ordered);
              })
              .catch((cause: unknown) => {
                setStatus(cause instanceof Error ? cause.message : gt`Could not list tunnels.`);
              });
          }}
        >
          <T>List tunnels</T>
        </Button>
        <ul className="mt-2 text-xs">
          {tunnels.map((tunnel) => (
            <li key={tunnel.id}>
              {tunnel.id} · {tunnel.httpBaseUrl}
            </li>
          ))}
        </ul>
      </section>
      {status === null ? null : <p className="text-xs text-muted-foreground">{status}</p>}
    </div>
  );
}
