import {
  connectLoopbackRedirectUri,
  type ConnectAuthorizeRequest,
} from "@t9.io/shared/connectAuth";

import { isHostedStaticApp } from "../hostedPairing";
import { hasCloudPublicConfig, resolveCloudPublicConfig } from "./publicConfig";
import { readSupabaseSession } from "./supabaseClient";

export function connectCliAuthRoutesEnabled(): boolean {
  return isHostedStaticApp() && hasCloudPublicConfig();
}

export async function buildConnectCliClerkAuthorizeUrl(
  request: ConnectAuthorizeRequest,
): Promise<string | null> {
  const session = await readSupabaseSession();
  if (!session?.access_token || !session.refresh_token) return null;
  const url = new URL(connectLoopbackRedirectUri(request.loopbackPort));
  url.searchParams.set("state", request.state);
  url.searchParams.set("access_token", session.access_token);
  url.searchParams.set("refresh_token", session.refresh_token);
  url.searchParams.set("expires_in", String(Math.max(1, session.expires_in ?? 3600)));
  return url.toString();
}

export function connectCliSignInRedirectUrl(
  _request: ConnectAuthorizeRequest,
  currentHref: string,
): string {
  return currentHref;
}

export function resolveConnectCliOAuthClientId(): string | null {
  return resolveCloudPublicConfig().supabaseAnonKey;
}
