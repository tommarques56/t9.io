import { Menu } from "../../components/ui/Menu";
import { ControlPill } from "../../components/ui/ControlPill";

export function HomeDropdown(props: {
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly title?: string;
  readonly actions: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly destructive?: boolean;
    readonly selected?: boolean;
  }>;
  readonly onSelect: (id: string) => void;
}) {
  const accessibilityLabel = props.accessibilityLabel ?? props.label;
  return (
    <Menu
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      title={props.title ?? props.label}
      actions={props.actions.map((action) => ({
        id: action.id,
        title: action.title,
        attributes: action.destructive ? { destructive: true } : undefined,
        state: action.selected ? "on" : "off",
      }))}
      onPressAction={({ nativeEvent }) => props.onSelect(nativeEvent.event)}
    >
      <ControlPill
        variant="pill"
        icon="chevron.down"
        label={props.label}
        accessibilityLabel={accessibilityLabel}
      />
    </Menu>
  );
}
