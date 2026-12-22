import { Image, type ImageRef } from "expo-image";
import { useEffect, useState, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { contentOpacity, duration, maxLoadWait } from "@t9.io/client-runtime/welcome-motion";

import { useControlTheme } from "./useControlTheme";

type Scheme = "light" | "dark";
const sources = {
  dark: require("../../../assets/splash/welcome-dark.png"),
  light: require("../../../assets/splash/welcome-light.png"),
} satisfies Record<Scheme, number>;

const decoded: Partial<Record<Scheme, ImageRef>> = {};

/**
 * Decodes the artwork before Welcome opens. A decoded image draws in the frame its view mounts;
 * a source loads a few frames later, which shows as a blank flash.
 */
export async function preloadWelcomeArt(scheme: Scheme) {
  if (decoded[scheme]) return;
  decoded[scheme] = await Image.loadAsync(sources[scheme]);
}

export function WelcomeIntro({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const availableHeight = window.height - insets.top - insets.bottom;
  const width = Math.max(
    0,
    Math.min(window.width, 600, (Math.max(140, availableHeight - 322) * 640) / 380),
  );
  const reduced = useReducedMotion();
  const clock = useSharedValue(reduced ? duration : 0);
  const { colorScheme } = useControlTheme();
  const [ready, setReady] = useState(() => decoded[colorScheme] !== undefined);
  const contentStyle = useAnimatedStyle(() => ({ opacity: contentOpacity(clock.get()) }));

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- Start the native clock once the welcome art is decoded; the timer keeps missing artwork from holding sign-in.
  useEffect(() => {
    if (!ready) {
      const timeout = setTimeout(() => setReady(true), maxLoadWait);
      void preloadWelcomeArt(colorScheme).then(
        () => setReady(true),
        () => setReady(true),
      );
      return () => clearTimeout(timeout);
    }
    if (!reduced) {
      clock.set(withTiming(duration, { duration, easing: Easing.linear }));
    }
  }, [clock, colorScheme, ready, reduced]);

  return (
    <>
      <View pointerEvents="none" style={{ width, height: (width * 380) / 640 }}>
        {ready ? (
          <Image
            accessible={false}
            source={decoded[colorScheme] ?? sources[colorScheme]}
            contentFit="cover"
            allowDownscaling={false}
            transition={null}
            style={{ width, height: (width * 380) / 640 }}
          />
        ) : null}
      </View>
      <Animated.View className="mt-4 w-full max-w-[432px] items-center px-6" style={contentStyle}>
        {children}
      </Animated.View>
    </>
  );
}
