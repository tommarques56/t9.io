import {
  T9_PROJECT_FILE_NAME,
  type EnvironmentId,
  type T9ProjectFile,
  type T9ProjectFileScript,
} from "@t9.io/contracts";
import { parseT9ProjectFile } from "@t9.io/shared/t9ProjectFile";

import { useProjectFileQuery } from "~/components/files/projectFilesQueryState";

const NO_SCRIPTS: ReadonlyArray<T9ProjectFileScript> = [];

export interface T9ProjectFileState {
  status: "loading" | "missing" | "invalid" | "valid";
  file: T9ProjectFile | null;
  scripts: ReadonlyArray<T9ProjectFileScript>;
  refresh: () => void;
}

export function useT9ProjectFileState(
  environmentId: EnvironmentId,
  cwd: string | null,
): T9ProjectFileState {
  const query = useProjectFileQuery(environmentId, cwd ?? "", T9_PROJECT_FILE_NAME, cwd !== null);
  const contents = query.data && !query.data.truncated ? query.data.contents : null;
  const isPending = query.isPending;
  const refresh = query.refresh;
  if (contents === null) {
    return {
      status: isPending ? "loading" : "missing",
      file: null,
      scripts: NO_SCRIPTS,
      refresh,
    } as const;
  }
  const file = parseT9ProjectFile(contents);
  if (file === null) {
    return { status: "invalid", file: null, scripts: NO_SCRIPTS, refresh } as const;
  }
  return { status: "valid", file, scripts: file.scripts ?? NO_SCRIPTS, refresh } as const;
}
