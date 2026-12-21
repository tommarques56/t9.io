export const DEFAULT_SELF_HOSTED_RELAY_URL = "http://127.0.0.1:8787";

export type SelfHostedTunnelRecord = {
  readonly id: string;
  readonly environmentHint: string;
  readonly localPort: string;
  readonly httpBaseUrl: string;
};

export function resolveSelfHostedRelayUrl(configured: string | null | undefined): string {
  const trimmed = configured?.trim();
  return trimmed && trimmed.length > 0 ? trimmed.replace(/\/$/, "") : DEFAULT_SELF_HOSTED_RELAY_URL;
}

export function preferLanThenTunnel<T extends { readonly lan: boolean }>(
  candidates: ReadonlyArray<T>,
): ReadonlyArray<T> {
  return [...candidates].sort((left, right) => Number(right.lan) - Number(left.lan));
}

export async function listSelfHostedTunnels(input: {
  readonly relayUrl: string;
  readonly accessToken: string | null;
}): Promise<ReadonlyArray<SelfHostedTunnelRecord>> {
  if (!input.accessToken) {
    throw new Error("Sign in to list self-hosted tunnels.");
  }
  const response = await fetch(`${resolveSelfHostedRelayUrl(input.relayUrl)}/v1/tunnels`, {
    headers: { Authorization: `Bearer ${input.accessToken}` },
  });
  if (response.status === 401) {
    throw new Error("Sign in to list self-hosted tunnels.");
  }
  if (!response.ok) {
    throw new Error("Could not list self-hosted tunnels.");
  }
  const body = (await response.json().catch(() => ({}))) as {
    tunnels?: Array<{
      id?: string;
      environmentHint?: string;
      localPort?: string | number;
      httpBaseUrl?: string;
    }>;
  };
  return (body.tunnels ?? [])
    .filter((entry) => typeof entry.id === "string" && entry.id.length > 0)
    .map((entry) => ({
      id: entry.id!,
      environmentHint: entry.environmentHint ?? entry.id!,
      localPort: String(entry.localPort ?? "3773"),
      httpBaseUrl: entry.httpBaseUrl ?? resolveSelfHostedRelayUrl(input.relayUrl),
    }));
}
