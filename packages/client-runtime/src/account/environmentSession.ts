// oxlint-disable effecttsgo/global-fetch -- Account session redeem runs from plain-promise clients without an Effect runtime.
export type AccountEnvironmentSession = {
  readonly httpBaseUrl: string;
  readonly wsBaseUrl: string;
  readonly token: string;
};

export function endpointOrigin(endpoint: string | null | undefined): string | null {
  if (endpoint === null || endpoint === undefined || endpoint.length === 0) return null;
  return originOf(endpoint);
}

function originOf(endpoint: string): string | null {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Returns the first candidate URL whose environment descriptor matches. */
export async function firstReachableEnvironmentEndpoint(
  candidates: ReadonlyArray<string | null | undefined>,
  environmentId: string,
): Promise<string | null> {
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue;
    const origin = originOf(candidate);
    if (origin === null || seen.has(origin)) continue;
    seen.add(origin);
    try {
      const response = await fetch(`${origin}/.well-known/t9/environment`);
      if (!response.ok) continue;
      const descriptor = (await response.json().catch(() => null)) as {
        environmentId?: unknown;
      } | null;
      if (descriptor?.environmentId === environmentId) return origin;
    } catch {
      continue;
    }
  }
  return null;
}

/** Redeems the signed-in account for an environment session on a published machine. */
export async function redeemAccountEnvironmentSession(input: {
  readonly endpoint: string;
  readonly environmentId: string;
  readonly accessToken: string;
}): Promise<AccountEnvironmentSession | null> {
  const httpBaseUrl = originOf(input.endpoint);
  if (httpBaseUrl === null || input.accessToken.trim().length === 0) return null;
  const descriptorResponse = await fetch(`${httpBaseUrl}/.well-known/t9/environment`);
  if (!descriptorResponse.ok) return null;
  const descriptor = (await descriptorResponse.json().catch(() => null)) as {
    environmentId?: unknown;
  } | null;
  if (descriptor?.environmentId !== input.environmentId) return null;
  const sessionResponse = await fetch(`${httpBaseUrl}/api/auth/account-session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ accessToken: input.accessToken }),
  });
  if (!sessionResponse.ok) return null;
  const session = (await sessionResponse.json().catch(() => null)) as {
    access_token?: unknown;
  } | null;
  if (typeof session?.access_token !== "string" || session.access_token.length === 0) return null;
  return {
    httpBaseUrl,
    wsBaseUrl: httpBaseUrl.replace(/^http/u, "ws"),
    token: session.access_token,
  };
}
