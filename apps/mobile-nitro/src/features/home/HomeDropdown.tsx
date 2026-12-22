import { Text, View } from "nitro-ui-renderer";

import { Icon } from "../../ui/Icon.tsx";
import { MenuOverlay, type MenuItem } from "../../ui/MenuButton.tsx";
import { useTheme } from "../../ui/theme.ts";

export function HomeDropdown(props: {
  readonly label: string;
  readonly accessibilityTitle?: string;
  readonly items: ReadonlyArray<MenuItem>;
  readonly onSelect: (id: string) => void;
}) {
  const theme = useTheme();
  return (
    <View
      layout={{
        minHeight: 44,
        paddingLeft: 14,
        paddingRight: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        alignSelf: "flex-start",
      }}
      style={{ background: theme.secondaryFill, cornerRadius: 22 }}
    >
      <Text fontSize={13} color={theme.foreground}>
        {props.label}
      </Text>
      <Icon name="chevron.down" size={12} color={theme.secondary} />
      <MenuOverlay
        accessibilityTitle={props.accessibilityTitle ?? props.label}
        items={props.items}
        onSelect={props.onSelect}
      />
    </View>
  );
}
