import {
  completeModelChat,
  listLocalModels,
  type ChatTurn,
  type ListedModel,
  type LocalApiKind,
  type ModelConnectionKind,
} from "./localModelApis.ts";
import {
  insertSyncMessage,
  pullSyncMessages,
  pullSyncThreads,
  upsertSyncThread,
  type LiveSyncConfig,
  type LiveSyncSession,
  type SyncThread,
} from "./supabaseLiveSync.ts";

export type AccountModelConnection = {
  readonly connectionId: string;
  readonly kind: ModelConnectionKind;
  readonly api: LocalApiKind;
  readonly label: string;
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly models: ReadonlyArray<ListedModel>;
  readonly selectedModelId: string | null;
  readonly updatedAt: string;
};

function restUrl(config: LiveSyncConfig, table: string, query: string): string {
  return `${config.url.replace(/\/$/, "")}/rest/v1/${table}?${query}`;
}

function authHeaders(config: LiveSyncConfig, session: LiveSyncSession, write = false) {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${session.accessToken}`,
    ...(write
      ? {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=representation",
        }
      : {}),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseModels(value: unknown): ReadonlyArray<ListedModel> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const record = asRecord(entry);
    const id = record === null ? null : asString(record.id);
    if (id === null) return [];
    return [
      { id, name: typeof record?.name === "string" && record.name.length > 0 ? record.name : id },
    ];
  });
}

export function parseAccountModelRow(value: unknown): AccountModelConnection | null {
  const record = asRecord(value);
  if (record === null) return null;
  const connectionId = asString(record.connection_id) ?? asString(record.connectionId);
  const api = asString(record.api) as LocalApiKind | null;
  const kind = asString(record.kind) as ModelConnectionKind | null;
  if (connectionId === null || api === null || kind === null) return null;
  return {
    connectionId,
    kind,
    api,
    label: typeof record.label === "string" && record.label.length > 0 ? record.label : api,
    baseUrl:
      typeof record.base_url === "string"
        ? record.base_url
        : typeof record.baseUrl === "string"
          ? record.baseUrl
          : "",
    apiKey:
      typeof record.api_key === "string"
        ? record.api_key
        : typeof record.apiKey === "string"
          ? record.apiKey
          : "",
    models: parseModels(record.models),
    selectedModelId: asString(record.selected_model_id) ?? asString(record.selectedModelId),
    updatedAt:
      typeof record.updated_at === "string"
        ? record.updated_at
        : typeof record.updatedAt === "string"
          ? record.updatedAt
          : "",
  };
}

export async function pullAccountModels(
  config: LiveSyncConfig,
  session: LiveSyncSession,
): Promise<ReadonlyArray<AccountModelConnection>> {
  const user = encodeURIComponent(session.userId);
  const response = await fetch(
    restUrl(
      config,
      "account_model_connections",
      `user_id=eq.${user}&select=connection_id,kind,api,label,base_url,api_key,models,selected_model_id,updated_at&order=updated_at.desc`,
    ),
    { headers: authHeaders(config, session) },
  );
  if (!response.ok) return [];
  const rows = (await response.json().catch(() => [])) as unknown[];
  return rows.flatMap((row) => {
    const parsed = parseAccountModelRow(row);
    return parsed === null ? [] : [parsed];
  });
}

export async function upsertAccountModel(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  connection: AccountModelConnection,
): Promise<AccountModelConnection | null> {
  const response = await fetch(
    restUrl(config, "account_model_connections", "on_conflict=user_id,connection_id"),
    {
      method: "POST",
      headers: authHeaders(config, session, true),
      body: JSON.stringify({
        user_id: session.userId,
        connection_id: connection.connectionId,
        kind: connection.kind,
        api: connection.api,
        label: connection.label,
        base_url: connection.baseUrl,
        api_key: connection.apiKey,
        models: connection.models,
        selected_model_id: connection.selectedModelId,
        updated_at: new Date().toISOString(),
      }),
    },
  );
  if (!response.ok) return null;
  const rows = (await response.json().catch(() => [])) as unknown[];
  return parseAccountModelRow(rows[0] ?? null);
}

export async function deleteAccountModel(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  connectionId: string,
): Promise<void> {
  await fetch(
    restUrl(
      config,
      "account_model_connections",
      `user_id=eq.${encodeURIComponent(session.userId)}&connection_id=eq.${encodeURIComponent(connectionId)}`,
    ),
    { method: "DELETE", headers: authHeaders(config, session) },
  );
}

export function mergeAccountModels(
  local: ReadonlyArray<AccountModelConnection>,
  remote: ReadonlyArray<AccountModelConnection>,
): ReadonlyArray<AccountModelConnection> {
  const byId = new Map<string, AccountModelConnection>();
  for (const entry of remote) byId.set(entry.connectionId, entry);
  for (const entry of local) {
    const existing = byId.get(entry.connectionId);
    if (existing === undefined || entry.updatedAt >= existing.updatedAt) {
      byId.set(entry.connectionId, entry);
    }
  }
  return [...byId.values()];
}

export async function refreshConnectionModels(
  connection: AccountModelConnection,
): Promise<AccountModelConnection> {
  const models = await listLocalModels({
    api: connection.api,
    baseUrl: connection.baseUrl,
    apiKey: connection.apiKey,
  });
  return {
    ...connection,
    models,
    selectedModelId: connection.selectedModelId ?? models[0]?.id ?? null,
    updatedAt: new Date().toISOString(),
  };
}

async function claimThread(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  thread: SyncThread,
): Promise<boolean> {
  const response = await fetch(
    restUrl(
      config,
      "sync_threads",
      `user_id=eq.${encodeURIComponent(session.userId)}&thread_id=eq.${encodeURIComponent(thread.threadId)}&status=neq.running`,
    ),
    {
      method: "PATCH",
      headers: {
        ...authHeaders(config, session, true),
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        status: "running",
        updated_at: new Date().toISOString(),
      }),
    },
  );
  if (!response.ok) return false;
  const rows = (await response.json().catch(() => [])) as unknown[];
  return rows.length > 0;
}

export async function fulfillPendingAccountTurns(input: {
  readonly config: LiveSyncConfig;
  readonly session: LiveSyncSession;
  readonly connections: ReadonlyArray<AccountModelConnection>;
  readonly canReachLocal: boolean;
}): Promise<void> {
  const threads = await pullSyncThreads(input.config, input.session);
  for (const thread of threads) {
    if (thread.status === "running") continue;
    const messages = await pullSyncMessages(input.config, input.session, thread.threadId);
    const last = messages.at(-1);
    if (last === undefined || last.role !== "user") continue;
    const connection =
      input.connections.find((entry) => entry.connectionId === thread.connectionId) ??
      input.connections.find((entry) => entry.selectedModelId !== null) ??
      input.connections[0];
    if (connection === undefined) continue;
    if (connection.kind === "local" && !input.canReachLocal) continue;
    const model = thread.modelId ?? connection.selectedModelId ?? connection.models[0]?.id;
    if (model === undefined || model === null) continue;
    const claimed = await claimThread(input.config, input.session, thread);
    if (!claimed) continue;
    try {
      const turns: ChatTurn[] = messages.map((message) => ({
        role: message.role,
        text: message.text,
      }));
      const text = await completeModelChat({
        api: connection.api,
        baseUrl: connection.baseUrl,
        apiKey: connection.apiKey,
        model,
        messages: turns,
      });
      if (text.trim().length > 0) {
        await insertSyncMessage(input.config, input.session, {
          threadId: thread.threadId,
          role: "assistant",
          text,
        });
      }
      await upsertSyncThread(input.config, input.session, {
        threadId: thread.threadId,
        projectId: thread.projectId,
        title: thread.title,
        status: "idle",
        preview: text.slice(0, 180) || thread.preview,
        connectionId: connection.connectionId,
        modelId: model,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Model request failed";
      await insertSyncMessage(input.config, input.session, {
        threadId: thread.threadId,
        role: "assistant",
        text: detail,
      });
      await upsertSyncThread(input.config, input.session, {
        threadId: thread.threadId,
        projectId: thread.projectId,
        title: thread.title,
        status: "idle",
        preview: detail.slice(0, 180),
        connectionId: connection.connectionId,
        modelId: model,
      });
    }
  }
}
