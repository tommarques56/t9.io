// oxlint-disable effecttsgo/global-fetch -- Account token verification is a plain fetch against the hosted Auth API.
export type VerifiedAccountAccess = {
  readonly accountId: string;
  readonly email: string | null;
};

const supabaseUrl = () =>
  process.env.T9_SUPABASE_URL?.trim() || process.env.T9IO_SUPABASE_URL?.trim() || "";
const supabaseAnonKey = () =>
  process.env.T9_SUPABASE_ANON_KEY?.trim() || process.env.T9IO_SUPABASE_ANON_KEY?.trim() || "";

/** Confirms a Supabase access token with the account provider. The token itself is never an environment session. */
export async function verifyAccountAccessToken(
  accessToken: string,
): Promise<VerifiedAccountAccess | null> {
  const url = supabaseUrl().replace(/\/$/, "");
  const anonKey = supabaseAnonKey();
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
