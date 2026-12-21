import { assert, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";

import { makeCloudCliOAuthConfig } from "./publicConfig.ts";

const provideEnv = (env: Readonly<Record<string, string>>) =>
  Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })));

it.effect("derives Supabase token endpoints from statically injected public config", () =>
  Effect.gen(function* () {
    const config = yield* makeCloudCliOAuthConfig({
      supabaseUrlFallback: "https://supabase.example.test",
      supabaseAnonKeyFallback: "anon-embedded",
    }).pipe(provideEnv({}));

    assert.deepEqual(config, {
      tokenEndpoint: "https://supabase.example.test/auth/v1/token",
      deviceAuthorizationEndpoint: "https://supabase.example.test/auth/v1/token",
      clientId: "anon-embedded",
      supabaseUrl: "https://supabase.example.test",
      supabaseAnonKey: "anon-embedded",
      loopbackPort: 34338,
      redirectUri: "http://127.0.0.1:34338/callback",
      scopes: ["openid", "profile", "email", "offline_access"],
    });
  }),
);
