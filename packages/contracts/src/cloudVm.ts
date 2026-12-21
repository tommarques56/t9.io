import * as Schema from "effect/Schema";

import { IsoDateTime, ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const CloudVmState = Schema.Literals([
  "starting",
  "running",
  "syncing",
  "stopping",
  "stopped",
  "blocked",
  "failed",
]);
export type CloudVmState = typeof CloudVmState.Type;

export const CloudVmSession = Schema.Struct({
  sessionId: TrimmedNonEmptyString,
  projectId: Schema.NullOr(ProjectId),
  repository: TrimmedNonEmptyString,
  branch: TrimmedNonEmptyString,
  state: CloudVmState,
  runtime: Schema.Literal("firecracker"),
  guiUrl: Schema.NullOr(TrimmedNonEmptyString),
  environmentUrl: Schema.NullOr(TrimmedNonEmptyString),
  expiresAt: IsoDateTime,
  dirty: Schema.Boolean,
  ahead: Schema.Int,
  behind: Schema.Int,
  lastError: Schema.NullOr(TrimmedNonEmptyString),
});
export type CloudVmSession = typeof CloudVmSession.Type;

export const CloudVmStartInput = Schema.Struct({
  repository: TrimmedNonEmptyString,
  branch: Schema.optional(TrimmedNonEmptyString),
  title: Schema.optional(TrimmedNonEmptyString),
});
export type CloudVmStartInput = typeof CloudVmStartInput.Type;

export const CloudVmSessionInput = Schema.Struct({
  sessionId: TrimmedNonEmptyString,
});
export type CloudVmSessionInput = typeof CloudVmSessionInput.Type;

export const CloudVmListResult = Schema.Struct({
  sessions: Schema.Array(CloudVmSession),
});
export type CloudVmListResult = typeof CloudVmListResult.Type;

export class CloudVmError extends Schema.TaggedError<CloudVmError>()("CloudVmError", {
  failure: Schema.Literals([
    "account_required",
    "quota_exceeded",
    "github_required",
    "kvm_unavailable",
    "firecracker_unavailable",
    "start_failed",
    "sync_failed",
    "not_found",
  ]),
  message: TrimmedNonEmptyString,
  cause: Schema.optional(Schema.Defect()),
}) {}
