import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeCrypto from "node:crypto";

import * as AccountSession from "../account/AccountSession.ts";
import * as BillingService from "./BillingService.ts";

const sign = (payload: Record<string, unknown>, secret: string) => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = NodeCrypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
};

const layer = BillingService.layer.pipe(Layer.provideMerge(AccountSession.layer));

it.layer(layer)("BillingService", (it) => {
  it.effect("refuses usage past the plan quota", () =>
    Effect.gen(function* () {
      process.env.T9_SUPABASE_URL = "http://127.0.0.1:8000";
      process.env.T9_SUPABASE_JWT_SECRET = "test-secret";
      const accounts = yield* AccountSession.AccountSession;
      yield* accounts.bind(
        sign(
          { sub: "user-1", exp: Math.floor(Date.now() / 1000) + 3600 },
          "test-secret",
        ),
      );
      const billing = yield* BillingService.BillingService;
      yield* billing.setPlan("free");
      const error = yield* billing.consume("microvm_minutes", 31).pipe(Effect.flip);
      assert.strictEqual(error.failure, "quota_exceeded");
    }),
  );
});
