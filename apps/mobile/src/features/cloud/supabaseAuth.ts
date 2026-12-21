import { createClient, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";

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

let client: SupabaseClient | null = null;
let session: Session | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function getMobileSupabaseClient(): SupabaseClient | null {
  const config = resolveCloudPublicConfig();
  if (!config.supabase.url || !config.supabase.anonKey) return null;
  client ??= createClient(config.supabase.url, config.supabase.anonKey, {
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

export async function restoreMobileSupabaseSession(): Promise<Session | null> {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) {
    loaded = true;
    session = null;
    notify();
    return null;
  }
  const { data } = await supabase.auth.getSession();
  session = data.session;
  loaded = true;
  notify();
  supabase.auth.onAuthStateChange((_event, next) => {
    session = next;
    loaded = true;
    notify();
  });
  return session;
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
      getToken: async () => session?.access_token ?? null,
    },
  };
}

export async function readMobileAccessToken(): Promise<string | null> {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) return null;
  const { data } = await supabase.auth.getSession();
  session = data.session;
  return session?.access_token ?? null;
}

export async function signInMobile(email: string, password: string) {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) throw new Error("Supabase is not configured.");
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signUpMobile(email: string, password: string) {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) throw new Error("Supabase is not configured.");
  return supabase.auth.signUp({ email, password });
}

export async function signOutMobile() {
  const supabase = getMobileSupabaseClient();
  if (supabase === null) return;
  await supabase.auth.signOut();
}

function useAuthSnapshot() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const listener = () => setTick((value) => value + 1);
    listeners.add(listener);
    if (!loaded) void restoreMobileSupabaseSession();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return { loaded, session };
}

export function useAuth(_options?: { readonly treatPendingAsSignedOut?: boolean }) {
  const snapshot = useAuthSnapshot();
  return {
    isLoaded: snapshot.loaded,
    isSignedIn: snapshot.session !== null,
    userId: snapshot.session?.user.id ?? null,
    getToken: async (_options?: unknown) => readMobileAccessToken(),
  };
}

export function useUser() {
  const snapshot = useAuthSnapshot();
  const user: User | null = snapshot.session?.user ?? null;
  const email = user?.email ?? null;
  return {
    isLoaded: snapshot.loaded,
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
  const snapshot = useAuthSnapshot();
  return {
    status: snapshot.loaded ? ("ready" as const) : ("loading" as const),
    session: snapshot.session
      ? { getToken: async () => snapshot.session?.access_token ?? null }
      : null,
    signOut: signOutMobile,
    openSignIn: () => undefined,
    openSignUp: () => undefined,
  };
}
