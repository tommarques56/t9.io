import { type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { msg, useGT, useMessages } from "gt-react-native";

import { workspaceConnectionTone } from "@t9.io/client-runtime/state/workspace";
import { cn } from "../../lib/cn";
import { useWorkspaceState } from "../../state/workspace";

const TONE_DOT_CLASS = {
  connected: "bg-adaptive-emerald-600-400",
  busy: "bg-adaptive-amber-700-400",
  error: "bg-adaptive-rose-600-400",
} as const;

const DOT_SIZE = 9;

/**
 * The workspace header's brand plus a connection-health dot: green when
 * connected, orange while connecting, red on failure. The dot replaces the old
 * status text, and pressing it opens the environment settings as the status did.
 */
export function WorkspaceConnectionTitle(props: {
  readonly brand: ReactNode;
  readonly onPress?: () => void;
  readonly grow?: boolean;
  readonly statusOffset?: number;
  readonly maxWidth?: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const { state } = useWorkspaceState();
  const tone = workspaceConnectionTone(state);

  const label =
    state.networkStatus === "offline"
      ? m(msg("You are offline"))
      : tone === "connected"
        ? m(msg({ context: "connection status" })`Connected`)
        : tone === "busy"
          ? m(msg("Connecting..."))
          : m(msg("Connection failed"));

  return (
    <View
      className="flex-row items-center"
      style={[
        { minWidth: 0 },
        props.grow ? { flex: 1 } : null,
        props.maxWidth === undefined ? null : { maxWidth: props.maxWidth },
      ]}
    >
      {props.brand}
      {tone !== null ? (
        <Pressable
          accessibilityLabel={label}
          accessibilityRole={props.onPress === undefined ? undefined : "button"}
          {...(props.onPress === undefined
            ? {}
            : { accessibilityHint: gt`Opens environment settings` })}
          disabled={props.onPress === undefined}
          hitSlop={8}
          onPress={props.onPress}
          style={{ marginLeft: (props.statusOffset ?? 0) + 6 }}
        >
          <View
            className={cn("rounded-full", TONE_DOT_CLASS[tone])}
            style={{ width: DOT_SIZE, height: DOT_SIZE }}
          />
        </Pressable>
      ) : null}
    </View>
  );
}
