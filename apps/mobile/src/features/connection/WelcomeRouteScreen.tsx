import { useAuth } from "../cloud/supabaseAuth";
import { useAtomValue } from "@effect/atom-react";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useGT } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, StatusBar, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { preloadWelcomeArt, WelcomeIntro } from "../../components/ui/WelcomeIntro";
import { useControlTheme } from "../../components/ui/useControlTheme";
import { releaseLaunchSplashForWelcome } from "../../lib/launch-splash";
import { resetRootStack } from "../../lib/root-stack-reset";
import { rootNavigationRef, whenRootNavigationReady } from "../../lib/rootNavigation";
import { accountSheetPresentedAtom, openAccount } from "../layout/account-presentation";

// Backgrounds match the native splash and the edges of the welcome artwork.
const palettes = {
  dark: {
    background: "#1a0204",
    foreground: "#f7efe4",
    muted: "#d7c4b4",
    underline: "#8a6a62",
    button: "#7a1e2c",
    buttonText: "#f7efe4",
    statusBar: "light-content",
  },
  light: {
    background: "#faf1e0",
    foreground: "#2a1a16",
    muted: "#6c564c",
    underline: "#b08980",
    button: "#7a1e2c",
    buttonText: "#f7efe4",
    statusBar: "dark-content",
  },
} as const;

export function WelcomeRouteScreen() {
  const gt = useGT();
  const navigation = useNavigation<NativeStackNavigationProp<ReactNavigation.RootParamList>>();
  const insets = useSafeAreaInsets();
  const signIn = gt`Sign in`;
  const focused = useIsFocused();
  const accountPresented = useAtomValue(accountSheetPresentedAtom);
  const colors = palettes[useControlTheme().colorScheme];
  const { isSignedIn } = useAuth({ treatPendingAsSignedOut: false });

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- React mounts Welcome before iOS presents it; hiding the launch splash before then shows what is under it.
  useEffect(
    () =>
      navigation.addListener("transitionEnd", (event) => {
        if (event.data.closing) return;
        releaseLaunchSplashForWelcome();
        uncoverSignOut?.();
      }),
    [navigation],
  );

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- sign-in finishes in the account sheet; leave Welcome as soon as the session exists
  useEffect(() => {
    if (!isSignedIn || accountPresented) return;
    whenRootNavigationReady(() => {
      const routes = rootNavigationRef.getRootState()?.routes;
      if (!routes?.some((route) => route.name === "Welcome")) return;
      resetRootStack(navigation, () => ({
        index: 0,
        routes: [{ name: "Home" }],
      }));
    });
  }, [accountPresented, isSignedIn, navigation]);

  if (isSignedIn) {
    return (
      <View
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: colors.background }}
      >
        <AppActivityIndicator />
      </View>
    );
  }

  return (
    <View className="flex-1" style={{ backgroundColor: colors.background }}>
      {focused ? <StatusBar barStyle={colors.statusBar} /> : null}
      <ScreenScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          alignItems: "center",
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 20) + 24,
        }}
      >
        <WelcomeIntro>
          <Text
            accessibilityRole="header"
            className="text-center font-t9-bold"
            style={{ fontSize: 32, lineHeight: 39, letterSpacing: -1.25, color: colors.foreground }}
          >
            {gt`Welcome to ${{ product: "T9.io" }}`}
          </Text>
          <Text
            className="mt-3 max-w-[246px] text-center"
            style={{ fontSize: 17, lineHeight: 24, color: colors.muted }}
          >
            {gt`Sign in to use T9.io on this phone.`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={signIn}
            onPress={openAccount}
            className="mt-9 min-h-[54px] w-full flex-row items-center justify-center gap-2.5 rounded-[18px] px-4 py-3 active:opacity-75"
            style={{ backgroundColor: colors.button }}
          >
            <Text
              className="shrink text-center font-t9-bold"
              style={{ fontSize: 17, color: colors.buttonText }}
            >
              {signIn}
            </Text>
            <SymbolView
              name="arrow.right"
              size={17}
              weight="semibold"
              tintColor={colors.buttonText}
            />
          </Pressable>
          {null}
        </WelcomeIntro>
      </ScreenScrollView>
    </View>
  );
}

const SIGN_OUT_FADE_MS = 250;
// Bundled images decode in a few frames; the limits keep a failed decode or a stuck navigation
// from holding the cover.
const SIGN_OUT_PRELOAD_MS = 1_500;
const SIGN_OUT_COVER_MS = 4_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let uncoverSignOut: (() => void) | null = null;

/**
 * Signing out removes the account's environments in the background. With none left the app has
 * nothing to show, so it fades to Welcome's background and opens Welcome behind it. Welcome's
 * route cannot fade itself: a modal cross-dissolve dims both screens over the black window.
 */
export function WelcomeAfterSignOut() {
  const { isSignedIn } = useAuth({ treatPendingAsSignedOut: false });
  const { colorScheme } = useControlTheme();
  const colors = palettes[colorScheme];
  const accountPresented = useAtomValue(accountSheetPresentedAtom);
  const wasSignedIn = useRef(false);
  const [cover, setCover] = useState<"hidden" | "fading" | "ready">("hidden");
  const covering = cover !== "hidden";

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- Clerk and the catalog change outside React; a sign-out that empties the catalog starts the cover.
  useEffect(() => {
    if (isSignedIn) wasSignedIn.current = true;
    if (isSignedIn !== false || !wasSignedIn.current) return;
    wasSignedIn.current = false;
    setCover("fading");
  }, [isSignedIn]);

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- keep the cover until Welcome reports its native presentation has finished.
  useEffect(() => {
    if (!covering) return;
    const uncover = () => setCover("hidden");
    uncoverSignOut = uncover;
    let cancelled = false;
    // Welcome's first frame must already hold the decoded artwork, as at launch.
    void Promise.all([
      Promise.race([preloadWelcomeArt(colorScheme).catch(() => {}), wait(SIGN_OUT_PRELOAD_MS)]),
      wait(SIGN_OUT_FADE_MS),
    ]).then(() => {
      if (!cancelled) setCover("ready");
    });
    const limit = setTimeout(uncover, SIGN_OUT_COVER_MS);
    return () => {
      cancelled = true;
      clearTimeout(limit);
      if (uncoverSignOut === uncover) uncoverSignOut = null;
    };
  }, [colorScheme, covering]);

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- UIKit cannot present Welcome until the account sheet has finished dismissing.
  useEffect(() => {
    if (cover !== "ready" || accountPresented) return;
    whenRootNavigationReady(() =>
      resetRootStack(rootNavigationRef, (state) => {
        const home = state.routes.find((route) => route.name === "Home") ?? { name: "Home" };
        return { ...state, index: 1, routes: [home, { name: "Welcome" }] };
      }),
    );
  }, [accountPresented, cover]);

  if (!covering) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(SIGN_OUT_FADE_MS)}
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
    />
  );
}
