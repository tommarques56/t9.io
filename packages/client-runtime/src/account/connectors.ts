export type AccountConnectorSummary = {
  readonly githubAccount: string | null;
  readonly githubAccounts: ReadonlyArray<string>;
  readonly providers: ReadonlyArray<string>;
};

export type PendingGithubCreate = {
  readonly requestId: string;
  readonly repository: string;
  readonly branch: string;
  readonly error: string | null;
};

const CONNECTORS_KEY = "accountConnectors";
const PENDING_KEY = "pendingGithubCreates";

function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is string => typeof entry === "string" && entry.trim().length > 0,
  );
}

export function readAccountConnectors(settings: Record<string, unknown>): AccountConnectorSummary {
  const raw = asRecord(settings[CONNECTORS_KEY]);
  const githubAccount = typeof raw.githubAccount === "string" ? raw.githubAccount : null;
  return {
    githubAccount: githubAccount && githubAccount.trim().length > 0 ? githubAccount : null,
    githubAccounts: asStringList(raw.githubAccounts),
    providers: asStringList(raw.providers),
  };
}

export function writeAccountConnectors(
  settings: Record<string, unknown>,
  connectors: AccountConnectorSummary,
): Record<string, unknown> {
  return {
    ...settings,
    [CONNECTORS_KEY]: {
      githubAccount: connectors.githubAccount,
      githubAccounts: [...connectors.githubAccounts],
      providers: [...connectors.providers],
    },
  };
}

export function readPendingGithubCreates(
  settings: Record<string, unknown>,
): ReadonlyArray<PendingGithubCreate> {
  const raw = settings[PENDING_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const row = asRecord(entry);
    if (typeof row.requestId !== "string" || typeof row.repository !== "string") return [];
    return [
      {
        requestId: row.requestId,
        repository: row.repository,
        branch:
          typeof row.branch === "string" && row.branch.trim().length > 0 ? row.branch : "main",
        error: typeof row.error === "string" ? row.error : null,
      },
    ];
  });
}

export function writePendingGithubCreates(
  settings: Record<string, unknown>,
  pending: ReadonlyArray<PendingGithubCreate>,
): Record<string, unknown> {
  return {
    ...settings,
    [PENDING_KEY]: pending.map((entry) => ({
      requestId: entry.requestId,
      repository: entry.repository,
      branch: entry.branch,
      error: entry.error,
    })),
  };
}

export function enqueuePendingGithubCreate(
  settings: Record<string, unknown>,
  request: PendingGithubCreate,
): Record<string, unknown> {
  const pending = readPendingGithubCreates(settings).filter(
    (entry) => entry.requestId !== request.requestId,
  );
  return writePendingGithubCreates(settings, [...pending, request]);
}

export function githubRemoteUrl(repository: string): string {
  const trimmed = repository.trim();
  if (trimmed.startsWith("https://") || trimmed.startsWith("git@")) return trimmed;
  return `https://github.com/${trimmed.replace(/\.git$/u, "")}.git`;
}
