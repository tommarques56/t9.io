import { jwtVerify } from "jose";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as RelayConfiguration from "../Config.ts";

export class IdentityProviderError extends Schema.TaggedError<IdentityProviderError>()(
  "IdentityProviderError",
  {
    operation: Schema.Literals(["verify_session_token", "verify_oauth_token", "get_user"]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Identity provider ${this.operation} failed`;
  }
}

export interface IdentityUserEmails {
  readonly primaryEmail: string | null;
  readonly verifiedEmails: ReadonlyArray<string>;
}

export class IdentityProvider extends Context.Service<
  IdentityProvider,
  {
    readonly verifySessionToken: (
      token: string,
    ) => Effect.Effect<{ readonly sub?: string; readonly aud?: unknown }, IdentityProviderError>;
    readonly verifyOAuthToken: (
      token: string,
    ) => Effect.Effect<{ readonly sub: string }, IdentityProviderError>;
    readonly getUserEmails: (
      userId: string,
    ) => Effect.Effect<IdentityUserEmails, IdentityProviderError>;
  }
>()("t9io-relay/auth/IdentityProvider") {}

const lastVerifiedEmails = new Map<string, IdentityUserEmails>();

const makeSupabase = Effect.gen(function* () {
  const config = yield* RelayConfiguration.RelayConfiguration;
  const secret = new TextEncoder().encode(Redacted.value(config.supabaseJwtSecret));

  const verify = async (token: string) => {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    const sub = typeof payload.sub === "string" ? payload.sub : undefined;
    const email = typeof payload.email === "string" ? payload.email : null;
    if (sub) {
      lastVerifiedEmails.set(sub, {
        primaryEmail: email,
        verifiedEmails: email ? [email] : [],
      });
    }
    // exactOptionalPropertyTypes forbids an explicit `sub: undefined` on the optional field.
    return sub === undefined ? { aud: payload.aud } : { sub, aud: payload.aud };
  };

  return IdentityProvider.of({
    verifySessionToken: Effect.fn("IdentityProvider.verifySessionToken")(function* (token) {
      return yield* Effect.tryPromise({
        try: () => verify(token),
        catch: (cause) => new IdentityProviderError({ operation: "verify_session_token", cause }),
      });
    }),
    verifyOAuthToken: Effect.fn("IdentityProvider.verifyOAuthToken")(function* (token) {
      return yield* Effect.tryPromise({
        try: async () => {
          const verified = await verify(token);
          if (!verified.sub) throw new Error("Supabase token is missing sub.");
          return { sub: verified.sub };
        },
        catch: (cause) => new IdentityProviderError({ operation: "verify_oauth_token", cause }),
      });
    }),
    getUserEmails: (userId) =>
      Effect.succeed(
        lastVerifiedEmails.get(userId) ?? {
          primaryEmail: null,
          verifiedEmails: [],
        },
      ),
  });
});

export const layerSupabase = Layer.effect(IdentityProvider, makeSupabase);
export const layerClerk = layerSupabase;
