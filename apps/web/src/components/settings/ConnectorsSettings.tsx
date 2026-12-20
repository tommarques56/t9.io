import { useAtomValue } from "@effect/atom-react";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type EnvironmentId,
  type ProviderInstanceConfig,
  type ServerProvider,
} from "@t9.io/contracts";
import {
  readHostCredentialSettings,
  sourceControlClients,
} from "@t9.io/client-runtime/source-control-clients";
import * as Option from "effect/Option";
import { useState } from "react";
import { T, useGT, useMessages } from "gt-react";

import {
  useEnvironmentSettings,
  usePersistEnvironmentProviderInstanceMutation,
} from "../../hooks/useSettings";
import { useEnvironmentQuery } from "../../state/query";
import { providersIgnoringCheckedAtAtom, serverEnvironment } from "../../state/server";
import { sourceControlEnvironment } from "../../state/sourceControl";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { ProviderAuthenticationSection } from "./ProviderAuthenticationSection";
import { useSettingsScope } from "./SettingsScopeContext";
import { SourceControlAccountSettings } from "./SourceControlAccountSettings";
import { groupHostAccounts, nextHostAccountChoices } from "./SourceControlAccountSettings.logic";
import { SourceControlAppSignInSettings } from "./SourceControlAppSignInSettings";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";

const GITHUB_CONFIRM_KEY = "t9io.github-account-confirmed";

function confirmedGithubAccount(environmentId: string): string | null {
  try {
    return window.localStorage.getItem(`${GITHUB_CONFIRM_KEY}:${environmentId}`);
  } catch {
    return null;
  }
}

function rememberGithubAccount(environmentId: string, account: string) {
  try {
    window.localStorage.setItem(`${GITHUB_CONFIRM_KEY}:${environmentId}`, account);
  } catch {
    // The in-memory confirmation still applies for this session.
  }
}

export function ConnectorsSettingsPanel() {
  const gt = useGT();
  const { environment } = useSettingsScope();
  const environmentId =
    environment?.connection.phase === "connected" ? environment.environmentId : null;

  return (
    <SettingsPageContainer>
      <SettingsSection
        title={gt`Connectors`}
        description={gt`Choose the GitHub, Codex, Claude, and Gemini accounts this app should use. The app asks you before it uses an account.`}
      >
        {environmentId === null || environment === null ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            <T>Connect an environment to choose accounts.</T>
          </p>
        ) : (
          <div className="grid gap-8 px-4 py-3">
            <GithubConnector environmentId={environmentId} onChanged={() => undefined} />
            <ProviderConnectors
              environmentId={environmentId}
              environmentLabel={environment.label}
            />
            <section className="grid gap-2">
              <h3 className="text-sm font-medium">Composio</h3>
              <p className="text-sm text-muted-foreground">
                <T>
                  GitHub, Codex, Claude, and Gemini connect directly in this app. Composio can be
                  added later with a Composio API key if you want that service instead.
                </T>
              </p>
            </section>
          </div>
        )}
      </SettingsSection>
    </SettingsPageContainer>
  );
}

