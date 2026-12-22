import { AccountError, type AccountSession as AccountSessionValue } from "@t9.io/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Synchronous timing-safe HS256 verification; effect/crypto/Mac is a service layer.
import * as NodeCrypto from "node:crypto";

import { resolveSupabaseAccountConfig } from "../cloud/publicConfig.ts";

export class AccountSession extends Context.Service<
  AccountSession,
  {
    readonly bind: (accessToken: string) => Effect.Effect<AccountSessionValue, AccountError>;
    readonly unbind: Effect.Effect<void>;
    readonly current: Effect.Effect<AccountSessionValue | null>;
    readonly requireAccount: Effect.Effect<AccountSessionValue, AccountError>;
    readonly requiredForCloud: () => boolean;
  }
>()("t9/account/AccountSession") {}

const fail = (failure: AccountError["failure"], message: string, cause?: unknown) =>
  new AccountError({
    failure,
    message,
    ...(cause === undefined ? {} : { cause }),
  });

const decodeJwtPayload = (token: string): Record<string, unknown> | null => {
  const parts = token.split(".");
  if (parts.length < 2 || parts[1] === undefined) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
  } catch {
    return null;
  }
};

const verifyHs256 = (token: string, secret: string): boolean => {
  const parts = token.split(".");
  if (
    parts.length !== 3 ||
    parts[0] === undefined ||
    parts[1] === undefined ||
    parts[2] === undefined
  ) {
    return false;
  }
  const expected = NodeCrypto.createHmac("sha256", secret)
    .update(`${parts[0]}.${parts[1]}`)
    .digest("base64url");
  const actual = parts[2];
  if (expected.length !== actual.length) return false;
  return NodeCrypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
};

// The bound account id is exported for path computation (CloudWorkspacePaths) and child processes.
const exportBoundAccountId = (accountId: string) => {
  process.env.T9_CLOUD_ACCOUNT_ID = accountId;
};

const readExportedAccountId = () => process.env.T9_CLOUD_ACCOUNT_ID?.trim() || "local";

const make = Effect.gen(function* () {
  const session = yield* Ref.make<AccountSessionValue | null>(null);
  const jwtSecret = () =>
    process.env.T9_SUPABASE_JWT_SECRET?.trim() || process.env.SUPABASE_JWT_SECRET?.trim() || "";
  const requiredForCloud = () => resolveSupabaseAccountConfig().supabaseUrl.length > 0;

  const bind: AccountSession["Service"]["bind"] = Effect.fn("AccountSession.bind")(
    function* (accessToken) {
      if (!requiredForCloud() && jwtSecret().length === 0) {
        return yield* fail(
          "not_configured",
          "Supabase account login is not configured on this server.",
        );
      }
      if (jwtSecret().length > 0 && !verifyHs256(accessToken, jwtSecret())) {
        return yield* fail("invalid_token", "The account token could not be verified.");
      }
      const payload = decodeJwtPayload(accessToken);
      const accountId = typeof payload?.sub === "string" ? payload.sub : "";
      if (accountId.length === 0) {
        return yield* fail("invalid_token", "The account token has no subject.");
      }
      const exp = typeof payload?.exp === "number" ? payload.exp : 0;
      const nowMillis = yield* Clock.currentTimeMillis;
      if (exp > 0 && exp * 1000 < nowMillis) {
        return yield* fail("invalid_token", "The account token has expired.");
      }
      const email = typeof payload?.email === "string" ? payload.email : null;
      const bound: AccountSessionValue = {
        accountId,
        email,
        boundAt: DateTime.formatIso(yield* DateTime.now),
      };
      yield* Ref.set(session, bound);
      exportBoundAccountId(accountId);
      return bound;
    },
  );

  return AccountSession.of({
    bind,
    unbind: Ref.set(session, null),
    current: Ref.get(session),
    requiredForCloud,
    requireAccount: Effect.gen(function* () {
      if (!requiredForCloud()) {
        const current = yield* Ref.get(session);
        return (
          current ?? {
            accountId: readExportedAccountId(),
            email: null,
            boundAt: DateTime.formatIso(yield* DateTime.now),
          }
        );
      }
      const current = yield* Ref.get(session);
      if (current === null) {
        return yield* fail("account_required", "Sign in to use cloud services on this server.");
      }
      return current;
    }),
  });
});

export const layer = Layer.effect(AccountSession, make);
