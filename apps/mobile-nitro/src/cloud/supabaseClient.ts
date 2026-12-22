import {
  enqueuePendingGithubCreate,
  type PendingGithubCreate,
} from "@t9.io/client-runtime/account/connectors";
import {
  listLinkedEnvironments,
  pullAccountSnapshotFromSupabase,
  syncAccountSnapshotWithSupabase,
} from "@t9.io/client-runtime/account/supabase-sync";
import {
  createClient,
  type Session as SupabaseSession,
  type SupabaseClient,
} from "@supabase/supabase-js";

import { mSource, msg } from "gt-i18n";

import { t9Platform } from "../platform/native.ts";
import { readLocalAccountSnapshot, writeLocalAccountSnapshot } from "./accountSnapshotStore.ts";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config.ts";

const SESSION_KEY = "t9io.supabase.session.v1";

export type Session = {
  readonly access_token: string;
  readonly user: { readonly id: string; readonly email?: string | null };
};

type AuthResult = {
  readonly data: { readonly session: Session | null };
  readonly error: { readonly message: string } | null;
};

const memory = new Map<string, string>();

const storage = {
  getItem: async (key: string) => {
    try {
      return t9Platform().getSecureItem(key) ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },
  setItem: async (key: string, value: string) => {
    memory.set(key, value);
    try {
      t9Platform().setSecureItem(key, value);
    } catch {
      // In-memory fallback keeps the session for this launch.
    }
  },
  removeItem: async (key: string) => {
    memory.delete(key);
    try {
      t9Platform().removeSecureItem(key);
    } catch {
      // Ignore missing native storage.
    }
  },
};

let client: SupabaseClient | null = null;

function toSession(session: SupabaseSession | null): Session | null {
  if (session === null) return null;
  return {
    access_token: session.access_token,
    user: { id: session.user.id, email: session.user.email ?? null },
  };
}

export function resolveSupabasePublicConfig() {
  return {
    url: SUPABASE_URL || null,
    anonKey: SUPABASE_ANON_KEY || null,
  };
}

export function hasSupabasePublicConfig(): boolean {
  const { url, anonKey } = resolveSupabasePublicConfig();
  return url !== null && anonKey !== null;
}

export function getNitroSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  client ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storage,
      storageKey: SESSION_KEY,
    },
  });
  return client;
}

export async function readSupabaseSession(): Promise<Session | null> {
  const supabase = getNitroSupabaseClient();
  if (supabase === null) return null;
  const { data } = await supabase.auth.getSession();
  return toSession(data.session);
}

export async function signInWithPassword(email: string, password: string): Promise<AuthResult> {
  const supabase = getNitroSupabaseClient();
  if (supabase === null) {
    return {
      data: { session: null },
      error: { message: mSource(msg("Supabase is not configured.")) },
    };
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  return {
    data: { session: toSession(data.session) },
    error: error ? { message: error.message } : null,
  };
}

export async function signUpWithPassword(email: string, password: string): Promise<AuthResult> {
  const supabase = getNitroSupabaseClient();
  if (supabase === null) {
    return {
      data: { session: null },
      error: { message: mSource(msg("Supabase is not configured.")) },
    };
  }
  const { data, error } = await supabase.auth.signUp({ email, password });
  return {
    data: { session: toSession(data.session) },
    error: error ? { message: error.message } : null,
  };
}

export async function signOutAccount() {
  await getNitroSupabaseClient()?.auth.signOut();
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
