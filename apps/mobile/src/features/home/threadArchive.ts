import {
  threadRuntimeCanArchive,
  type ThreadRuntimeSummary,
} from "@t9.io/client-runtime/state/models";

export function threadCanArchive(runtime: ThreadRuntimeSummary | null | undefined): boolean {
  return threadRuntimeCanArchive(runtime);
}
