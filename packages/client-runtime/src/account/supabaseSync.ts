// oxlint-disable effecttsgo/global-fetch -- Account REST calls run from plain-promise clients without an Effect runtime.
import {
  EMPTY_ACCOUNT_SNAPSHOT,
  mergeAccountSnapshot,
  sanitizeAccountSnapshot,
  type AccountSnapshot,
  type CloudProjectRecord,
  type LinkedEnvironmentRecord,
} from "./sync.ts";

export type AccountSyncSession = {
  readonly access_token: string;
  readonly user: { readonly id: string };
};

export type AccountSyncConfig = {
  readonly url: string;
  readonly anonKey: string;
};

function restUrl(config: AccountSyncConfig, table: string, query: string): string {
  return `${config.url.replace(/\/$/, "")}/rest/v1/${table}?${query}`;
}

function authHeaders(config: AccountSyncConfig, session: AccountSyncSession, write = false) {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${session.access_token}`,
    ...(write ? { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" } : {}),
  };
}

async function readJson<T>(response: Response, fallback: T): Promise<T> {
  return (await response.json().catch(() => fallback)) as T;
}

export async function listLinkedEnvironments(
  config: AccountSyncConfig,
  session: AccountSyncSession,
): Promise<ReadonlyArray<LinkedEnvironmentRecord>> {
  const headers = authHeaders(config, session);
  const user = encodeURIComponent(session.user.id);
  const response = await fetch(
    restUrl(
      config,
      "linked_environments",
      `user_id=eq.${user}&select=environment_id,label,endpoint`,
    ),
    { headers },
  );
  if (!response.ok) {
    throw new Error(`Could not load account environments (${response.status}).`);
  }
  const rows = await readJson<
    Array<{ environment_id?: string; label?: string | null; endpoint?: string | null }>
  >(response, []);
  return rows
    .filter((row) => typeof row.environment_id === "string")
    .map((row) => ({
      environmentId: row.environment_id!,
      label: row.label ?? null,
      endpoint: row.endpoint ?? null,
    }));
}

export async function publishLinkedEnvironment(
  config: AccountSyncConfig,
  session: AccountSyncSession,
  environment: LinkedEnvironmentRecord,
): Promise<void> {
  const response = await fetch(
    `${config.url.replace(/\/$/, "")}/rest/v1/linked_environments?on_conflict=user_id,environment_id`,
    {
      method: "POST",
      headers: authHeaders(config, session, true),
      body: JSON.stringify({
        user_id: session.user.id,
        environment_id: environment.environmentId,
        label: environment.label,
        endpoint: environment.endpoint,
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`Could not publish account environment (${response.status}).`);
  }
}

export async function pullAccountSnapshotFromSupabase(
  config: AccountSyncConfig,
  session: AccountSyncSession,
): Promise<AccountSnapshot> {
  const headers = authHeaders(config, session);
  const user = encodeURIComponent(session.user.id);
  const [settings, preferences, linked, projects] = await Promise.all([
    fetch(restUrl(config, "client_settings", `user_id=eq.${user}&select=payload`), { headers }),
    fetch(restUrl(config, "client_preferences", `user_id=eq.${user}&select=payload`), { headers }),
    fetch(
      restUrl(
        config,
        "linked_environments",
        `user_id=eq.${user}&select=environment_id,label,endpoint`,
      ),
      { headers },
    ),
    fetch(
      restUrl(
        config,
        "cloud_projects",
        `user_id=eq.${user}&select=project_id,title,storage,workspace_root`,
      ),
      { headers },
    ),
  ]);
  const settingsRows = await readJson<Array<{ payload?: unknown }>>(settings, []);
  const preferenceRows = await readJson<Array<{ payload?: unknown }>>(preferences, []);
  const linkedRows = await readJson<
    Array<{ environment_id?: string; label?: string | null; endpoint?: string | null }>
  >(linked, []);
  const projectRows = await readJson<
    Array<{
      project_id?: string;
      title?: string;
      storage?: string;
      workspace_root?: string;
    }>
  >(projects, []);
  return sanitizeAccountSnapshot({
    settings:
      settingsRows[0]?.payload && typeof settingsRows[0].payload === "object"
        ? (settingsRows[0].payload as Record<string, unknown>)
        : {},
    preferences:
      preferenceRows[0]?.payload && typeof preferenceRows[0].payload === "object"
        ? (preferenceRows[0].payload as Record<string, unknown>)
        : {},
    linkedEnvironments: linkedRows
      .filter((row) => typeof row.environment_id === "string")
      .map((row): LinkedEnvironmentRecord => ({
        environmentId: row.environment_id!,
        label: row.label ?? null,
        endpoint: row.endpoint ?? null,
      })),
    cloudProjects: projectRows
      .filter((row) => typeof row.project_id === "string")
      .map((row): CloudProjectRecord => ({
        projectId: row.project_id!,
        title: row.title ?? row.project_id!,
        storage: row.storage ?? "cloud",
        workspaceRoot: row.workspace_root ?? "",
      })),
  });
}

export async function pushAccountSnapshotToSupabase(
  config: AccountSyncConfig,
  session: AccountSyncSession,
  snapshot: AccountSnapshot,
): Promise<void> {
  const clean = sanitizeAccountSnapshot(snapshot);
  const headers = authHeaders(config, session, true);
  const userId = session.user.id;
  await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/client_settings`, {
    method: "POST",
    headers,
    body: JSON.stringify({ user_id: userId, payload: clean.settings }),
  });
  await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/client_preferences`, {
    method: "POST",
    headers,
    body: JSON.stringify({ user_id: userId, payload: clean.preferences }),
  });
  if (clean.linkedEnvironments.length > 0) {
    await fetch(
      `${config.url.replace(/\/$/, "")}/rest/v1/linked_environments?on_conflict=user_id,environment_id`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(
          clean.linkedEnvironments.map((entry) => ({
            user_id: userId,
            environment_id: entry.environmentId,
            label: entry.label,
            endpoint: entry.endpoint,
          })),
        ),
      },
    );
  }
  if (clean.cloudProjects.length > 0) {
    await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/cloud_projects`, {
      method: "POST",
      headers,
      body: JSON.stringify(
        clean.cloudProjects.map((entry) => ({
          user_id: userId,
          project_id: entry.projectId,
          title: entry.title,
          storage: entry.storage,
          workspace_root: entry.workspaceRoot,
        })),
      ),
    });
  }
}

export async function syncAccountSnapshotWithSupabase(input: {
  readonly config: AccountSyncConfig;
  readonly session: AccountSyncSession;
  readonly local: AccountSnapshot;
}): Promise<AccountSnapshot> {
  const remote = await pullAccountSnapshotFromSupabase(input.config, input.session).catch(
    () => EMPTY_ACCOUNT_SNAPSHOT,
  );
  const merged = mergeAccountSnapshot(input.local, remote);
  await pushAccountSnapshotToSupabase(input.config, input.session, merged);
  return merged;
}
