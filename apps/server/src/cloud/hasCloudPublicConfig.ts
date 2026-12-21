import { normalizeCloudPublicUrl } from "@t9.io/shared/relayUrl";

declare const __T9IO_BUILD_RELAY_URL__: string | undefined;
declare const __T9IO_BUILD_SUPABASE_URL__: string | undefined;
declare const __T9IO_BUILD_SUPABASE_ANON_KEY__: string | undefined;

export function readBuildTimeValue(value: string | undefined): string {
  return typeof value === "undefined" ? "" : value.trim();
}

export const buildTimeRelayUrl =
  typeof __T9IO_BUILD_RELAY_URL__ === "undefined"
    ? ""
    : (normalizeCloudPublicUrl(__T9IO_BUILD_RELAY_URL__) ?? "");

export const buildTimeSupabaseUrl = (() => {
  const value = readBuildTimeValue(
    typeof __T9IO_BUILD_SUPABASE_URL__ === "undefined" ? undefined : __T9IO_BUILD_SUPABASE_URL__,
  );
  return value ? (normalizeCloudPublicUrl(value) ?? "") : "";
})();

export const buildTimeSupabaseAnonKey = readBuildTimeValue(
  typeof __T9IO_BUILD_SUPABASE_ANON_KEY__ === "undefined"
    ? undefined
    : __T9IO_BUILD_SUPABASE_ANON_KEY__,
);

export const hasCloudPublicConfig = Boolean(
  (normalizeCloudPublicUrl(process.env.T9IO_RELAY_URL ?? "") ?? buildTimeRelayUrl) &&
    (normalizeCloudPublicUrl(process.env.T9IO_SUPABASE_URL ?? "") ?? buildTimeSupabaseUrl) &&
    (process.env.T9IO_SUPABASE_ANON_KEY?.trim() || buildTimeSupabaseAnonKey),
);
