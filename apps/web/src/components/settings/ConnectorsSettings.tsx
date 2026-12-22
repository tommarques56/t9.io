import { type EnvironmentId } from "@t9.io/contracts";
import {
  readHostCredentialSettings,
  sourceControlClients,
} from "@t9.io/client-runtime/source-control-clients";
import * as Option from "effect/Option";
import { useState } from "react";
import { T, useGT, useMessages } from "gt-react";

import { useEnvironmentSettings } from "../../hooks/useSettings";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { sourceControlEnvironment } from "../../state/sourceControl";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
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
        description={gt`GitHub for this computer. Agent sign-in is on the Providers page.`}
      >
        {environmentId === null || environment === null ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            <T>Connect an environment to choose accounts.</T>
          </p>
        ) : (
          <div className="grid gap-8 px-4 py-3">
            <GithubConnector environmentId={environmentId} onChanged={() => undefined} />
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
