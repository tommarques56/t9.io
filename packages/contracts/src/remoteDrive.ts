import * as Schema from "effect/Schema";

import { NonBlankString, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { FilesystemBrowseEntry } from "./filesystem.ts";
import { ProjectCreateNewResult } from "./project.ts";

export const RemoteDriveProvider = Schema.Literals(["google-drive", "icloud", "dropbox"]);
export type RemoteDriveProvider = typeof RemoteDriveProvider.Type;

export const RemoteDriveConnection = Schema.Struct({
  provider: RemoteDriveProvider,
  connected: Schema.Boolean,
  accountLabel: Schema.NullOr(TrimmedNonEmptyString),
});
export type RemoteDriveConnection = typeof RemoteDriveConnection.Type;

export const RemoteDriveListResult = Schema.Struct({
  connections: Schema.Array(RemoteDriveConnection),
});
export type RemoteDriveListResult = typeof RemoteDriveListResult.Type;

export const RemoteDriveConnectInput = Schema.Struct({
  provider: RemoteDriveProvider,
  accessToken: Schema.optional(TrimmedNonEmptyString),
  refreshToken: Schema.optional(TrimmedNonEmptyString),
  accountLabel: Schema.optional(TrimmedNonEmptyString),
});
export type RemoteDriveConnectInput = typeof RemoteDriveConnectInput.Type;

export const RemoteDriveBrowseInput = Schema.Struct({
  provider: RemoteDriveProvider,
  folderId: Schema.optional(NonBlankString),
});
export type RemoteDriveBrowseInput = typeof RemoteDriveBrowseInput.Type;

export const RemoteDriveBrowseResult = Schema.Struct({
  provider: RemoteDriveProvider,
  folderId: TrimmedNonEmptyString,
  entries: Schema.Array(FilesystemBrowseEntry),
});
export type RemoteDriveBrowseResult = typeof RemoteDriveBrowseResult.Type;

export const RemoteDriveOpenInput = Schema.Struct({
  provider: RemoteDriveProvider,
  folderId: TrimmedNonEmptyString,
  title: Schema.optional(TrimmedNonEmptyString),
});
export type RemoteDriveOpenInput = typeof RemoteDriveOpenInput.Type;

export const RemoteDriveCreateFolderInput = Schema.Struct({
  provider: RemoteDriveProvider,
  name: TrimmedNonEmptyString,
  parentFolderId: Schema.optional(TrimmedNonEmptyString),
});
export type RemoteDriveCreateFolderInput = typeof RemoteDriveCreateFolderInput.Type;

export const RemoteDriveCreateFolderResult = Schema.Struct({
  provider: RemoteDriveProvider,
  folderId: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
});
export type RemoteDriveCreateFolderResult = typeof RemoteDriveCreateFolderResult.Type;

export const RemoteDriveOpenResult = ProjectCreateNewResult;
export type RemoteDriveOpenResult = typeof RemoteDriveOpenResult.Type;

export class RemoteDriveError extends Schema.TaggedError<RemoteDriveError>()("RemoteDriveError", {
  failure: Schema.Literals([
    "not_connected",
    "not_found",
    "sync_failed",
    "account_required",
    "quota_exceeded",
  ]),
  provider: Schema.optional(RemoteDriveProvider),
  message: TrimmedNonEmptyString,
  cause: Schema.optional(Schema.Defect()),
}) {}
