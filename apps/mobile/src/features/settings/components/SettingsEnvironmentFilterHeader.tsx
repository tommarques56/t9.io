import { useGT } from "gt-react-native";

import type { AppBarMenu } from "../../../components/ui/AppBar.types";
import { useSettingsEnvironmentFilter } from "../settings-environment-filter";

/**
 * The settings project scope filter, as an `AppBar` menu. Settings always cover every connected
 * environment, so there is no environment or machine to pick here.
 */
export function useSettingsEnvironmentMenu(): AppBarMenu {
  const gt = useGT();
  const { selectableProjectGroups, selectedProjectKey, selectProject } =
    useSettingsEnvironmentFilter();
  return {
    title: gt`Filter settings projects`,
    icon:
      selectedProjectKey === null
        ? "line.3.horizontal.decrease"
        : "line.3.horizontal.decrease.circle.fill",
    items: [
      {
        id: "projects",
        title:
          selectableProjectGroups.find((group) => group.key === selectedProjectKey)?.label ??
          (selectedProjectKey === null ? gt`All projects` : gt`Unavailable project`),
        items: [
          {
            id: "project:all",
            title: gt`All projects`,
            selected: selectedProjectKey === null,
            onPress: () => selectProject(null),
          },
          ...selectableProjectGroups.map((group) => ({
            id: `project:${group.key}`,
            title: group.archived ? gt`${{ project: group.label }} · Archived` : group.label,
            selected: group.key === selectedProjectKey,
            onPress: () => selectProject(group.key),
          })),
        ],
      },
    ],
  };
}
