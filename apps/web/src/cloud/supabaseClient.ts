import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import {
  listLinkedEnvironments,
  publishLinkedEnvironment,
  pullAccountSnapshotFromSupabase,
  syncAccountSnapshotWithSupabase,
} from "@t9.io/client-runtime/account/supabase-sync";
import type { LinkedEnvironmentRecord } from "@t9.io/client-runtime/account/sync";
import { mSource, msg } from "gt-react";

import { readLocalAccountSnapshot, writeLocalAccountSnapshot } from "./accountSnapshotStore";
import { resolveCloudPublicConfig } from "./publicConfig";

let client: SupabaseClient | null = null;

export function resolveSupabasePublicConfig() {
  const config = resolveCloudPublicConfig();
  return { url: config.supabaseUrl, anonKey: config.supabaseAnonKey };
}

export function hasSupabasePublicConfig(): boolean {
  const { url, anonKey } = resolveSupabasePublicConfig();
  return url !== null && anonKey !== null;
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) return null;
  client ??= createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}

export async function readSupabaseSession(): Promise<Session | null> {
  const supabase = getSupabaseClient();
  if (supabase === null) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function signInWithPassword(email: string, password: string) {
  const supabase = getSupabaseClient();
  if (supabase === null) {
    return {
      data: { session: null },
      error: { message: mSource(msg("Supabase is not configured.")) },
    };
  }
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signUpWithPassword(email: string, password: string) {
  const supabase = getSupabaseClient();
  if (supabase === null) {
    return {
      data: { session: null },
      error: { message: mSource(msg("Supabase is not configured.")) },
    };
  }
  return supabase.auth.signUp({ email, password });
}

export async function signOutAccount() {
  const supabase = getSupabaseClient();
  if (supabase === null) return;
  await supabase.auth.signOut();
}

export async function listAccountEnvironments(session: Session) {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) return [];
  return listLinkedEnvironments({ url, anonKey }, session);
}

export async function publishAccountEnvironment(
  session: Session,
  environment: LinkedEnvironmentRecord,
) {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) return;
  await publishLinkedEnvironment({ url, anonKey }, session, environment);
}

export async function pullAccountSnapshot(session: Session) {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) return readLocalAccountSnapshot();
  const remote = await pullAccountSnapshotFromSupabase({ url, anonKey }, session);
  writeLocalAccountSnapshot(remote);
  return remote;
}

export async function syncAccountSnapshot(session: Session) {
  const { url, anonKey } = resolveSupabasePublicConfig();
  if (url === null || anonKey === null) return readLocalAccountSnapshot();
  const merged = await syncAccountSnapshotWithSupabase({
    config: { url, anonKey },
    session,
    local: readLocalAccountSnapshot(),
  });
  writeLocalAccountSnapshot(merged);
  return merged;
}
