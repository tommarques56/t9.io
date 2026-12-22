export type LocalApiKind =
  | "ollama"
  | "llamacpp"
  | "lmstudio"
  | "strata"
  | "openai"
  | "openrouter"
  | "anthropic"
  | "gemini"
  | "custom";

export type ModelConnectionKind = "connected" | "byok" | "local";

export type ListedModel = {
  readonly id: string;
  readonly name: string;
};

export type LocalApiPreset = {
  readonly id: LocalApiKind;
  readonly label: string;
  readonly kind: ModelConnectionKind;
  readonly baseUrl: string;
  readonly protocol: "ollama" | "openai" | "anthropic";
};

/** Subscription agents. Each one runs its own models. */
export const SUBSCRIPTION_HARNESS_DRIVERS = [
  "codex",
  "claudeAgent",
  "antigravity",
  "cursor",
] as const;

/** Open harnesses that can run a model from a connected source such as OpenRouter. */
export const OPEN_HARNESS_DRIVERS = ["pi", "opencode"] as const;

/** Model catalogs that are not harnesses. Open harnesses can run these slugs. */
export const MODEL_SOURCE_DRIVERS = ["openrouter"] as const;

export function isSubscriptionHarness(driver: string): boolean {
  return (SUBSCRIPTION_HARNESS_DRIVERS as ReadonlyArray<string>).includes(driver);
}

export function isOpenHarness(driver: string): boolean {
  return (OPEN_HARNESS_DRIVERS as ReadonlyArray<string>).includes(driver);
}

export function isModelSource(driver: string): boolean {
  return (MODEL_SOURCE_DRIVERS as ReadonlyArray<string>).includes(driver);
}

/**
 * Pi and OpenCode read `provider/model`. An OpenRouter id such as `deepseek/deepseek-v4`
 * becomes `openrouter/deepseek/deepseek-v4`.
 */
export function mappedHarnessModelSlug(sourceDriver: string, slug: string): string {
  if (sourceDriver !== "openrouter") return slug;
  return slug.startsWith("openrouter/") ? slug : `openrouter/${slug}`;
}

/** Subscription agents shown in the model list even before the user connects them. */
export const SUGGESTED_ACCOUNTS: ReadonlyArray<{
  readonly driver: "codex" | "claudeAgent" | "antigravity" | "cursor";
  readonly label: "Codex" | "Claude" | "Gemini" | "Cursor";
}> = [
  { driver: "codex", label: "Codex" },
  { driver: "claudeAgent", label: "Claude" },
  { driver: "antigravity", label: "Gemini" },
  { driver: "cursor", label: "Cursor" },
];

export const LOCAL_API_PRESETS: ReadonlyArray<LocalApiPreset> = [
  {
    id: "ollama",
    label: "Ollama",
    kind: "local",
    baseUrl: "http://127.0.0.1:11434",
    protocol: "ollama",
  },
  {
    id: "llamacpp",
    label: "llama.cpp",
    kind: "local",
    baseUrl: "http://127.0.0.1:8080/v1",
    protocol: "openai",
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    kind: "local",
    baseUrl: "http://127.0.0.1:1234/v1",
    protocol: "openai",
  },
  {
    id: "strata",
    label: "Strata",
    kind: "local",
    baseUrl: "http://127.0.0.1:1337/v1",
    protocol: "openai",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    kind: "byok",
    baseUrl: "https://openrouter.ai/api/v1",
    protocol: "openai",
  },
  {
    id: "anthropic",
    label: "Claude",
    kind: "byok",
    baseUrl: "https://api.anthropic.com/v1",
    protocol: "anthropic",
  },
  {
    id: "gemini",
    label: "Gemini",
    kind: "byok",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    protocol: "openai",
  },
  {
    id: "custom",
    label: "Custom",
    kind: "byok",
    baseUrl: "",
    protocol: "openai",
  },
];

export function presetFor(api: LocalApiKind): LocalApiPreset {
  return (
    LOCAL_API_PRESETS.find((preset) => preset.id === api) ??
    LOCAL_API_PRESETS[LOCAL_API_PRESETS.length - 1]!
  );
}

export function protocolFor(api: LocalApiKind, baseUrl: string): LocalApiPreset["protocol"] {
  if (api === "anthropic") return "anthropic";
  if (api === "ollama" && !/\/v1\/?$/u.test(baseUrl)) return "ollama";
  return "openai";
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/u, "");
}

function openaiRoot(baseUrl: string): string {
  const trimmed = trimSlash(baseUrl);
  return trimmed.endsWith("/v1") ? trimmed : `${trimmed}/v1`;
}

