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
  for (const entry of local) {
    const existing = byId.get(entry.environmentId);
    byId.set(entry.environmentId, {
      environmentId: entry.environmentId,
      label: entry.label ?? existing?.label ?? null,
      endpoint: preferPublishedEndpoint(entry.endpoint, existing?.endpoint),
    });
  }
  return [...byId.values()];
}

/** Account machines this device has not added to its connection catalog yet. */
export function missingAccountEnvironments(
  linked: ReadonlyArray<LinkedEnvironmentRecord>,
  registeredIds: Iterable<string>,
): ReadonlyArray<LinkedEnvironmentRecord> {
  const registered = registeredIds instanceof Set ? registeredIds : new Set(registeredIds);
  return linked.filter(
    (entry) => entry.environmentId.length > 0 && !registered.has(entry.environmentId),
  );
}

const ENDPOINT_REACHABILITY_RANK: Record<string, number> = {
  public: 0,
  "private-network": 1,
  lan: 2,
  loopback: 3,
};

function endpointHostname(endpoint: string | null | undefined): string | null {
  if (endpoint === null || endpoint === undefined || endpoint.length === 0) return null;
  try {
    return new URL(endpoint).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return null;
  }
}

export function isLoopbackEndpoint(endpoint: string | null | undefined): boolean {
  const hostname = endpointHostname(endpoint);
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

/**
 * Keep a URL another device can open. A local loopback address must not replace one.
 */
export function preferPublishedEndpoint(
  local: string | null | undefined,
  remote: string | null | undefined,
): string | null {
  const localEndpoint = local ?? null;
  const remoteEndpoint = remote ?? null;
  if (
    isLoopbackEndpoint(localEndpoint) &&
    remoteEndpoint !== null &&
    !isLoopbackEndpoint(remoteEndpoint)
  ) {
    return remoteEndpoint;
  }
  return localEndpoint ?? remoteEndpoint;
}

/** URLs to probe when publishing, phone-reachable ones before this machine's loopback. */
export function publishEndpointCandidates(
  endpoints: ReadonlyArray<{
    readonly httpBaseUrl: string;
    readonly reachability: string;
    readonly status: string;
  }>,
  fallbacks: ReadonlyArray<string | null | undefined>,
): string[] {
  const preferred = preferredPublishedEndpoint(endpoints, null);
  const ranked = endpoints
    .filter((entry) => entry.status !== "unavailable" && entry.httpBaseUrl.trim().length > 0)
    .slice()
    .sort(
      (left, right) =>
        (ENDPOINT_REACHABILITY_RANK[left.reachability] ?? 9) -
        (ENDPOINT_REACHABILITY_RANK[right.reachability] ?? 9),
    )
    .map((entry) => entry.httpBaseUrl);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const candidate of [preferred, ...ranked, ...fallbacks]) {
    if (candidate === null || candidate === undefined || candidate.length === 0) continue;
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    ordered.push(candidate);
  }
  return ordered;
}

/** Prefer a phone-reachable URL, then fall back to the local server URL. */
export function preferredPublishedEndpoint(
  endpoints: ReadonlyArray<{
    readonly httpBaseUrl: string;
    readonly reachability: string;
    readonly status: string;
  }>,
  fallback: string | null,
): string | null {
  const available = endpoints
    .filter((entry) => entry.status !== "unavailable" && entry.httpBaseUrl.trim().length > 0)
    .slice()
    .sort(
      (left, right) =>
        (ENDPOINT_REACHABILITY_RANK[left.reachability] ?? 9) -
        (ENDPOINT_REACHABILITY_RANK[right.reachability] ?? 9),
    );
  return available[0]?.httpBaseUrl ?? fallback;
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
export function mergeAccountSnapshot(
  local: AccountSnapshot,
  remote: AccountSnapshot,
): AccountSnapshot {
  return {
    settings: mergeAccountRecords(local.settings, remote.settings),
    preferences: mergeAccountRecords(local.preferences, remote.preferences),
    linkedEnvironments: mergeLinkedEnvironments(
      local.linkedEnvironments,
      remote.linkedEnvironments,
    ),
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
