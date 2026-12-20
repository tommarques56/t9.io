// oxlint-disable-next-line effecttsgo/node-builtin-import -- Codex is launched as a local laptop process
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const CODEX_HOME_DIRNAME = "codex-openrouter";

function resolveCodexBinary(): string {
  const fromEnv = process.env.CODEX_BIN?.trim();
  if (fromEnv) return fromEnv;
  const local = NodePath.join(NodeOS.homedir(), ".local/bin/codex");
  if (NodeFS.existsSync(local)) return local;
  return "codex";
}

export function ensureOpenRouterCodexHome(stateDir: string): string {
  const home = NodePath.join(stateDir, CODEX_HOME_DIRNAME);
  NodeFS.mkdirSync(home, { recursive: true });
  const configPath = NodePath.join(home, "config.toml");
  const config = [
    'model_provider = "openrouter"',
    "",
    "[model_providers.openrouter]",
    'name = "OpenRouter"',
    'base_url = "https://openrouter.ai/api/v1"',
    'wire_api = "responses"',
    "",
    "[model_providers.openrouter.auth]",
    'command = "sh"',
    'args = ["-c", "printenv OPENROUTER_API_KEY"]',
    "",
  ].join("\n");
  const previous = NodeFS.existsSync(configPath) ? NodeFS.readFileSync(configPath, "utf8") : "";
  if (previous !== config) NodeFS.writeFileSync(configPath, config);
  return home;
}

function historyPrompt(
  history: ReadonlyArray<{ readonly role: string; readonly text: string }>,
  prompt: string,
): string {
  const prior = history
    .filter((message) => message.text.trim().length > 0)
    .slice(-12)
    .map((message) => `${message.role === "user" ? "User" : "Assistant"}: ${message.text}`)
    .join("\n\n");
  return [
    "You are the coding agent running on this laptop through Codex.",
    "You have a shell, filesystem, installed apps, and local tools.",
    "Do the work on this machine. Do not say that you have no tools.",
    prior.length > 0 ? `Previous conversation:\n${prior}` : "",
    `Current request:\n${prompt}`,
  ]
    .filter((part) => part.length > 0)
    .join("\n\n");
}

function textFromEvent(event: unknown): string | null {
  if (event === null || typeof event !== "object") return null;
  const record = event as Record<string, unknown>;
  const item = record.item;
  if (item !== null && typeof item === "object") {
    const payload = item as Record<string, unknown>;
    if (payload.type === "agent_message" && typeof payload.text === "string") return payload.text;
    if (payload.type === "message" && typeof payload.text === "string") return payload.text;
  }
  if (typeof record.text === "string" && record.type === "agent_message") return record.text;
  if (typeof record.message === "string" && record.type === "message") return record.message;
  return null;
}

function errorFromEvent(event: unknown): string | null {
  if (event === null || typeof event !== "object") return null;
  const record = event as Record<string, unknown>;
  const item = record.item;
  if (item !== null && typeof item === "object") {
    const payload = item as Record<string, unknown>;
    if (payload.type === "error" && typeof payload.message === "string") return payload.message;
  }
  if (record.type === "turn.failed" || record.type === "error") {
    const error = record.error;
    if (typeof record.message === "string") return record.message;
    if (
      error !== null &&
      typeof error === "object" &&
      typeof (error as { message?: unknown }).message === "string"
    ) {
      return (error as { message: string }).message;
    }
  }
  return null;
}

