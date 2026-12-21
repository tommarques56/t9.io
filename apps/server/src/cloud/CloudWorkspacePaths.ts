import * as Path from "effect/Path";

import { isWithinRoot } from "../workspace/KnownWorkspaces.ts";

export const cloudAccountId = (accountId?: string) =>
  accountId?.trim() || process.env.T9_CLOUD_ACCOUNT_ID?.trim() || "local";

export const cloudWorkspacesBase = (path: Path.Path, baseDir: string) =>
  path.resolve(
    process.env.T9_CLOUD_WORKSPACES_DIR?.trim() || path.join(baseDir, "cloud-workspaces"),
  );

export const cloudWorkspacesRoot = (path: Path.Path, baseDir: string, accountId?: string) =>
  path.join(cloudWorkspacesBase(path, baseDir), cloudAccountId(accountId));

export const isCloudWorkspacePath = (path: Path.Path, candidate: string, root: string) =>
  isWithinRoot(path, candidate, root);