function GithubConnector({
  environmentId,
  onChanged,
}: {
  readonly environmentId: EnvironmentId;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const discovery = useEnvironmentQuery(
    sourceControlEnvironment.discovery({
      environmentId,
      input: {},
    }),
    useMessages(),
  );
  const github = discovery.data?.sourceControlProviders.find((item) => item.kind === "github");
  const account = github ? Option.getOrNull(github.auth.account) : null;
  const definition = sourceControlClients.find("github");
  const { hosts } = useEnvironmentSettings(environmentId, (settings) =>
    definition ? readHostCredentialSettings(settings, definition.kind) : { hosts: {} },
  );
  const groups = groupHostAccounts(github?.auth.accounts ?? []);
  const host = groups[0]?.host ?? "github.com";
  const selectable = groups[0]?.selectable ?? (account === null ? [] : [account]);
  const [confirmed, setConfirmed] = useState(() => confirmedGithubAccount(environmentId));
  const [choosing, setChoosing] = useState(false);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    label: "save GitHub connector account",
  });
  const asked = account !== null && confirmed === account && !choosing;

  const chooseAccount = async (next: string) => {
    if (definition) {
      await updateSettings({
        environmentId,
        input: {
          patch: {
            sourceControlHosts: {
              [definition.kind]: {
                hosts: nextHostAccountChoices(hosts, host, { account: next }),
              },
            },
          },
        },
      });
    }
    rememberGithubAccount(environmentId, next);
    setConfirmed(next);
    setChoosing(false);
    discovery.refresh();
    onChanged();
  };

  return (
    <section className="grid gap-3">
      <h3 className="text-sm font-medium">GitHub</h3>
      {discovery.isPending && github === undefined ? (
        <p className="text-sm text-muted-foreground">
          <T>Looking up the GitHub accounts on this computer…</T>
        </p>
      ) : account === null ? (
        <p className="text-sm text-muted-foreground">
          <T>No GitHub account is connected yet. Connect the account you want this app to use.</T>
        </p>
      ) : asked ? (
        <p className="text-sm">{gt`This app is using the GitHub account ${{ account }}.`}</p>
      ) : (
        <div className="grid gap-3 rounded-lg border border-border p-4">
          <p className="text-sm">
            {gt`This computer is signed in to GitHub as ${{ account }}. Use this account?`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void chooseAccount(account)}>{gt`Use ${{ account }}`}</Button>
            <Button variant="outline" onClick={() => setChoosing(true)}>
              <T>Choose another account</T>
            </Button>
          </div>
        </div>
      )}
      {asked ? (
        <Button variant="outline" onClick={() => setChoosing(true)}>
          <T>Choose another account</T>
        </Button>
      ) : null}
      {choosing ? (
        <div className="grid gap-2">
          {selectable.map((login) => (
            <Button
              key={login}
              variant={login === account ? "default" : "outline"}
              onClick={() => void chooseAccount(login)}
            >
              {gt`Use ${{ account: login }}`}
            </Button>
          ))}
        </div>
      ) : null}
      {definition?.credentials?.appSignIn && github?.appSignIn === true ? (
        <SourceControlAppSignInSettings
          environmentId={environmentId}
          definition={definition}
          appSignIn={definition.credentials.appSignIn}
          account={account}
          onChanged={() => {
            discovery.refresh();
            onChanged();
          }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          <T>
            To add another GitHub account, sign in with the GitHub CLI on this computer, then rescan
            and choose that account here.
          </T>
        </p>
      )}
      {definition?.credentials && github?.auth && github.status === "available" ? (
        <SourceControlAccountSettings
          environmentId={environmentId}
          definition={definition}
          credentials={definition.credentials}
          auth={github.auth}
          onSaved={() => {
            discovery.refresh();
            onChanged();
          }}
        />
      ) : null}
    </section>
  );
}

function ProviderConnectors({
  environmentId,
  environmentLabel,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
}) {
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  const claude = providers.filter((provider) => provider.driver === "claudeAgent");
  const codex = providers.filter((provider) => provider.driver === "codex");
  const gemini = providers.filter((provider) => provider.driver === "antigravity");
  return (
    <>
      <ProviderConnectorGroup
        title="Codex"
        environmentId={environmentId}
        environmentLabel={environmentLabel}
        providers={codex}
      />
      <ProviderConnectorGroup
        title="Claude"
        environmentId={environmentId}
        environmentLabel={environmentLabel}
        providers={claude}
      />
      <ProviderConnectorGroup
        title="Gemini"
        environmentId={environmentId}
        environmentLabel={environmentLabel}
        providers={gemini}
      />
    </>
  );
}

