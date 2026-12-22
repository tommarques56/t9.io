export type OfflineFileRecord = {
  readonly relativePath: string;
  readonly contents: string;
  readonly updatedAt: string;
  readonly dirty: boolean;
};

export type OfflineQueuedMessage = {
  readonly threadId: string;
  readonly text: string;
  readonly queuedAt: string;
};

export type OfflineThreadRecord = {
  readonly threadId: string;
  readonly title: string;
  readonly messages: ReadonlyArray<{ readonly id: string; readonly text: string }>;
};

export type OfflineProjectCache = {
  readonly projectId: string;
  readonly files: ReadonlyArray<OfflineFileRecord>;
  readonly chatDrafts: Readonly<Record<string, string>>;
  readonly threads: ReadonlyArray<OfflineThreadRecord>;
  readonly queuedMessages: ReadonlyArray<OfflineQueuedMessage>;
};

export type OfflineConflictChoice = "local" | "server" | "merge";

export function emptyOfflineProjectCache(projectId: string): OfflineProjectCache {
  return { projectId, files: [], chatDrafts: {}, threads: [], queuedMessages: [] };
}

export function mergeOfflineFile(
  local: OfflineFileRecord,
  remote: OfflineFileRecord | null,
): { readonly status: "clean" | "local" | "conflict"; readonly file: OfflineFileRecord } {
  if (remote === null) return { status: "local", file: local };
  if (!local.dirty) return { status: "clean", file: remote };
  if (local.contents === remote.contents)
    return { status: "clean", file: { ...local, dirty: false } };
  if (local.updatedAt >= remote.updatedAt) return { status: "local", file: local };
  return { status: "conflict", file: local };
}

export function resolveOfflineConflict(
  local: OfflineFileRecord,
  remote: OfflineFileRecord,
  choice: OfflineConflictChoice,
): OfflineFileRecord {
  if (choice === "server") return { ...remote, dirty: false };
  if (choice === "local") return { ...local, dirty: true };
  return {
    relativePath: local.relativePath,
    contents: `${local.contents.replace(/\n$/u, "")}\n${remote.contents}`,
    updatedAt: local.updatedAt >= remote.updatedAt ? local.updatedAt : remote.updatedAt,
    dirty: true,
  };
}

export function upsertOfflineFile(
  cache: OfflineProjectCache,
  file: OfflineFileRecord,
): OfflineProjectCache {
  const files = cache.files.filter((entry) => entry.relativePath !== file.relativePath);
  return { ...cache, files: [...files, file] };
}

export function removeOfflineFile(
  cache: OfflineProjectCache,
  relativePath: string,
): OfflineProjectCache {
  return { ...cache, files: cache.files.filter((entry) => entry.relativePath !== relativePath) };
}

export function renameOfflineFile(
  cache: OfflineProjectCache,
  from: string,
  to: string,
): OfflineProjectCache {
  return {
    ...cache,
    files: cache.files.map((entry) =>
      entry.relativePath === from ? { ...entry, relativePath: to, dirty: true } : entry,
    ),
  };
}

export function queueOfflineMessage(
  cache: OfflineProjectCache,
  message: OfflineQueuedMessage,
): OfflineProjectCache {
  return { ...cache, queuedMessages: [...cache.queuedMessages, message] };
}
