import type { EnvironmentId } from "@t9.io/contracts";
import { useServerConfigEnvironmentIds } from "~/state/entities";

export function useSupportsMultiplePullRequests(environmentId: EnvironmentId | null): boolean {
  const configuredEnvironmentIds = useServerConfigEnvironmentIds();
  return environmentId !== null && configuredEnvironmentIds.has(environmentId);
}
