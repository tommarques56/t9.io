import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function T9Wordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const aspectRatio = 94.3941 / 56.96;
  return (
    <Svg
      accessibilityLabel="T9"
      height={props.height}
      width={props.height * aspectRatio}
      viewBox="15.5309 37 94.3941 56.96"
    >
      <ThemedPath
        fillRule="evenodd"
        d="M33.4509 93V47.56H15.5309V37H64.3309V47.56H46.4109V93H33.4509ZM87.4 37.1C75.9 37.1 66.8 46.4 66.8 57.8C66.8 67.6 73.4 75.5 82.6 77.7C79.1 84.6 73.1 90.1 65.6 93.1L73.4 93.9C87.2 90.4 98.2 79.6 101.7 66.4C106.6 63.2 109.8 57.4 109.8 50.9C109.8 43.1 102.6 37.1 87.4 37.1ZM87.4 47.6C92.7 47.6 96.9 51.7 96.9 57.1C96.9 62.5 92.7 66.6 87.4 66.6C82.1 66.6 77.9 62.5 77.9 57.1C77.9 51.7 82.1 47.6 87.4 47.6Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
}
