import type { StaticScreenProps } from "@react-navigation/native";
import {
  AddProjectLocalFolderScreen,
  AddProjectSourceScreen,
  type WorkspaceFolderTarget,
} from "./AddProjectScreen";

type AddProjectLocalRouteParams = {
  readonly environmentId?: string | string[];
};

export function AddProjectLocalRoute({
  route,
}: StaticScreenProps<AddProjectLocalRouteParams | undefined>) {
  // Mobile adds projects from GitHub only; keep the route so old links land on that chooser.
  return <AddProjectSourceScreen {...(route.params ?? {})} />;
}

export function ThreadWorkspaceFolderRoute({ route }: StaticScreenProps<WorkspaceFolderTarget>) {
  return <AddProjectLocalFolderScreen workspace={route.params} />;
}
