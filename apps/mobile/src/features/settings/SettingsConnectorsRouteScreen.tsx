import {
  sourceControlClients,
  readHostCredentialSettings,
} from "@t9.io/client-runtime/source-control-clients";
import { useNavigation } from "@react-navigation/native";
import * as Option from "effect/Option";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { sourceControlEnvironment } from "../../state/sourceControl";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { AppSignInRow } from "./components/SourceControlSignInSection";
import { ConnectEnvironmentPrompt } from "./components/ConnectEnvironmentPrompt";
import { useSettingsEnvironmentMenu } from "./components/SettingsEnvironmentFilterHeader";
import { useSettingsEnvironmentFilter, type SettingsTarget } from "./settings-environment-filter";
import { useAccountConnectors } from "../../hooks/useAccountConnectors";

export function SettingsConnectorsRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const environmentMenu = useSettingsEnvironmentMenu();
  const { selectedTargets } = useSettingsEnvironmentFilter();
  const environment = selectedTargets[0];
  const accountConnectors = useAccountConnectors();

  return (
    <SettingsScreen title={gt`Connectors`} menus={[environmentMenu]}>
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <Text className="text-sm leading-normal text-foreground-muted">
          <T>GitHub for this computer. Agent sign-in is on the Providers page.</T>
        </Text>
        {environment === undefined ? (
          accountConnectors.signedIn ? (
            <AccountGithubConnector />
          ) : (
            <ConnectEnvironmentPrompt detail={gt`Connect an environment to choose accounts.`} />
          )
        ) : (
          <MobileGithubConnector environment={environment} />
        )}
      </ScrollView>
    </SettingsScreen>
  );
}

function AccountGithubConnector() {
  const gt = useGT();
  const accountConnectors = useAccountConnectors();
  const account = accountConnectors.connectors.githubAccount;
  return (
    <>
      <SettingsSection title="GitHub">
        <View className="gap-3 p-4">
          {accountConnectors.loading ? (
            <Text className="text-sm leading-normal text-foreground-muted">
              <T>Loading account connectors</T>
            </Text>
          ) : account === null ? (
            <Text className="text-sm leading-normal text-foreground-muted">
              <T>
                No GitHub account is saved on this account yet. Connect GitHub on your computer,
                then it appears here.
              </T>
            </Text>
          ) : (
            <Text className="text-sm leading-normal text-foreground">
              {gt`This account is using GitHub as ${{ account }}.`}
            </Text>
          )}
          {accountConnectors.pending.map((request) => (
            <Text key={request.requestId} className="text-sm leading-normal text-foreground-muted">
              {request.error === null
                ? gt`Waiting to clone ${{ repository: request.repository }}.`
                : request.error}
            </Text>
          ))}
        </View>
      </SettingsSection>
    </>
  );
}

function MobileGithubConnector({ environment }: { readonly environment: SettingsTarget }) {
  const gt = useGT();
  const navigation = useNavigation();
  const discovery = useEnvironmentQuery(
    sourceControlEnvironment.discovery({
      environmentId: environment.environmentId,
      input: {},
    }),
  );
  const github = discovery.data?.sourceControlProviders.find((item) => item.kind === "github");
  const account = github ? Option.getOrNull(github.auth.account) : null;
  const definition = sourceControlClients.find("github");
  const accounts =
    github?.auth.accounts
      ?.filter((entry) => entry.authenticated && entry.environmentVariable === undefined)
      .map((entry) => entry.account) ?? (account === null ? [] : [account]);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    label: "save GitHub connector account",
  });
  const asked = account !== null && confirmed === account && !choosing;
  const host =
    github?.auth.accounts?.find((entry) => entry.account === account)?.host ?? "github.com";

  const chooseAccount = async (next: string) => {
    if (definition) {
      const { hosts } = readHostCredentialSettings(
        environment.serverConfig.settings,
        definition.kind,
      );
      const previous = hosts[host];
      await updateSettings({
        environmentId: environment.environmentId,
        input: {
          patch: {
            sourceControlHosts: {
              [definition.kind]: {
                hosts: {
                  ...hosts,
                  [host]: {
                    enabled: previous?.enabled ?? true,
                    account: next,
                    ...(previous?.owners ? { owners: previous.owners } : {}),
                    ...(previous?.repositories ? { repositories: previous.repositories } : {}),
                  },
                },
              },
            },
          },
        },
      });
    }
    setConfirmed(next);
    setChoosing(false);
  };

  return (
    <SettingsSection title="GitHub">
      <View className="gap-3 p-4">
        {account === null ? (
          <Text className="text-sm leading-normal text-foreground-muted">
            <T>No GitHub account is connected yet. Connect the account you want this app to use.</T>
          </Text>
        ) : asked ? (
          <Text className="text-sm leading-normal text-foreground">
            {gt`This app is using the GitHub account ${{ account }}.`}
          </Text>
        ) : (
          <>
            <Text className="text-sm leading-normal text-foreground">
              {gt`This computer is signed in to GitHub as ${{ account }}. Use this account?`}
            </Text>
            <Button label={gt`Use ${{ account }}`} onPress={() => void chooseAccount(account)} />
            <Button label={gt`Choose another account`} onPress={() => setChoosing(true)} />
          </>
        )}
        {choosing
          ? accounts.map((login) => (
              <Button
                key={login}
                label={gt`Use ${{ account: login }}`}
                onPress={() => void chooseAccount(login)}
              />
            ))
          : null}
        {definition?.credentials?.appSignIn && github?.appSignIn === true ? (
          <AppSignInRow
            environment={environment}
            label={gt`Connect GitHub`}
            definition={definition}
            appSignIn={definition.credentials.appSignIn}
            disabled={false}
          />
        ) : (
          <Text className="text-sm leading-normal text-foreground-muted">
            <T>
              To use a different GitHub account, sign in on the computer, then come back here and
              choose that account.
            </T>
          </Text>
        )}
        <Button
          label={gt`Open source control accounts`}
          onPress={() => navigation.navigate("SettingsEnvironmentSourceControl" as never)}
        />
      </View>
    </SettingsSection>
  );
}
