import { type ReactNode, useEffect } from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useResolveClassNames } from "uniwind";

export function HomeSurface(props: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const screen = useResolveClassNames("bg-screen");
  const grouped = useResolveClassNames("bg-grouped-card");
  const progress = useSharedValue(0);
  const from = typeof screen.backgroundColor === "string" ? screen.backgroundColor : "#f7f1e6";
  const to = typeof grouped.backgroundColor === "string" ? grouped.backgroundColor : "#efe4d2";

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- starts the one-shot intro fade on mount; the shared value drives the UI-thread animation
  useEffect(() => {
    progress.value = withTiming(1, { duration: 280 });
  }, [progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [from, to]),
  }));

  return (
    <Animated.View className={props.className} style={[animatedStyle, props.style]}>
      {props.children}
    </Animated.View>
  );
}
