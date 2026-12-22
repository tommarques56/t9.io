import { firstReachableEnvironmentEndpoint } from "@t9.io/client-runtime/account/environment-session";
import { publishEndpointCandidates } from "@t9.io/client-runtime/account/sync";
import {
  fulfillPendingAccountTurns,
  mergeAccountModels,
  pullAccountModels,
} from "@t9.io/client-runtime/account/models";
import { PROVIDER_DISPLAY_NAMES } from "@t9.io/contracts";
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import { useEffect } from "react";

import {
  fulfillPendingGithubCreates,
  publishAccountConnectors,
} from "../cloud/accountConnectorsSync";
import {
  readLocalModelConnections,
  writeLocalModelConnections,
} from "../cloud/modelConnectionsStore";
import {
  publishAccountEnvironment,
  readSupabaseSession,
  resolveSupabasePublicConfig,
} from "../cloud/supabaseClient";
import { useAccountEnvironmentAutoConnect } from "../hooks/useAccountEnvironmentAutoConnect";
import { useAccountSession } from "../hooks/useAccountSession";
import { cloudProjectEnvironment } from "../state/cloudProjects";
import { useAtomCommand } from "../state/use-atom-command";
import {
  useEnvironmentLabel,
  useEnvironmentProviders,
  usePrimaryEnvironmentId,
} from "../state/environments";
import { useEnvironmentQuery } from "../state/query";
import { primaryServerConfigAtom } from "../state/server";
import { sourceControlEnvironment } from "../state/sourceControl";

const ACCOUNT_PUBLISH_MS = 15_000;

async function resolvePublishedEndpoint(environmentId: string): Promise<string | null> {
  const bridge = typeof window === "undefined" ? undefined : window.desktopBridge;
  const advertised =
    bridge === undefined ? [] : await bridge.getAdvertisedEndpoints().catch(() => []);
  const local =
    bridge?.getLocalEnvironmentBootstraps().find((entry) => (entry.httpBaseUrl?.length ?? 0) > 0)
      ?.httpBaseUrl ?? null;
  const origin =
    typeof window !== "undefined" && window.location.origin.startsWith("http")
      ? window.location.origin
      : null;
  const reachable = await firstReachableEnvironmentEndpoint(
    publishEndpointCandidates(advertised, [local, origin]),
    environmentId,
  );
  return reachable ?? local ?? origin;
}

/** Publishes this machine and fulfills account work without a separate chat surface. */
export function AccountSyncHost() {
  const account = useAccountSession();
  useAccountEnvironmentAutoConnect();
  const bindAccount = useAtomCommand(cloudProjectEnvironment.accountBind, { reportFailure: false });
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const primaryEnvironmentLabel = useEnvironmentLabel(primaryEnvironmentId);
  const primaryConfig = useAtomValue(primaryServerConfigAtom);
  const providersByEnvironment = useEnvironmentProviders();
  const discovery = useEnvironmentQuery(
    primaryEnvironmentId === null
      ? null
      : sourceControlEnvironment.discovery({ environmentId: primaryEnvironmentId, input: {} }),
  );
  const config = resolveSupabasePublicConfig();

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- signed-in desktops keep model connections and queued account work in sync
  useEffect(() => {
    if (!account.signedIn || account.accountId === null || account.accessToken === null) return;
    if (config.url === null || config.anonKey === null) return;
    const session = { userId: account.accountId, accessToken: account.accessToken };
    const liveConfig = { url: config.url, anonKey: config.anonKey };
    let cancelled = false;
    const refresh = () => {
      void pullAccountModels(liveConfig, session).then((remote) => {
        if (cancelled) return;
        writeLocalModelConnections([...mergeAccountModels(readLocalModelConnections(), remote)]);
      });
      void fulfillPendingAccountTurns({
        config: liveConfig,
        session,
        connections: readLocalModelConnections(),
        canReachLocal: true,
      });
      if (primaryEnvironmentId !== null) {
        const newProjectsRoot = primaryConfig?.newProjectsRoot;
        if (typeof newProjectsRoot === "string" && newProjectsRoot.length > 0) {
          void readSupabaseSession().then((authSession) => {
            if (authSession === null) return;
            void fulfillPendingGithubCreates({
              session: authSession,
              environmentId: primaryEnvironmentId,
              newProjectsRoot,
            }).catch(() => undefined);
          });
        }
      }
    };
    refresh();
    const timer = window.setInterval(refresh, ACCOUNT_PUBLISH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    account.accessToken,
    account.accountId,
    account.signedIn,
    config.anonKey,
    config.url,
    primaryConfig?.newProjectsRoot,
    primaryEnvironmentId,
  ]);

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- this machine is published to the signed-in account so other devices can list it
  useEffect(() => {
    const accessToken = account.accessToken;
    if (!account.signedIn || accessToken === null || primaryEnvironmentId === null) return;
    const publish = () => {
      void bindAccount({
        environmentId: primaryEnvironmentId,
        input: { accessToken },
      });
      void Promise.all([
        readSupabaseSession(),
        resolvePublishedEndpoint(primaryEnvironmentId),
      ]).then(([authSession, endpoint]) => {
        if (authSession === null) return;
        void publishAccountEnvironment(authSession, {
          environmentId: primaryEnvironmentId,
          label: primaryEnvironmentLabel,
          endpoint,
        }).catch(() => undefined);
      });
    };
    publish();
    const timer = window.setInterval(publish, ACCOUNT_PUBLISH_MS);
    return () => window.clearInterval(timer);
  }, [
    account.accessToken,
    account.signedIn,
    bindAccount,
    primaryEnvironmentId,
    primaryEnvironmentLabel,
  ]);

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- GitHub and provider names are published so phones can use them without a connected server
  useEffect(() => {
    if (!account.signedIn || primaryEnvironmentId === null || discovery.data === null) return;
    const github = discovery.data.sourceControlProviders.find((item) => item.kind === "github");
    const githubAccount = github ? Option.getOrNull(github.auth.account) : null;
    const githubAccounts =
      github?.auth.accounts
        ?.filter((entry) => entry.authenticated && entry.environmentVariable === undefined)
        .map((entry) => entry.account) ?? (githubAccount === null ? [] : [githubAccount]);
    const providers = (providersByEnvironment.get(primaryEnvironmentId) ?? [])
      .filter((provider) => provider.installed && provider.enabled)
      .map(
        (provider) =>
          provider.displayName ?? PROVIDER_DISPLAY_NAMES[provider.driver] ?? provider.driver,
      );
    void readSupabaseSession().then((authSession) => {
      if (authSession === null) return;
      void publishAccountConnectors(authSession, {
        githubAccount,
        githubAccounts,
        providers,
      }).catch(() => undefined);
      const newProjectsRoot = primaryConfig?.newProjectsRoot;
      if (typeof newProjectsRoot === "string" && newProjectsRoot.length > 0) {
        void fulfillPendingGithubCreates({
          session: authSession,
          environmentId: primaryEnvironmentId,
          newProjectsRoot,
        }).catch(() => undefined);
      }
    });
  }, [
    account.signedIn,
    discovery.data,
    primaryConfig?.newProjectsRoot,
    primaryEnvironmentId,
    providersByEnvironment,
  ]);

  return null;
}