export async function runCodexOpenRouterTurn(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly cwd: string;
  readonly stateDir: string;
  readonly prompt: string;
  readonly history: ReadonlyArray<{ readonly role: string; readonly text: string }>;
  readonly signal: AbortSignal;
  readonly onDelta?: (text: string) => void;
}): Promise<
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string }
> {
  const home = ensureOpenRouterCodexHome(input.stateDir);
  const binary = resolveCodexBinary();
  const prompt = historyPrompt(input.history, input.prompt);
  return await new Promise<string>((resolve, reject) => {
    const child = NodeChildProcess.spawn(
      binary,
      [
        "exec",
        "--json",
        "--skip-git-repo-check",
        "--sandbox",
        "danger-full-access",
        "--model",
        input.model,
        "--cd",
        input.cwd,
        "-",
      ],
      {
        cwd: input.cwd,
        env: {
          ...process.env,
          CODEX_HOME: home,
          OPENROUTER_API_KEY: input.apiKey,
        },
        stdio: ["pipe", "pipe", "pipe"],
      },
    );

    let stdout = "";
    let stderr = "";
    let latest = "";
    let failure = "";
    const onAbort = () => {
      child.kill("SIGTERM");
    };
    if (input.signal.aborted) {
      child.kill("SIGTERM");
    } else {
      input.signal.addEventListener("abort", onAbort, { once: true });
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      const lines = stdout.split("\n");
      stdout = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("{")) continue;
        try {
          const event = JSON.parse(trimmed);
          const text = textFromEvent(event);
          if (text && text !== latest) {
            latest = text;
            input.onDelta?.(latest);
          }
          const eventError = errorFromEvent(event);
          if (eventError) failure = eventError;
        } catch {
          // Ignore non-JSON Codex lines.
        }
      }
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      input.signal.removeEventListener("abort", onAbort);
      resolve({ ok: false, error: error.message });
    });
    const settle = (code: number | null) => {
      try {
        input.signal.removeEventListener("abort", onAbort);
        if (input.signal.aborted) {
          resolve({ ok: false, error: "Codex turn was interrupted." });
          return;
        }
        if (latest.trim().length > 0) {
          resolve({ ok: true, text: latest });
          return;
        }
        const detail =
          failure.trim() ||
          stderr.trim() ||
          stdout.trim() ||
          `Codex exited with code ${code ?? "unknown"}.`;
        resolve({ ok: false, error: detail.slice(0, 1200) });
      } catch (error) {
        resolve({ ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    };
    let settled = false;
    const settleOnce = (code: number | null) => {
      if (settled) return;
      settled = true;
      settle(code);
    };
    child.on("close", (code) => settleOnce(code));
    child.on("exit", (code) => {
      setTimeout(() => settleOnce(code), 250);
    });
    child.stdin.end(prompt);
  });
}

export async function fetchOpenRouterUsageLimits(apiKey: string): Promise<{
  readonly windows: ReadonlyArray<{
    readonly id: string;
    readonly kind: "session" | "weekly" | "monthly" | "other";
    readonly label: string;
    readonly usedPercent: number;
  }>;
  readonly fingerprint: string;
}> {
  const headers = { Authorization: `Bearer ${apiKey}` };
  const [keyResponse, creditsResponse] = await Promise.all([
    fetch("https://openrouter.ai/api/v1/key", { headers }),
    fetch("https://openrouter.ai/api/v1/credits", { headers }),
  ]);
  if (!keyResponse.ok) {
    throw new Error(`OpenRouter key usage failed (${keyResponse.status}).`);
  }
  const keyPayload = (await keyResponse.json()) as {
    data?: {
      label?: string;
      usage?: number;
      usage_daily?: number;
      usage_weekly?: number;
      usage_monthly?: number;
      limit?: number | null;
      limit_remaining?: number | null;
    };
  };
  const creditsPayload = creditsResponse.ok
    ? ((await creditsResponse.json()) as {
        data?: { total_credits?: number; total_usage?: number };
      })
    : {};
  const key = keyPayload.data ?? {};
  const credits = creditsPayload.data ?? {};
  const windows: Array<{
    id: string;
    kind: "session" | "weekly" | "monthly" | "other";
    label: string;
    usedPercent: number;
  }> = [];
  if (typeof key.limit === "number" && key.limit > 0) {
    const spent =
      typeof key.usage === "number" ? key.usage : key.limit - (key.limit_remaining ?? 0);
    windows.push({
      id: "openrouter-key-limit",
      kind: "other",
      label: "Key budget",
      usedPercent: Math.max(0, Math.min(100, (spent / key.limit) * 100)),
    });
  }
  if (typeof key.usage_daily === "number") {
    windows.push({
      id: "openrouter-daily",
      kind: "session",
      label: `Today $${key.usage_daily.toFixed(2)}`,
      usedPercent:
        typeof key.limit === "number" && key.limit > 0
          ? Math.max(0, Math.min(100, (key.usage_daily / key.limit) * 100))
          : 0,
    });
  }
  if (typeof credits.total_credits === "number" && credits.total_credits > 0) {
    const used = typeof credits.total_usage === "number" ? credits.total_usage : 0;
    windows.push({
      id: "openrouter-credits",
      kind: "monthly",
      label: "Account credits",
      usedPercent: Math.max(0, Math.min(100, (used / credits.total_credits) * 100)),
    });
  }
  const label = typeof key.label === "string" ? key.label : "openrouter";
  return { windows, fingerprint: label };
}
