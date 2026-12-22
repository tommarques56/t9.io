import { createClient, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

import { resolveCloudPublicConfig } from "./publicConfig";

const SESSION_KEY = "t9io.supabase.session";

const memory = new Map<string, string>();

const storage = {
  getItem: async (key: string) => {
    try {
      return (await SecureStore.getItemAsync(key)) ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },
  setItem: async (key: string, value: string) => {
    memory.set(key, value);
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      // In-memory fallback keeps the session for this launch.
    }
  },
  removeItem: async (key: string) => {
    memory.delete(key);
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Ignore missing native storage.
    }
  },
};

type AuthSnapshot = {
  readonly loaded: boolean;
  readonly session: Session | null;
};

let client: SupabaseClient | null = null;
let session: Session | null = null;
let loaded = false;
let snapshot: AuthSnapshot = { loaded: false, session: null };
let listening = false;
let restorePromise: Promise<Session | null> | null = null;
let authGeneration = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function applySession(next: Session | null) {
  session = next;
  loaded = true;
  snapshot = { loaded, session };
  notify();
}

function ensureAuthListener(supabase: SupabaseClient) {
  if (listening) return;
  listening = true;
  supabase.auth.onAuthStateChange((_event, next) => {
    authGeneration += 1;
    applySession(next);
  });
}

export function getMobileSupabaseClient(): SupabaseClient | null {
  const config = resolveCloudPublicConfig();
  if (!config.supabase.url || !config.supabase.anonKey) return null;
  if (client === null) {
    client = createClient(config.supabase.url, config.supabase.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage,
        storageKey: SESSION_KEY,
      },
    });
    ensureAuthListener(client);
  }
  return client;
}

export function getMobileAuthSnapshot(): AuthSnapshot {
  return snapshot;
}

export function subscribeMobileAuth(listener: () => void) {
  listeners.add(listener);
  if (!loaded) void restoreMobileSupabaseSession();
  return () => {
    listeners.delete(listener);
  };
}

export async function restoreMobileSupabaseSession(): Promise<Session | null> {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) {
    applySession(null);
    return null;
  }
  ensureAuthListener(supabase);
  restorePromise ??= supabase.auth
    .getSession()
    .then(({ data }) => {
      const generation = authGeneration;
      if (!loaded || (session === null && data.session !== null && authGeneration === generation)) {
        applySession(data.session);
      }
      return session;
    })
    .catch(() => {
      restorePromise = null;
      if (!loaded) applySession(null);
      return session;
    });
  return restorePromise;
}

export function getMobileSupabaseAccountSource() {
  return {
    addListener: (
      listener: (resources: {
        readonly client?: { readonly id?: string | null } | null;
        readonly user?: { readonly id: string } | null;
      }) => void,
    ) => {
      const emit = () => {
        if (!loaded) {
          listener({ user: undefined, client: null });
          return;
        }
        listener({
          client: { id: "supabase" },
          user: session?.user ? { id: session.user.id } : null,
        });
      };
      listeners.add(emit);
      emit();
      return () => listeners.delete(emit);
    },
    session: {
      getToken: async (_options?: unknown) => session?.access_token ?? null,
    },
  };
}

export async function readMobileAccessToken(): Promise<string | null> {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) return null;
  const generation = authGeneration;
  const { data } = await supabase.auth.getSession();
  if (authGeneration === generation) applySession(data.session);
  return session?.access_token ?? null;
}

export async function signInMobile(email: string, password: string) {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) throw new Error("Supabase is not configured.");
  const result = await supabase.auth.signInWithPassword({ email, password });
  if (result.error === null) applySession(result.data.session);
  return result;
}

export async function signUpMobile(email: string, password: string) {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) throw new Error("Supabase is not configured.");
  const result = await supabase.auth.signUp({ email, password });
  if (result.error === null && result.data.session !== null) applySession(result.data.session);
  return result;
}

export async function signOutMobile() {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) return;
  await supabase.auth.signOut();
  applySession(null);
}

function useAuthSnapshot() {
  return useSyncExternalStore(subscribeMobileAuth, getMobileAuthSnapshot, getMobileAuthSnapshot);
}

export function useAuth(_options?: { readonly treatPendingAsSignedOut?: boolean }) {
  const current = useAuthSnapshot();
  return {
    isLoaded: current.loaded,
    isSignedIn: current.session !== null,
    userId: current.session?.user.id ?? null,
    getToken: async (_options?: unknown) => readMobileAccessToken(),
  };
}

export function useUser() {
  const current = useAuthSnapshot();
  const user: User | null = current.session?.user ?? null;
  const email = user?.email ?? null;
  return {
    isLoaded: current.loaded,
    isSignedIn: user !== null,
    user: user
      ? {
          id: user.id,
          primaryEmailAddress: email ? { emailAddress: email } : null,
          emailAddresses: email ? [{ emailAddress: email }] : [],
        }
      : null,
  };
}

export function useClerk() {
  const current = useAuthSnapshot();
  return {
    status: current.loaded ? ("ready" as const) : ("loading" as const),
    session: current.session
      ? { getToken: async () => current.session?.access_token ?? null }
      : null,
    signOut: signOutMobile,
    openSignIn: () => undefined,
    openSignUp: () => undefined,
  };
}
