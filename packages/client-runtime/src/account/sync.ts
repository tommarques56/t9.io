const FORBIDDEN_KEY =
  /(api[-_]?key|access[-_]?token|refresh[-_]?token|oauth|secret|password|credential|authorization)/iu;

export type AccountSyncSettings = Record<string, unknown>;

export type LinkedEnvironmentRecord = {
  readonly environmentId: string;
  readonly label: string | null;
  readonly endpoint: string | null;
};

export type CloudProjectRecord = {
  readonly projectId: string;
  readonly title: string;
  readonly storage: string;
  readonly workspaceRoot: string;
};

export type AccountSnapshot = {
  readonly settings: AccountSyncSettings;
  readonly preferences: AccountSyncSettings;
  readonly linkedEnvironments: ReadonlyArray<LinkedEnvironmentRecord>;
  readonly cloudProjects: ReadonlyArray<CloudProjectRecord>;
};

export const EMPTY_ACCOUNT_SNAPSHOT: AccountSnapshot = {
  settings: {},
  preferences: {},
  linkedEnvironments: [],
  cloudProjects: [],
};

export function isForbiddenSyncKey(key: string): boolean {
  return FORBIDDEN_KEY.test(key);
}

export function stripForbiddenSyncFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripForbiddenSyncFields);
  if (value === null || typeof value !== "object") return value;
  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (isForbiddenSyncKey(key)) continue;
    next[key] = stripForbiddenSyncFields(entry);
  }
  return next;
}

function asRecord(value: unknown): AccountSyncSettings {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  return stripForbiddenSyncFields(value) as AccountSyncSettings;
}

export function mergeAccountRecords(
  local: AccountSyncSettings,
  remote: AccountSyncSettings,
): AccountSyncSettings {
  return { ...asRecord(remote), ...asRecord(local) };
}

export function mergeLinkedEnvironments(
  local: ReadonlyArray<LinkedEnvironmentRecord>,
  remote: ReadonlyArray<LinkedEnvironmentRecord>,
): ReadonlyArray<LinkedEnvironmentRecord> {
  const byId = new Map<string, LinkedEnvironmentRecord>();
  for (const entry of remote) byId.set(entry.environmentId, entry);
  for (const entry of local) byId.set(entry.environmentId, entry);
  return [...byId.values()];
}

export function mergeCloudProjects(
  local: ReadonlyArray<CloudProjectRecord>,
  remote: ReadonlyArray<CloudProjectRecord>,
): ReadonlyArray<CloudProjectRecord> {
  const byId = new Map<string, CloudProjectRecord>();
  for (const entry of remote) byId.set(entry.projectId, entry);
  for (const entry of local) byId.set(entry.projectId, entry);
  return [...byId.values()];
}

/** Pull remote first, then overlay local so a signed-in device keeps unsynced edits. */
export function mergeAccountSnapshot(local: AccountSnapshot, remote: AccountSnapshot): AccountSnapshot {
  return {
    settings: mergeAccountRecords(local.settings, remote.settings),
    preferences: mergeAccountRecords(local.preferences, remote.preferences),
    linkedEnvironments: mergeLinkedEnvironments(local.linkedEnvironments, remote.linkedEnvironments),
    cloudProjects: mergeCloudProjects(local.cloudProjects, remote.cloudProjects),
  };
}

export function sanitizeAccountSnapshot(snapshot: AccountSnapshot): AccountSnapshot {
  return {
    settings: asRecord(snapshot.settings),
    preferences: asRecord(snapshot.preferences),
    linkedEnvironments: snapshot.linkedEnvironments.map((entry) => ({
      environmentId: entry.environmentId,
      label: entry.label,
      endpoint: entry.endpoint,
    })),
    cloudProjects: snapshot.cloudProjects.map((entry) => ({
      projectId: entry.projectId,
      title: entry.title,
      storage: entry.storage,
      workspaceRoot: entry.workspaceRoot,
    })),
  };
}
