import { normalizeCloudPublicUrl } from "@t9.io/shared/relayUrl";
import * as Schema from "effect/Schema";

import { isHostedStaticApp } from "../hostedPairing";

export class CloudPublicConfigMissingError extends Schema.TaggedError<CloudPublicConfigMissingError>()(
  "CloudPublicConfigMissingError",
  {
    key: Schema.Literal("T9IO_SUPABASE_URL"),
  },
) {
  override get message(): string {
    return `${this.key} is not configured.`;
  }
}

export interface CloudPublicConfig {
  readonly supabaseUrl: string | null;
  readonly supabaseAnonKey: string | null;
  readonly relayUrl: string | null;
  readonly relayTracing: {
    readonly tracesUrl: string | null;
    readonly tracesDataset: string | null;
    readonly tracesToken: string | null;
  };
}

export function trimNonEmpty(value: string | undefined): string | null {
  return value?.trim() || null;
}

function normalizeSecureUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function resolveConnectConfig() {
  const supabaseUrl =
    trimNonEmpty(import.meta.env.VITE_T9IO_SUPABASE_URL as string | undefined) ??
    trimNonEmpty(import.meta.env.T9IO_SUPABASE_URL as string | undefined);
  const supabaseAnonKey = trimNonEmpty(
    import.meta.env.VITE_T9IO_SUPABASE_ANON_KEY as string | undefined,
  );
  const relayUrl =
    trimNonEmpty(import.meta.env.VITE_T9IO_RELAY_URL) ??
    trimNonEmpty(import.meta.env.T9IO_RELAY_URL as string | undefined);

  if (!supabaseUrl && !supabaseAnonKey && !relayUrl && typeof window !== "undefined") {
    const bundled = window.desktopBridge?.connectConfig;
    if (bundled) return bundled;
  }
  return { supabaseUrl, supabaseAnonKey, relayUrl };
}

export function resolveCloudPublicConfig(): CloudPublicConfig {
  const { supabaseUrl, supabaseAnonKey, relayUrl } = resolveConnectConfig();
  return {
    supabaseUrl: supabaseUrl ? normalizeCloudPublicUrl(supabaseUrl) : null,
    supabaseAnonKey,
    relayUrl: relayUrl ? normalizeCloudPublicUrl(relayUrl) : null,
    relayTracing: {
      tracesUrl: normalizeSecureUrl(
        (import.meta.env.VITE_RELAY_OTLP_TRACES_URL as string | undefined) ?? "",
      ),
      tracesDataset: trimNonEmpty(
        import.meta.env.VITE_RELAY_OTLP_TRACES_DATASET as string | undefined,
      ),
      tracesToken: trimNonEmpty(import.meta.env.VITE_RELAY_OTLP_TRACES_TOKEN as string | undefined),
    },
  };
}

let desktopRelayTelemetry: boolean | null = null;
let serverRelayTelemetry: boolean | null = null;

export function setServerRelayTelemetry(allowed: boolean | null): void {
  serverRelayTelemetry = allowed;
}

export function relayTelemetryEnabled(): boolean | null {
  if (typeof window === "undefined") return true;
  if (window.desktopBridge) {
    desktopRelayTelemetry ??= window.desktopBridge.getRelayTelemetryEnabled();
    return desktopRelayTelemetry;
  }
  return serverRelayTelemetry ?? (isHostedStaticApp() ? true : null);
}

export function resolveRelayTracingConfig() {
  if (relayTelemetryEnabled() === false) {
    return null;
  }
  const { relayTracing } = resolveCloudPublicConfig();
  return relayTracing.tracesUrl && relayTracing.tracesDataset && relayTracing.tracesToken
    ? {
        tracesUrl: relayTracing.tracesUrl,
        tracesDataset: relayTracing.tracesDataset,
        tracesToken: relayTracing.tracesToken,
      }
    : null;
}

export function hasCloudPublicConfig(config = resolveCloudPublicConfig()): boolean {
  return Boolean(config.supabaseUrl && config.supabaseAnonKey && config.relayUrl);
}

export function resolveRelayClerkTokenOptions() {
  return {};
}