function catalogRoot(api: LocalApiKind, baseUrl: string): string {
  if (api === "gemini") return trimSlash(baseUrl);
  return openaiRoot(baseUrl);
}

function authHeaders(apiKey: string, protocol: LocalApiPreset["protocol"]): Record<string, string> {
  if (apiKey.trim().length === 0) return {};
  if (protocol === "anthropic") {
    return { "x-api-key": apiKey, "anthropic-version": "2023-06-01" };
  }
  return { Authorization: `Bearer ${apiKey}` };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function listed(id: unknown, name: unknown): ListedModel | null {
  if (typeof id !== "string" || id.length === 0) return null;
  return { id, name: typeof name === "string" && name.length > 0 ? name : id };
}

export function parseListedModels(payload: unknown): ReadonlyArray<ListedModel> {
  const record = asRecord(payload);
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.data)
      ? record.data
      : Array.isArray(record?.models)
        ? record.models
        : [];
  const models: ListedModel[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (typeof row === "string") {
      const model = listed(row, row);
      if (model !== null && !seen.has(model.id)) {
        seen.add(model.id);
        models.push(model);
      }
      continue;
    }
    const item = asRecord(row);
    if (item === null) continue;
    const model = listed(item.id ?? item.name ?? item.model, item.name ?? item.id ?? item.model);
    if (model !== null && !seen.has(model.id)) {
      seen.add(model.id);
      models.push(model);
    }
  }
  return models;
}

export async function listLocalModels(input: {
  readonly api: LocalApiKind;
  readonly baseUrl: string;
  readonly apiKey?: string;
}): Promise<ReadonlyArray<ListedModel>> {
  const protocol = protocolFor(input.api, input.baseUrl);
  const headers = {
    Accept: "application/json",
    ...authHeaders(input.apiKey ?? "", protocol),
  };
  if (protocol === "ollama") {
    const response = await fetch(`${trimSlash(input.baseUrl)}/api/tags`, { headers });
    if (!response.ok) {
      throw new Error(`Could not list models (${response.status})`);
    }
    return parseListedModels(await response.json());
  }
  const root =
    protocol === "anthropic" ? trimSlash(input.baseUrl) : catalogRoot(input.api, input.baseUrl);
  const response = await fetch(`${root}/models`, { headers });
  if (!response.ok) {
    throw new Error(`Could not list models (${response.status})`);
  }
  return parseListedModels(await response.json());
}

export type ChatTurn = {
  readonly role: "user" | "assistant" | "system";
  readonly text: string;
};

export async function completeModelChat(input: {
  readonly api: LocalApiKind;
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly model: string;
  readonly messages: ReadonlyArray<ChatTurn>;
}): Promise<string> {
  const protocol = protocolFor(input.api, input.baseUrl);
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
    ...authHeaders(input.apiKey ?? "", protocol),
  };
  if (protocol === "ollama") {
    const response = await fetch(`${trimSlash(input.baseUrl)}/api/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: input.model,
        stream: false,
        messages: input.messages.map((message) => ({ role: message.role, content: message.text })),
      }),
    });
    if (!response.ok) throw new Error(`Model request failed (${response.status})`);
    const payload = asRecord(await response.json());
    const message = asRecord(payload?.message);
    return typeof message?.content === "string" ? message.content : "";
  }
  if (protocol === "anthropic") {
    const response = await fetch(`${trimSlash(input.baseUrl)}/messages`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: input.model,
        max_tokens: 1024,
        messages: input.messages
          .filter((message) => message.role !== "system")
          .map((message) => ({ role: message.role, content: message.text })),
      }),
    });
    if (!response.ok) throw new Error(`Model request failed (${response.status})`);
    const payload = asRecord(await response.json());
    const content = Array.isArray(payload?.content) ? payload.content : [];
    return content
      .map((part) => {
        const record = asRecord(part);
        return typeof record?.text === "string" ? record.text : "";
      })
      .join("");
  }
  const response = await fetch(`${catalogRoot(input.api, input.baseUrl)}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: input.model,
      messages: input.messages.map((message) => ({ role: message.role, content: message.text })),
    }),
  });
  if (!response.ok) throw new Error(`Model request failed (${response.status})`);
  const payload = asRecord(await response.json());
  const choices = Array.isArray(payload?.choices) ? payload.choices : [];
  const first = asRecord(choices[0]);
  const message = asRecord(first?.message);
  return typeof message?.content === "string" ? message.content : "";
}
