import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as NodeCrypto from "node:crypto";

import * as AccountSession from "./AccountSession.ts";

const sign = (payload: Record<string, unknown>, secret: string) => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = NodeCrypto.createHmac("sha256", secret)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${sig}`;
};

it.layer(AccountSession.layer)("AccountSession", (it) => {
  it.effect("binds a verified Supabase-style token", () =>
    Effect.gen(function* () {
      process.env.T9_SUPABASE_URL = "http://127.0.0.1:8000";
      process.env.T9_SUPABASE_JWT_SECRET = "test-secret";
      const accounts = yield* AccountSession.AccountSession;
      const token = sign(
        { sub: "user-1", email: "a@example.test", exp: Math.floor(Date.now() / 1000) + 3600 },
        "test-secret",
      );
      const bound = yield* accounts.bind(token);
      assert.strictEqual(bound.accountId, "user-1");
      const required = yield* accounts.requireAccount;
      assert.strictEqual(required.accountId, "user-1");
    }),
  );
});
