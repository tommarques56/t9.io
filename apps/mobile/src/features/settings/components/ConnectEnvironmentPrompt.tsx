import { T } from "gt-react-native";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";

/** Lets Settings pages stay open when no environment is connected. */
export function ConnectEnvironmentPrompt(props: { readonly detail: string }) {
  return (
    <View className="gap-3">
      <Text className="text-sm leading-normal text-foreground-muted">{props.detail}</Text>
      <Text className="text-sm leading-normal text-foreground-muted">
        <T>Sign in on the desktop app so this phone can load that computer through your account.</T>
      </Text>
    </View>
  );
}