function ProviderConnectorGroup({
  title,
  environmentId,
  environmentLabel,
  providers,
}: {
  readonly title: string;
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly providers: ReadonlyArray<ServerProvider>;
}) {
  const gt = useGT();
  const persistProviderInstance = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const instances = useEnvironmentSettings(
    environmentId,
    (settings) => settings.providerInstances ?? {},
  );
  const [setupError, setSetupError] = useState<string | null>(null);
  const gemini = title === "Gemini";

  const saveInstance = async (
    instanceId: ProviderInstanceId,
    instance: ProviderInstanceConfig,
    operation: "create" | "upsert",
  ) => {
    setSetupError(null);
    const result = await persistProviderInstance({ operation, instanceId, instance });
    if (result._tag === "Failure") {
      setSetupError(gt`Could not update ${{ provider: title }}. Try again.`);
    }
  };

  if (providers.length === 0) {
    return (
      <section className="grid gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-sm text-muted-foreground">
          {gt`${{ provider: title }} is not set up on this environment yet.`}
        </p>
        {gemini ? (
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            onClick={() =>
              void saveInstance(
                ProviderInstanceId.make("antigravity"),
                {
                  driver: ProviderDriverKind.make("antigravity"),
                  displayName: "Gemini",
                  enabled: true,
                },
                "create",
              )
            }
          >
            {gt`Set up ${{ provider: title }}`}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            {gt`Open Providers to add ${{ provider: title }}, then connect the account you want.`}
          </p>
        )}
        {setupError ? <p className="text-sm text-destructive">{setupError}</p> : null}
      </section>
    );
  }
  return (
    <section className="grid gap-3">
      <h3 className="text-sm font-medium">{title}</h3>
      {providers.map((provider) => {
        const signedIn = provider.auth.status === "authenticated";
        const instance = instances[provider.instanceId];
        return (
          <div key={provider.instanceId} className="grid gap-2">
            <p className="text-sm text-muted-foreground">
              {signedIn
                ? gt`${{ provider: title }} is connected. Reconnect if you want a different account.`
                : gt`Connect the ${{ provider: title }} account you want this app to use.`}
            </p>
            {!provider.enabled ? (
              <Button
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={() =>
                  void saveInstance(
                    provider.instanceId,
                    {
                      ...(instance ?? { driver: provider.driver }),
                      enabled: true,
                    },
                    "upsert",
                  )
                }
              >
                {gt`Enable ${{ provider: title }}`}
              </Button>
            ) : null}
            {gemini && !provider.installed ? (
              <GeminiInstallActions
                environmentId={environmentId}
                instanceId={provider.instanceId}
              />
            ) : null}
            <ProviderAuthenticationSection
              environmentId={environmentId}
              environmentLabel={environmentLabel}
              instanceId={provider.instanceId}
              provider={provider}
              readOnly={false}
            />
          </div>
        );
      })}
      {setupError ? <p className="text-sm text-destructive">{setupError}</p> : null}
    </section>
  );
}

function GeminiInstallActions({
  environmentId,
  instanceId,
}: {
  readonly environmentId: EnvironmentId;
  readonly instanceId: ProviderInstanceId;
}) {
  const gt = useGT();
  const target = { environmentId, input: { instanceId } };
  const installQuery = useEnvironmentQuery(
    serverEnvironment.providerInstallState(target),
    useMessages(),
  );
  const startInstall = useAtomCommand(serverEnvironment.startProviderInstall, {
    reportFailure: false,
    reportDefect: false,
  });
  const installation = installQuery.data;
  const installing =
    installation?.phase === "downloading" ||
    installation?.phase === "extracting" ||
    installation?.phase === "verifying";
  const status =
    installation?.phase === "downloading"
      ? gt`Installing Gemini…`
      : installation?.phase === "extracting" || installation?.phase === "verifying"
        ? gt`Finishing the Gemini install…`
        : installation?.phase === "failed"
          ? (installation.message ?? gt`Gemini install failed.`)
          : gt`Gemini needs a one-time install on this computer before you can sign in.`;
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">{status}</p>
      {!installing ? (
        <Button
          size="sm"
          variant="outline"
          className="w-fit"
          onClick={() => void startInstall(target)}
        >
          {installation?.phase === "failed" || installation?.phase === "cancelled"
            ? gt`Retry Gemini install`
            : gt`Install Gemini`}
        </Button>
      ) : null}
    </div>
  );
}
