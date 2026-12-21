function trimEnv(name: string): string {
  try {
    const value = process.env[name];
    return typeof value === "string" ? value.trim() : "";
  } catch {
    return "";
  }
}

/** Public T9 Connect config. Never put the Supabase service_role key here. */
export const SUPABASE_URL =
  trimEnv("T9IO_SUPABASE_URL") ||
  trimEnv("EXPO_PUBLIC_T9IO_SUPABASE_URL") ||
  trimEnv("EXPO_PUBLIC_SUPABASE_URL");
export const SUPABASE_ANON_KEY =
  trimEnv("T9IO_SUPABASE_ANON_KEY") ||
  trimEnv("EXPO_PUBLIC_T9IO_SUPABASE_ANON_KEY") ||
  trimEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY");
export const RELAY_URL = trimEnv("T9IO_RELAY_URL") || "https://relay.t9.io";
