// oxlint-disable effecttsgo/global-fetch -- Account token verification is a plain fetch against the hosted Auth API.
import { resolveSupabaseAccountConfig } from "../cloud/publicConfig.ts";

export type VerifiedAccountAccess = {
  readonly accountId: string;
  readonly email: string | null;
};

/** Confirms a Supabase access token with the account provider. The token itself is never an environment session. */
export async function verifyAccountAccessToken(
  accessToken: string,
): Promise<VerifiedAccountAccess | null> {
  const { supabaseUrl, supabaseAnonKey: anonKey } = resolveSupabaseAccountConfig();
  const url = supabaseUrl.replace(/\/$/, "");
  if (url.length === 0 || anonKey.length === 0 || accessToken.trim().length === 0) return null;
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: anonKey,
    },
  });
  if (!response.ok) return null;
  const body = (await response.json().catch(() => null)) as {
    id?: unknown;
    email?: unknown;
  } | null;
  if (body === null || typeof body.id !== "string" || body.id.length === 0) return null;
  return {
    accountId: body.id,
    email: typeof body.email === "string" ? body.email : null,
  };
}
