const FORBIDDEN_KEY =
  /(api[-_]?key|access[-_]?token|refresh[-_]?token|oauth|secret|password|credential|authorization)/iu;

export const LIVE_SYNC_POLL_MS = 1_000;
export const LIVE_SYNC_THREAD_LIMIT = 16;
export const LIVE_SYNC_MESSAGE_LIMIT = 80;

export type LiveSyncConfig = {
  readonly url: string;
  readonly anonKey: string;
};

export type LiveSyncSession = {
  readonly accessToken: string;
  readonly userId: string;
};

export type LiveShellThread = {
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
  readonly status: string;
  readonly updatedAt: string;
  readonly preview: string | null;
};

export type LiveShellSnapshot = {
  readonly environmentId: string;
  readonly label: string | null;
  readonly threads: ReadonlyArray<LiveShellThread>;
};

export type LiveThreadMessage = {
  readonly id: string;
  readonly role: "user" | "assistant" | "system";
  readonly text: string;
};

export type LiveThreadSnapshot = {
  readonly environmentId: string;
  readonly threadId: string;
  readonly projectId: string;
  readonly title: string;
  readonly status: string;
  readonly messages: ReadonlyArray<LiveThreadMessage>;
};

export type LiveCommandKind = "send_message";

export type LiveCommandPayload = {
  readonly threadId: string;
  readonly projectId: string;
  readonly text: string;
};

export type LiveCommandRecord = {
  readonly id: string;
  readonly environmentId: string;
  readonly kind: LiveCommandKind;
  readonly payload: LiveCommandPayload;
  readonly status: "pending" | "running" | "done" | "error";
  readonly result: unknown;
};

export type LiveBroadcastEvent = {
  readonly kind: "shell" | "thread" | "command";
  readonly environmentId: string;
  readonly threadId?: string;
};

export function liveSyncChannelName(userId: string): string {
  return `t9-live:${userId}`;
}

export function stripLiveSyncSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripLiveSyncSecrets);
  if (value === null || typeof value !== "object") return value;
  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEY.test(key)) continue;
    next[key] = stripLiveSyncSecrets(entry);
  }
  return next;
}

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

