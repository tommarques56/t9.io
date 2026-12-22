import {
  enqueuePendingGithubCreate,
  type PendingGithubCreate,
} from "@t9.io/client-runtime/account/connectors";
import {
  listLinkedEnvironments,
  pullAccountSnapshotFromSupabase,
  syncAccountSnapshotWithSupabase,
} from "@t9.io/client-runtime/account/supabase-sync";
import type { Session as SupabaseSession } from "@supabase/supabase-js";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { mSource, msg } from "gt-react-native";

import {
  getMobileSupabaseClient,
  signInMobile,
  signOutMobile,
  signUpMobile,
} from "../features/cloud/supabaseAuth";
import { readLocalAccountSnapshot, writeLocalAccountSnapshot } from "./accountSnapshotStore";

const LEGACY_SESSION_KEY = "t9io.supabase.session.v1";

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

function toSession(session: SupabaseSession | null): Session | null {
  if (session === null) return null;
  return {
    access_token: session.access_token,
    user: { id: session.user.id, email: session.user.email ?? null },
  };
}

export function resolveSupabasePublicConfig() {
  const extra = Constants.expoConfig?.extra as
    | { supabase?: { url?: unknown; anonKey?: unknown } }
    | undefined;
  return {
    url:
      trimNonEmpty(typeof extra?.supabase?.url === "string" ? extra.supabase.url : undefined) ??
      trimNonEmpty(process.env.EXPO_PUBLIC_T9IO_SUPABASE_URL) ??
      trimNonEmpty(process.env.EXPO_PUBLIC_SUPABASE_URL) ??
      trimNonEmpty(process.env.T9IO_SUPABASE_URL),
    anonKey:
      trimNonEmpty(
        typeof extra?.supabase?.anonKey === "string" ? extra.supabase.anonKey : undefined,
      ) ??
      trimNonEmpty(process.env.EXPO_PUBLIC_T9IO_SUPABASE_ANON_KEY) ??
      trimNonEmpty(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) ??
      trimNonEmpty(process.env.T9IO_SUPABASE_ANON_KEY),
  };
}

export function hasSupabasePublicConfig(): boolean {
  const { url, anonKey } = resolveSupabasePublicConfig();
  return url !== null && anonKey !== null;
}

async function readLegacySession(): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(LEGACY_SESSION_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    return parsed.access_token && parsed.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

export async function readSupabaseSession(): Promise<Session | null> {
  const supabase = getMobileSupabaseClient();
  if (supabase !== null) {
    const { data } = await supabase.auth.getSession();
    const session = toSession(data.session);
    if (session !== null) return session;
  }
  return readLegacySession();
}

export async function signInWithPassword(email: string, password: string): Promise<AuthResult> {
  try {
    const { data, error } = await signInMobile(email, password);
    return {
      data: { session: toSession(data.session) },
      error: error ? { message: error.message } : null,
    };
  } catch (cause) {
    return {
      data: { session: null },
      error: {
        message: cause instanceof Error ? cause.message : mSource(msg("Could not sign in.")),
      },
    };
  }
}

export async function signUpWithPassword(email: string, password: string): Promise<AuthResult> {
  try {
    const { data, error } = await signUpMobile(email, password);
    return {
      data: { session: toSession(data.session) },
      error: error ? { message: error.message } : null,
    };
  } catch (cause) {
    return {
      data: { session: null },
      error: {
        message: cause instanceof Error ? cause.message : mSource(msg("Could not sign in.")),
      },
    };
  }
}

export async function signOutAccount() {
  await signOutMobile();
  await SecureStore.deleteItemAsync(LEGACY_SESSION_KEY);
}

export async function listAccountEnvironments(session: Session) {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) return [];
  return listLinkedEnvironments({ url, anonKey }, session);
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

export async function queueAccountGithubCreate(session: Session, request: PendingGithubCreate) {
  const snapshot = await pullAccountSnapshot(session);
  const next = {
    ...snapshot,
    settings: enqueuePendingGithubCreate(snapshot.settings, request),
  };
  await writeLocalAccountSnapshot(next);
  return syncAccountSnapshot(session);
}
