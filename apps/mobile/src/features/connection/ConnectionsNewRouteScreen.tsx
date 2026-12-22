import { redeemAccountEnvironmentSession } from "@t9.io/client-runtime/account/environment-session";
import {
  BearerConnectionCredential,
  BearerConnectionProfile,
  BearerConnectionRegistration,
  BearerConnectionTarget,
} from "@t9.io/client-runtime/connection";
import type { EnvironmentId } from "@t9.io/contracts";
import { T, useGT } from "gt-react-native";
import type { StaticScreenProps } from "@react-navigation/native";
import { View } from "react-native";

import { Button } from "../../components/ui/Button";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../components/ui/AppText";
import { environmentCatalog } from "../../connection/catalog";
import { useAccountEnvironments } from "../../hooks/useAccountEnvironments";
import { useAccountSession } from "../../hooks/useAccountSession";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsScreen } from "../settings/components/SettingsScreen";
import { openAccount } from "../layout/account-presentation";

export function ConnectionsNewRouteScreen(
  _props: StaticScreenProps<
    | {
        readonly mode?: string;
        readonly pairingUrl?: string;
        readonly autoConnect?: string;
        readonly routeFor?: string;
        readonly linked?: string;
      }
    | undefined
  >,
) {
  const gt = useGT();
  const account = useAccountSession();
  const accountEnvironments = useAccountEnvironments();
  const registerEnvironment = useAtomCommand(environmentCatalog.register, {
    label: "account environment register",
    reportFailure: false,
  });

  return (
    <SettingsScreen title={gt`Add environment`}>
      <View className="gap-3 px-5 py-6">
        {account.signedIn ? (
          <>
            <Text className="text-base text-foreground">
              <T>Computers on your account appear here. Connect one to load its projects.</T>
            </Text>
            {accountEnvironments.loading ? (
              <View className="items-center py-6">
                <AppActivityIndicator colorClassName="accent-icon" />
              </View>
            ) : accountEnvironments.error ? (
              <Text className="text-sm text-foreground-muted">{accountEnvironments.error}</Text>
            ) : accountEnvironments.environments.length === 0 ? (
              <Text className="text-sm text-foreground-muted">
                <T>
                  No computers are published on this account yet. Sign in on the desktop app first.
                </T>
              </Text>
            ) : (
              accountEnvironments.environments.map((environment) => (
                <View
                  key={environment.environmentId}
                  className="flex-row items-center gap-3 rounded-[24px] bg-grouped-card px-4 py-3"
                >
                  <Text className="min-w-0 flex-1 text-base text-foreground">
                    {environment.label ?? environment.environmentId}
                  </Text>
                  <Button
                    label={gt`Connect`}
                    tone="secondary"
                    size="compact"
                    onPress={() => {
                      void (async () => {
                        if (account.accessToken === null || environment.endpoint === null) return;
                        const session = await redeemAccountEnvironmentSession({
                          endpoint: environment.endpoint,
                          environmentId: environment.environmentId,
                          accessToken: account.accessToken,
                        });
                        if (session === null) return;
                        const environmentId = environment.environmentId as EnvironmentId;
                        const label = environment.label ?? environment.environmentId;
                        const connectionId = `bearer:${environment.environmentId}`;
                        await registerEnvironment(
                          new BearerConnectionRegistration({
                            target: new BearerConnectionTarget({
                              environmentId,
                              label,
                              connectionId,
                            }),
                            profile: new BearerConnectionProfile({
                              connectionId,
                              environmentId,
                              label,
                              httpBaseUrl: session.httpBaseUrl,
                              wsBaseUrl: session.wsBaseUrl,
                            }),
                            credential: new BearerConnectionCredential({ token: session.token }),
                          }),
                        );
                      })();
                    }}
                  />
                </View>
              ))
            )}
          </>
        ) : (
          <>
            <Text className="text-base text-foreground">
              <T>This phone uses your account. Sign in to reach your models and chats.</T>
            </Text>
            <Button label={gt`Sign in`} onPress={openAccount} />
          </>
        )}
      </View>
    </SettingsScreen>
  );
}
