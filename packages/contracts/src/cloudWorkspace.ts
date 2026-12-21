import * as Schema from "effect/Schema";

import { NonBlankString, ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { FilesystemBrowseEntry } from "./filesystem.ts";
import { ProjectCreateNewResult, ProjectStorage } from "./project.ts";

export const CloudWorkspaceDescribeResult = Schema.Struct({
  root: TrimmedNonEmptyString,
  accountId: TrimmedNonEmptyString,
});
export type CloudWorkspaceDescribeResult = typeof CloudWorkspaceDescribeResult.Type;

export const CloudWorkspaceListResult = Schema.Struct({
  root: TrimmedNonEmptyString,
  entries: Schema.Array(FilesystemBrowseEntry),
});
export type CloudWorkspaceListResult = typeof CloudWorkspaceListResult.Type;

export const CloudWorkspaceBrowseInput = Schema.Struct({
  partialPath: Schema.optional(NonBlankString),
});
export type CloudWorkspaceBrowseInput = typeof CloudWorkspaceBrowseInput.Type;

export const CloudWorkspaceBrowseResult = Schema.Struct({
  root: TrimmedNonEmptyString,
  parentPath: TrimmedNonEmptyString,
  entries: Schema.Array(FilesystemBrowseEntry),
});
export type CloudWorkspaceBrowseResult = typeof CloudWorkspaceBrowseResult.Type;

export const CloudWorkspaceCreateInput = Schema.Struct({
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
});
export type CloudWorkspaceCreateInput = typeof CloudWorkspaceCreateInput.Type;

export const CloudWorkspaceCreateResult = ProjectCreateNewResult;
export type CloudWorkspaceCreateResult = typeof CloudWorkspaceCreateResult.Type;

export const CloudWorkspaceImportFileInput = Schema.Struct({
  projectId: ProjectId,
  relativePath: Schema.NonEmptyString.check(Schema.isMaxLength(4096)),
  contents: Schema.String,
  encoding: Schema.optional(Schema.Literals(["utf8", "base64"])),
});
export type CloudWorkspaceImportFileInput = typeof CloudWorkspaceImportFileInput.Type;

export const CloudWorkspaceImportFileResult = Schema.Struct({
  relativePath: Schema.NonEmptyString,
});
export type CloudWorkspaceImportFileResult = typeof CloudWorkspaceImportFileResult.Type;

export const CloudWorkspaceOpenInput = Schema.Struct({
  workspaceRoot: TrimmedNonEmptyString,
  title: Schema.optional(TrimmedNonEmptyString),
});
export type CloudWorkspaceOpenInput = typeof CloudWorkspaceOpenInput.Type;

export class CloudWorkspaceError extends Schema.TaggedError<CloudWorkspaceError>()(
  "CloudWorkspaceError",
  {
    failure: Schema.Literals([
      "outside_root",
      "not_found",
      "not_directory",
      "create_failed",
      "import_failed",
      "not_cloud_project",
    ]),
    path: Schema.optional(TrimmedNonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

export const CloudWorkspaceStorage = ProjectStorage;
