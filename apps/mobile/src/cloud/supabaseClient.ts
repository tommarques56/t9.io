import {
  pullAccountSnapshotFromSupabase,
  syncAccountSnapshotWithSupabase,
} from "@t9.io/client-runtime/account/supabase-sync";
import * as SecureStore from "expo-secure-store";
import { mSource, msg } from "gt-react-native";

import { readLocalAccountSnapshot, writeLocalAccountSnapshot } from "./accountSnapshotStore";

const SESSION_KEY = "t9io.supabase.session.v1";

export type Session = {
  readonly access_token: string;
  readonly user: { readonly id: string; readonly email?: string | null };
};

type AuthResult = {
  readonly data: { readonly session: Session | null };
  readonly error: { readonly message: string } | null;
};

function trimNonEmpty(value: string | undefined): string | null {
  return value?.trim() || null;
}

export function resolveSupabasePublicConfig() {
  return {
    url: trimNonEmpty(process.env.EXPO_PUBLIC_T9IO_SUPABASE_URL),
    anonKey: trimNonEmpty(process.env.EXPO_PUBLIC_T9IO_SUPABASE_ANON_KEY),
  };
}

export function hasSupabasePublicConfig(): boolean {
  const { url, anonKey } = resolveSupabasePublicConfig();
  return url !== null && anonKey !== null;
}

export async function readSupabaseSession(): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(SESSION_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    return parsed.access_token && parsed.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

async function authRequest(path: string, body: Record<string, unknown>): Promise<AuthResult> {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) {
    return {
      data: { session: null },
      error: { message: mSource(msg("Supabase is not configured.")) },
    };
  }
  const response = await fetch(`${url.replace(/\/$/, "")}/auth/v1/${path}`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    user?: { id?: string; email?: string | null };
    error_description?: string;
    msg?: string;
    message?: string;
  };
  if (!response.ok || !payload.access_token || !payload.user?.id) {
    return {
      data: { session: null },
      error: {
        message:
          payload.error_description ??
          payload.msg ??
          payload.message ??
          mSource(msg("Could not sign in.")),
      },
    };
  }
  const session: Session = {
    access_token: payload.access_token,
    user: { id: payload.user.id, email: payload.user.email ?? null },
  };
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
  return { data: { session }, error: null };
}

export async function signInWithPassword(email: string, password: string) {
  return authRequest("token?grant_type=password", { email, password });
}

export async function signUpWithPassword(email: string, password: string) {
  return authRequest("signup", { email, password });
}

export async function signOutAccount() {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

export async function pullAccountSnapshot(session: Session) {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) return readLocalAccountSnapshot();
  const remote = await pullAccountSnapshotFromSupabase({ url, anonKey }, session);
  await writeLocalAccountSnapshot(remote);
  return remote;
}

export async function syncAccountSnapshot(session: Session) {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) return readLocalAccountSnapshot();
  const merged = await syncAccountSnapshotWithSupabase({
    config: { url, anonKey },
    session,
    local: await readLocalAccountSnapshot(),
  });
  await writeLocalAccountSnapshot(merged);
  return merged;
}
