import type { PullRequestChangeBreakdown } from "@t9.io/contracts";
import { summarizeChangedFiles } from "@t9.io/shared/changedFileKind";
import type { ProviderFileStats } from "@t9.io/source-control-core/server/PullRequestProvider";

export function toChangeBreakdown(stats: ProviderFileStats): PullRequestChangeBreakdown {
  if (stats.truncated) return null;
  return summarizeChangedFiles(stats.files);
}
