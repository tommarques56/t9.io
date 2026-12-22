import {
  connectLoopbackRedirectUri,
  CONNECT_OAUTH_SCOPES,
  DEFAULT_HOSTED_APP_URL,
} from "@t9.io/shared/connectAuth";
import { isRelayTracingEnabled } from "@t9.io/shared/otelEnvironment";
import { normalizeCloudPublicUrl } from "@t9.io/shared/relayUrl";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";

import {
  buildTimeRelayUrl,
  buildTimeSupabaseAnonKey,
  buildTimeSupabaseUrl,
  hasCloudPublicConfig,
  readBuildTimeValue,
} from "./hasCloudPublicConfig.ts";

declare const __T9IO_BUILD_CHANNEL__: "nightly" | "latest" | undefined;
declare const __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_URL__: string | undefined;
declare const __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_DATASET__: string | undefined;
declare const __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_TOKEN__: string | undefined;

const CLOUD_CLI_OAUTH_LOOPBACK_PORT = 34338;
const CLOUD_CLI_OAUTH_SCOPES = CONNECT_OAUTH_SCOPES;

function validateRelayUrl(value: string) {
  const relayUrl = normalizeCloudPublicUrl(value);
  return relayUrl === null
    ? Effect.fail(
        new Config.ConfigError(
          new Schema.SchemaError(
            new SchemaIssue.InvalidValue({
              message: "Relay URL must be an HTTPS origin or HTTP loopback origin.",
            }),
          ),
        ),
      )
    : Effect.succeed(relayUrl);
}

function normalizeSecureUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

const buildTimeRelayClientTracing = {
  tracesUrl: readBuildTimeValue(
    typeof __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_URL__ === "undefined"
      ? undefined
      : __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_URL__,
  ),
  tracesDataset: readBuildTimeValue(
    typeof __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_DATASET__ === "undefined"
      ? undefined
      : __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_DATASET__,
  ),
  tracesToken: readBuildTimeValue(
    typeof __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_TOKEN__ === "undefined"
      ? undefined
      : __T9IO_BUILD_RELAY_CLIENT_OTLP_TRACES_TOKEN__,
  ),
} as const;

export function resolveRelayClientTracingConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
  fallback = buildTimeRelayClientTracing,
) {
  if (!isRelayTracingEnabled(env)) {
    return null;
  }

  const tracesUrl = env.T9IO_RELAY_CLIENT_OTLP_TRACES_URL?.trim() || fallback.tracesUrl;
  const tracesDataset = env.T9IO_RELAY_CLIENT_OTLP_TRACES_DATASET?.trim() || fallback.tracesDataset;
  const tracesToken = env.T9IO_RELAY_CLIENT_OTLP_TRACES_TOKEN?.trim() || fallback.tracesToken;
  const normalizedTracesUrl = normalizeSecureUrl(tracesUrl);
  return normalizedTracesUrl && tracesDataset && tracesToken
    ? { tracesUrl: normalizedTracesUrl, tracesDataset, tracesToken }
    : null;
}

/** Packaged builds run without these env vars; the values baked in at build time are the fallback. */
export function resolveSupabaseAccountConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  return {
    supabaseUrl:
      env.T9_SUPABASE_URL?.trim() || env.T9IO_SUPABASE_URL?.trim() || buildTimeSupabaseUrl,
    supabaseAnonKey:
      env.T9_SUPABASE_ANON_KEY?.trim() ||
      env.T9IO_SUPABASE_ANON_KEY?.trim() ||
      buildTimeSupabaseAnonKey,
  };
}

function makeRelayUrlConfig(fallback = buildTimeRelayUrl) {
  const runtimeConfig = Config.NonEmptyString("T9IO_RELAY_URL");
  return (fallback ? runtimeConfig.pipe(Config.withDefault(fallback)) : runtimeConfig).pipe(
    Config.mapEffect(validateRelayUrl),
  );
}

export const relayUrlConfig = makeRelayUrlConfig();

export const hostedAppUrlConfig = makePublicValueConfig(
  "T9IO_HOSTED_APP_URL",
  DEFAULT_HOSTED_APP_URL,
).pipe(Config.mapEffect(validateHostedAppUrl));