async function readJson<T>(response: Response, fallback: T): Promise<T> {
  return (await response.json().catch(() => fallback)) as T;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function parseLiveShellSnapshot(value: unknown): LiveShellSnapshot | null {
  const record = asRecord(stripLiveSyncSecrets(value));
  if (record === null) return null;
  const environmentId = asString(record.environmentId);
  if (environmentId === null) return null;
  const threads = Array.isArray(record.threads)
    ? record.threads.flatMap((entry) => {
        const thread = asRecord(entry);
        const id = thread === null ? null : asString(thread.id);
        const projectId = thread === null ? null : asString(thread.projectId);
        if (thread === null || id === null || projectId === null) return [];
        return [
          {
            id,
            projectId,
            title: typeof thread.title === "string" ? thread.title : id,
            status: typeof thread.status === "string" ? thread.status : "idle",
            updatedAt: typeof thread.updatedAt === "string" ? thread.updatedAt : "",
            preview: typeof thread.preview === "string" ? thread.preview : null,
          } satisfies LiveShellThread,
        ];
      })
    : [];
  return {
    environmentId,
    label: typeof record.label === "string" ? record.label : null,
    threads,
  };
}

export function parseLiveThreadSnapshot(value: unknown): LiveThreadSnapshot | null {
  const record = asRecord(stripLiveSyncSecrets(value));
  if (record === null) return null;
  const environmentId = asString(record.environmentId);
  const threadId = asString(record.threadId);
  const projectId = asString(record.projectId);
  if (environmentId === null || threadId === null || projectId === null) return null;
  const messages = Array.isArray(record.messages)
    ? record.messages.flatMap((entry) => {
        const message = asRecord(entry);
        const id = message === null ? null : asString(message.id);
        const role = message?.role;
        if (
          message === null ||
          id === null ||
          (role !== "user" && role !== "assistant" && role !== "system")
        ) {
          return [];
        }
        return [
          {
            id,
            role,
            text: typeof message.text === "string" ? message.text : "",
          } satisfies LiveThreadMessage,
        ];
      })
    : [];
  return {
    environmentId,
    threadId,
    projectId,
    title: typeof record.title === "string" ? record.title : threadId,
    status: typeof record.status === "string" ? record.status : "idle",
    messages,
  };
}

export function parseLiveCommandPayload(value: unknown): LiveCommandPayload | null {
  const record = asRecord(stripLiveSyncSecrets(value));
  if (record === null) return null;
  const threadId = asString(record.threadId);
  const projectId = asString(record.projectId);
  const text = typeof record.text === "string" ? record.text.trim() : "";
  if (threadId === null || projectId === null || text.length === 0) return null;
  return { threadId, projectId, text };
}

export async function pullLiveShells(
  config: LiveSyncConfig,
  session: LiveSyncSession,
): Promise<ReadonlyArray<LiveShellSnapshot>> {
  const user = encodeURIComponent(session.userId);
  const response = await fetch(
    restUrl(config, "live_shells", `user_id=eq.${user}&select=environment_id,payload`),
    { headers: authHeaders(config, session) },
  );
  if (!response.ok) return [];
  const rows = await readJson<Array<{ environment_id?: string; payload?: unknown }>>(response, []);
  return rows.flatMap((row) => {
    const parsed = parseLiveShellSnapshot(row.payload);
    if (parsed !== null) return [parsed];
    if (typeof row.environment_id !== "string") return [];
    return [{ environmentId: row.environment_id, label: null, threads: [] }];
  });
}

export async function pullLiveThread(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  environmentId: string,
  threadId: string,
): Promise<LiveThreadSnapshot | null> {
  const user = encodeURIComponent(session.userId);
  const response = await fetch(
    restUrl(
      config,
      "live_threads",
      `user_id=eq.${user}&environment_id=eq.${encodeURIComponent(environmentId)}&thread_id=eq.${encodeURIComponent(threadId)}&select=payload`,
    ),
    { headers: authHeaders(config, session) },
  );
  if (!response.ok) return null;
  const rows = await readJson<Array<{ payload?: unknown }>>(response, []);
  return parseLiveThreadSnapshot(rows[0]?.payload);
}

export async function publishLiveShell(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  snapshot: LiveShellSnapshot,
): Promise<void> {
  await fetch(
    `${config.url.replace(/\/$/, "")}/rest/v1/live_shells?on_conflict=user_id,environment_id`,
    {
      method: "POST",
      headers: authHeaders(config, session, true),
      body: JSON.stringify({
        user_id: session.userId,
        environment_id: snapshot.environmentId,
        payload: stripLiveSyncSecrets(snapshot),
        updated_at: new Date().toISOString(),
      }),
    },
  );
  await fetch(
    `${config.url.replace(/\/$/, "")}/rest/v1/live_environments?on_conflict=user_id,environment_id`,
    {
      method: "POST",
      headers: authHeaders(config, session, true),
      body: JSON.stringify({
        user_id: session.userId,
        environment_id: snapshot.environmentId,
        label: snapshot.label,
        last_seen_at: new Date().toISOString(),
      }),
    },
  );
}

export async function publishLiveThread(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  snapshot: LiveThreadSnapshot,
): Promise<void> {
  await fetch(
    `${config.url.replace(/\/$/, "")}/rest/v1/live_threads?on_conflict=user_id,environment_id,thread_id`,
    {
      method: "POST",
      headers: authHeaders(config, session, true),
      body: JSON.stringify({
        user_id: session.userId,
        environment_id: snapshot.environmentId,
        thread_id: snapshot.threadId,
        payload: stripLiveSyncSecrets(snapshot),
        updated_at: new Date().toISOString(),
      }),
    },
  );
}

export async function enqueueLiveCommand(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  input: {
    readonly environmentId: string;
    readonly kind: LiveCommandKind;
    readonly payload: LiveCommandPayload;
  },
): Promise<string | null> {
  const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/live_commands`, {
    method: "POST",
    headers: {
      ...authHeaders(config, session, true),
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      user_id: session.userId,
      environment_id: input.environmentId,
      kind: input.kind,
      payload: stripLiveSyncSecrets(input.payload),
      status: "pending",
    }),
  });
  if (!response.ok) return null;
  const rows = await readJson<Array<{ id?: string }>>(response, []);
  return typeof rows[0]?.id === "string" ? rows[0].id : null;
}

export async function pullPendingLiveCommands(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  environmentId: string,
): Promise<ReadonlyArray<LiveCommandRecord>> {
  const user = encodeURIComponent(session.userId);
  const response = await fetch(
    restUrl(
      config,
      "live_commands",
      `user_id=eq.${user}&environment_id=eq.${encodeURIComponent(environmentId)}&status=eq.pending&select=id,environment_id,kind,payload,status,result&order=created_at.asc`,
    ),
    { headers: authHeaders(config, session) },
  );
  if (!response.ok) return [];
  const rows = await readJson<
    Array<{
      id?: string;
      environment_id?: string;
      kind?: string;
      payload?: unknown;
      status?: string;
      result?: unknown;
    }>
  >(response, []);
  return rows.flatMap((row) => {
    const payload = parseLiveCommandPayload(row.payload);
    if (
      typeof row.id !== "string" ||
      typeof row.environment_id !== "string" ||
      row.kind !== "send_message" ||
      payload === null
    ) {
      return [];
    }
    return [
      {
        id: row.id,
        environmentId: row.environment_id,
        kind: "send_message",
        payload,
        status: "pending",
        result: row.result ?? null,
      } satisfies LiveCommandRecord,
    ];
  });
}

export async function updateLiveCommand(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  id: string,
  patch: { readonly status: LiveCommandRecord["status"]; readonly result?: unknown },
): Promise<void> {
  await fetch(restUrl(config, "live_commands", `id=eq.${encodeURIComponent(id)}`), {
    method: "PATCH",
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      status: patch.status,
      result: patch.result ?? null,
      updated_at: new Date().toISOString(),
    }),
  });
}

export async function broadcastLiveSync(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  event: LiveBroadcastEvent,
): Promise<void> {
  const topic = encodeURIComponent(liveSyncChannelName(session.userId));
  await fetch(
    `${config.url.replace(/\/$/, "")}/realtime/v1/api/broadcast/${topic}/events/live?private=true`,
    {
      method: "POST",
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(event),
    },
  ).catch(() => undefined);
}

export async function readLiveSyncUserId(
  config: LiveSyncConfig,
  accessToken: string,
): Promise<string | null> {
  const response = await fetch(`${config.url.replace(/\/$/, "")}/auth/v1/user`, {
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!response.ok) return null;
  const body = await readJson<{ id?: string }>(response, {});
  return typeof body.id === "string" ? body.id : null;
}

type LiveSocket = {
  close: () => void;
};

export type SyncThread = {
  readonly threadId: string;
  readonly projectId: string;
  readonly title: string;
  readonly status: string;
  readonly preview: string | null;
  readonly updatedAt: string;
  readonly connectionId: string | null;
  readonly modelId: string | null;
};

export type SyncMessage = {
  readonly messageId: string;
  readonly threadId: string;
  readonly role: "user" | "assistant" | "system";
  readonly text: string;
  readonly createdAt: string;
};

function newSyncId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sync-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function parseSyncThreadRow(value: unknown): SyncThread | null {
  const record = asRecord(stripLiveSyncSecrets(value));
  if (record === null) return null;
  const threadId = asString(record.thread_id) ?? asString(record.threadId);
  if (threadId === null) return null;
  return {
    threadId,
    projectId: asString(record.project_id) ?? asString(record.projectId) ?? "cloud",
    title: typeof record.title === "string" && record.title.length > 0 ? record.title : threadId,
    status: typeof record.status === "string" ? record.status : "idle",
    preview: typeof record.preview === "string" ? record.preview : null,
    updatedAt:
      typeof record.updated_at === "string"
        ? record.updated_at
        : typeof record.updatedAt === "string"
          ? record.updatedAt
          : "",
    connectionId: asString(record.connection_id) ?? asString(record.connectionId),
    modelId: asString(record.model_id) ?? asString(record.modelId),
  };
}

export function parseSyncMessageRow(value: unknown): SyncMessage | null {
  const record = asRecord(stripLiveSyncSecrets(value));
  if (record === null) return null;
  const messageId = asString(record.message_id) ?? asString(record.messageId);
  const threadId = asString(record.thread_id) ?? asString(record.threadId);
  const role = record.role;
  if (
    messageId === null ||
    threadId === null ||
    (role !== "user" && role !== "assistant" && role !== "system")
  ) {
    return null;
  }
  return {
    messageId,
    threadId,
    role,
    text: typeof record.text === "string" ? record.text : "",
    createdAt:
      typeof record.created_at === "string"
        ? record.created_at
        : typeof record.createdAt === "string"
          ? record.createdAt
          : "",
  };
}

export async function pullSyncThreads(
  config: LiveSyncConfig,
  session: LiveSyncSession,
): Promise<ReadonlyArray<SyncThread>> {
  const user = encodeURIComponent(session.userId);
  const response = await fetch(
    restUrl(
      config,
      "sync_threads",
      `user_id=eq.${user}&select=thread_id,project_id,title,status,preview,updated_at,connection_id,model_id&order=updated_at.desc`,
    ),
    { headers: authHeaders(config, session) },
  );
  if (!response.ok) return [];
  const rows = await readJson<unknown[]>(response, []);
  return rows.flatMap((row) => {
    const parsed = parseSyncThreadRow(row);
    return parsed === null ? [] : [parsed];
  });
}

export async function pullSyncMessages(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  threadId: string,
): Promise<ReadonlyArray<SyncMessage>> {
  const user = encodeURIComponent(session.userId);
  const thread = encodeURIComponent(threadId);
  const response = await fetch(
    restUrl(
      config,
      "sync_messages",
      `user_id=eq.${user}&thread_id=eq.${thread}&select=message_id,thread_id,role,text,created_at&order=created_at.asc`,
    ),
    { headers: authHeaders(config, session) },
  );
  if (!response.ok) return [];
  const rows = await readJson<unknown[]>(response, []);
  return rows.flatMap((row) => {
    const parsed = parseSyncMessageRow(row);
    return parsed === null ? [] : [parsed];
  });
}

export async function upsertSyncThread(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  thread: {
    readonly threadId: string;
    readonly projectId?: string;
    readonly title: string;
    readonly status?: string;
    readonly preview?: string | null;
    readonly connectionId?: string | null;
    readonly modelId?: string | null;
  },
): Promise<SyncThread | null> {
  const response = await fetch(restUrl(config, "sync_threads", "on_conflict=user_id,thread_id"), {
    method: "POST",
    headers: authHeaders(config, session, true),
    body: JSON.stringify({
      user_id: session.userId,
      thread_id: thread.threadId,
      project_id: thread.projectId ?? "cloud",
      title: thread.title,
      status: thread.status ?? "idle",
      preview: thread.preview ?? null,
      connection_id: thread.connectionId ?? null,
      model_id: thread.modelId ?? null,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) return null;
  const rows = await readJson<unknown[]>(response, []);
  return parseSyncThreadRow(rows[0] ?? null);
}

export async function createSyncThread(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  title: string,
): Promise<SyncThread | null> {
  return upsertSyncThread(config, session, {
    threadId: newSyncId(),
    projectId: "cloud",
    title: title.trim() || "New chat",
    status: "idle",
    preview: null,
  });
}

export async function insertSyncMessage(
  config: LiveSyncConfig,
  session: LiveSyncSession,
  input: {
    readonly threadId: string;
    readonly role?: "user" | "assistant" | "system";
    readonly text: string;
  },
): Promise<SyncMessage | null> {
  const text = input.text.trim();
  if (text.length === 0) return null;
  const messageId = newSyncId();
  const response = await fetch(restUrl(config, "sync_messages", "on_conflict=user_id,message_id"), {
    method: "POST",
    headers: authHeaders(config, session, true),
    body: JSON.stringify({
      user_id: session.userId,
      message_id: messageId,
      thread_id: input.threadId,
      role: input.role ?? "user",
      text,
    }),
  });
  if (!response.ok) return null;
  const rows = await readJson<unknown[]>(response, []);
  const message = parseSyncMessageRow(rows[0] ?? null);
  await fetch(
    restUrl(
      config,
      "sync_threads",
      `user_id=eq.${encodeURIComponent(session.userId)}&thread_id=eq.${encodeURIComponent(input.threadId)}`,
    ),
    {
      method: "PATCH",
      headers: {
        ...authHeaders(config, session, true),
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        preview: text.slice(0, 180),
        updated_at: new Date().toISOString(),
      }),
    },
  ).catch(() => undefined);
  return message;
}

export function subscribeSyncTables(input: {
  readonly config: LiveSyncConfig;
  readonly session: LiveSyncSession;
  readonly onChange: () => void;
}): LiveSocket {
  const socketUrl = new URL(input.config.url);
  socketUrl.protocol = socketUrl.protocol === "http:" ? "ws:" : "wss:";
  socketUrl.pathname = "/realtime/v1/websocket";
  socketUrl.search = `apikey=${encodeURIComponent(input.config.anonKey)}&vsn=1.0.0`;
  if (typeof WebSocket === "undefined") {
    return { close: () => undefined };
  }
  const topic = `realtime:t9-sync:${input.session.userId}`;
  const socket = new WebSocket(socketUrl.toString());
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  const send = (payload: unknown) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  };
  socket.addEventListener("open", () => {
    send({
      topic,
      event: "phx_join",
      payload: {
        config: {
          broadcast: { ack: false, self: false },
          presence: { key: "", enabled: false },
          postgres_changes: [
            {
              event: "*",
              schema: "public",
              table: "sync_threads",
              filter: `user_id=eq.${input.session.userId}`,
            },
            {
              event: "*",
              schema: "public",
              table: "sync_messages",
              filter: `user_id=eq.${input.session.userId}`,
            },
          ],
        },
        access_token: input.session.accessToken,
      },
      ref: "1",
      join_ref: "1",
    });
    heartbeat = setInterval(() => {
      send({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(Date.now()) });
    }, 25_000);
  });
  socket.addEventListener("message", (message) => {
    try {
      const parsed = JSON.parse(String(message.data)) as { event?: string };
      if (parsed.event === "postgres_changes") input.onChange();
    } catch {
      // Ignore malformed frames; the poll loop still refreshes.
    }
  });
  return {
    close: () => {
      if (closed) return;
      closed = true;
      if (heartbeat !== undefined) clearInterval(heartbeat);
      socket.close();
    },
  };
}

export function subscribeLiveSyncBroadcast(input: {
  readonly config: LiveSyncConfig;
  readonly session: LiveSyncSession;
  readonly onEvent: (event: LiveBroadcastEvent) => void;
}): LiveSocket {
  const socketUrl = new URL(input.config.url);
  socketUrl.protocol = socketUrl.protocol === "http:" ? "ws:" : "wss:";
  socketUrl.pathname = "/realtime/v1/websocket";
  socketUrl.search = `apikey=${encodeURIComponent(input.config.anonKey)}&vsn=1.0.0`;
  if (typeof WebSocket === "undefined") {
    return { close: () => undefined };
  }
  const topic = `realtime:${liveSyncChannelName(input.session.userId)}`;
  const socket = new WebSocket(socketUrl.toString());
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  const send = (payload: unknown) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  };
  socket.addEventListener("open", () => {
    send({
      topic,
      event: "phx_join",
      payload: {
        config: {
          broadcast: { ack: false, self: false },
          presence: { key: "", enabled: false },
          private: true,
        },
        access_token: input.session.accessToken,
      },
      ref: "1",
      join_ref: "1",
    });
    heartbeat = setInterval(() => {
      send({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(Date.now()) });
    }, 25_000);
  });
  socket.addEventListener("message", (message) => {
    try {
      const parsed = JSON.parse(String(message.data)) as {
        event?: string;
        payload?: { event?: string; payload?: LiveBroadcastEvent } & LiveBroadcastEvent;
      };
      if (parsed.event !== "broadcast") return;
      const event = parsed.payload?.payload ?? parsed.payload;
      if (
        event &&
        (event.kind === "shell" || event.kind === "thread" || event.kind === "command")
      ) {
        input.onEvent(event);
      }
    } catch {
      // Ignore malformed frames; the poll loop still refreshes.
    }
  });
  return {
    close: () => {
      if (closed) return;
      closed = true;
      if (heartbeat !== undefined) clearInterval(heartbeat);
      socket.close();
    },
  };
}
