import { useAtomValue } from "@effect/atom-react";
import { msg } from "gt-i18n";
import { Text, View } from "nitro-ui-renderer";

import { useAccountEnvironments } from "../../cloud/useAccountEnvironments.ts";
import { hasSupabasePublicConfig } from "../../cloud/supabaseClient.ts";
import { useMessages } from "../../i18n/messages.ts";
import { cloudAccountAtom, connectAccountEnvironment } from "../../state/cloud.ts";
import { Button } from "../../ui/Button.tsx";
import { useTheme } from "../../ui/theme.ts";
import { openAccount } from "./T9ConnectProfilePage.tsx";

export function AddEnvironmentScreen() {
  const m = useMessages();
  const theme = useTheme();
  const account = useAtomValue(cloudAccountAtom);
  const accountEnvironments = useAccountEnvironments(account !== null && hasSupabasePublicConfig());

  if (account === null) {
    return (
      <View layout={{ padding: 20, gap: 12 }} style={{ background: theme.screen }}>
        <Text fontSize={16} color={theme.foreground}>
          {m(msg("This phone uses your account. Sign in to reach your models and chats."))}
        </Text>
        <Button label={m(msg("Sign in"))} onPress={openAccount} />
      </View>
    );
  }

  return (
    <View layout={{ padding: 20, gap: 12 }} style={{ background: theme.screen }}>
      <Text fontSize={16} color={theme.foreground}>
        {m(msg("Computers on your account appear here. Connect one to load its projects."))}
      </Text>
      {accountEnvironments.loading ? (
        <Text fontSize={14} color={theme.secondary}>
          {m(msg("Loading linked cloud environments."))}
        </Text>
      ) : accountEnvironments.error !== null ? (
        <Text fontSize={14} color={theme.secondary}>
          {accountEnvironments.error}
        </Text>
      ) : accountEnvironments.environments.length === 0 ? (
        <Text fontSize={14} color={theme.secondary}>
          {m(
            msg(
              "No computers are published on this account yet. Sign in on the desktop app first.",
            ),
          )}
        </Text>
      ) : (
        accountEnvironments.environments.map((environment) => (
          <View
            key={environment.environmentId}
            layout={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 16,
            }}
            style={{ background: theme.groupedCard, cornerRadius: 24 }}
          >
            <Text fontSize={16} color={theme.foreground} layout={{ flex: 1 }}>
              {environment.label ?? environment.environmentId}
            </Text>
            <Button
              label={m(msg("Connect"))}
              onPress={() => {
                void connectAccountEnvironment(environment);
              }}
            />
          </View>
        ))
      )}
    </View>
  );
}