const NIGHTLY_HOSTED_APP_URL = "https://nightly.app.t9.io";

/**
 * Where agent sign-ins on the T9 Connect address are approved. A nightly build defaults to the
 * nightly hosted app, which ships the same approval page; app.t9.io serves stable.
 */
export const agentApprovalAppUrlConfig = makePublicValueConfig(
  "T9IO_HOSTED_APP_URL",
  typeof __T9IO_BUILD_CHANNEL__ !== "undefined" && __T9IO_BUILD_CHANNEL__ === "nightly"
    ? NIGHTLY_HOSTED_APP_URL
    : DEFAULT_HOSTED_APP_URL,
).pipe(Config.mapEffect(validateHostedAppUrl));

function validateHostedAppUrl(value: string) {
  try {
    const url = new URL(value);
    const isLoopbackHttp =
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]");
    if (
      (url.protocol !== "https:" && !isLoopbackHttp) ||
      url.pathname !== "/" ||
      url.search !== "" ||
      url.hash !== ""
    ) {
      throw new Error("invalid hosted app origin");
    }
    return Effect.succeed(url.origin);
  } catch {
    return Effect.fail(
      new Config.ConfigError(
        new Schema.SchemaError(
          new SchemaIssue.InvalidValue({
            message: "Hosted app URL must be an absolute HTTPS origin (or HTTP loopback origin).",
          }),
        ),
      ),
    );
  }
}

function makePublicValueConfig(name: string, fallback: string) {
  const runtimeConfig = Config.NonEmptyString(name);
  return (fallback ? runtimeConfig.pipe(Config.withDefault(fallback)) : runtimeConfig).pipe(
    Config.map((value) => value.trim()),
  );
}

export interface CloudCliOAuthConfig {
  readonly tokenEndpoint: string;
  readonly deviceAuthorizationEndpoint: string;
  readonly clientId: string;
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly loopbackPort: number;
  readonly redirectUri: string;
  readonly scopes: typeof CLOUD_CLI_OAUTH_SCOPES;
}

function validateSupabaseUrl(value: string) {
  const supabaseUrl = normalizeCloudPublicUrl(value);
  return supabaseUrl === null
    ? Effect.fail(
        new Config.ConfigError(
          new Schema.SchemaError(
            new SchemaIssue.InvalidValue({
              message: "Supabase URL must be an HTTPS origin or HTTP loopback origin.",
            }),
          ),
        ),
      )
    : Effect.succeed(supabaseUrl);
}

export function makeCloudCliOAuthConfig({
  supabaseUrlFallback = buildTimeSupabaseUrl,
  supabaseAnonKeyFallback = buildTimeSupabaseAnonKey,
}: {
  readonly supabaseUrlFallback?: string;
  readonly supabaseAnonKeyFallback?: string;
} = {}) {
  return Config.all({
    supabaseUrl: makePublicValueConfig("T9IO_SUPABASE_URL", supabaseUrlFallback).pipe(
      Config.mapEffect(validateSupabaseUrl),
    ),
    supabaseAnonKey: makePublicValueConfig("T9IO_SUPABASE_ANON_KEY", supabaseAnonKeyFallback),
  }).pipe(
    Config.map(
      ({ supabaseUrl, supabaseAnonKey }) =>
        ({
          tokenEndpoint: `${supabaseUrl}/auth/v1/token`,
          deviceAuthorizationEndpoint: `${supabaseUrl}/auth/v1/token`,
          clientId: supabaseAnonKey,
          supabaseUrl,
          supabaseAnonKey,
          loopbackPort: CLOUD_CLI_OAUTH_LOOPBACK_PORT,
          redirectUri: connectLoopbackRedirectUri(CLOUD_CLI_OAUTH_LOOPBACK_PORT),
          scopes: CLOUD_CLI_OAUTH_SCOPES,
        }) satisfies CloudCliOAuthConfig,
    ),
  );
}

export const cloudCliOAuthConfig = makeCloudCliOAuthConfig();

export { hasCloudPublicConfig };
