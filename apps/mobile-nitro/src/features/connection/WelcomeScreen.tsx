import { msg } from "gt-i18n";
import { ScrollView, ScrollViewContent, Text, useRootContext } from "nitro-ui-renderer";

import { WelcomeIntro } from "./WelcomeIntro.tsx";
import { useMessages } from "../../i18n/messages.ts";
import { useViewControllerSize } from "../../navigation/createSheetStackNavigator.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useBottomInset } from "../../ui/bottomInsets.ts";
import { useSafeArea } from "../../ui/safeArea.ts";
import { useTheme } from "../../ui/theme.ts";

// Backgrounds match the edges of the welcome artwork.
const palettes = {
  dark: {
    background: "#1a0204",
    foreground: "#f7efe4",
    muted: "#d7c4b4",
    underline: "#8a6a62",
    button: "#7a1e2c",
    buttonText: "#f7efe4",
  },
  light: {
    background: "#faf1e0",
    foreground: "#2a1a16",
    muted: "#6c564c",
    underline: "#b08980",
    button: "#7a1e2c",
    buttonText: "#f7efe4",
  },
} as const;

const buttonLayout = {
  minHeight: 54,
  alignSelf: "stretch",
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  gap: 10,
  paddingLeft: 16,
  paddingRight: 16,
  paddingTop: 12,
  paddingBottom: 12,
} as const;

export function WelcomeScreen(props: {
  readonly onSignIn: () => void;
  readonly onPair: () => void;
}) {
  const m = useMessages();
  const { appearance } = useTheme();
  const colors = palettes[appearance];
  const { width, height } = useViewControllerSize(useRootContext());
  const insets = useSafeArea("top", "left", "right");
  const bottomInset = useBottomInset();
  const availableHeight = Math.max(0, height - insets.top - bottomInset);
  const artWidth = Math.min(600, Math.max(0, width - insets.left - insets.right));
  return (
    <ScrollView
      style={{ background: colors.background }}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}
    >
      <ScrollViewContent
        layout={{
          alignItems: "center",
          justifyContent: "center",
          minHeight: height,
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: bottomInset + 24,
        }}
      >
        <WelcomeIntro
          scheme={appearance}
          width={Math.min(artWidth, (Math.max(140, availableHeight - 322) * 640) / 380)}
        >
          <Text
            fontSize={32}
            lineHeight={39}
            fontWeight="bold"
            color={colors.foreground}
            numberOfLines={0}
            textAlign="center"
          >
            {m(msg`Welcome to ${{ product: "T9.io" }}`)}
          </Text>
          <Text
            fontSize={17}
            lineHeight={24}
            color={colors.muted}
            numberOfLines={0}
            textAlign="center"
            layout={{ marginTop: 12, maxWidth: 246 }}
          >
            {m(msg("Sign in to use T9.io on this phone."))}
          </Text>
          <Pressable
            onPress={props.onSignIn}
            layout={{
              marginTop: 36,
              ...buttonLayout,
            }}
            style={{ background: colors.button, cornerRadius: 18 }}
          >
            <Text
              fontSize={17}
              fontWeight="bold"
              color={colors.buttonText}
              numberOfLines={0}
              textAlign="center"
              layout={{ flexShrink: 1 }}
            >
              {m(msg("Sign in"))}
            </Text>
            <Icon name="arrow.right" size={17} color={colors.buttonText} />
          </Pressable>
          {null}
        </WelcomeIntro>
      </ScrollViewContent>
    </ScrollView>
  );
}
