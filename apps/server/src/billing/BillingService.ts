import {
  BillingError,
  type BillingCheckoutInput,
  type BillingMeter,
  type BillingPlanId,
  type BillingStatusResult,
} from "@t9.io/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";

import * as AccountSession from "../account/AccountSession.ts";

const PLAN_LIMITS: Record<BillingPlanId, Record<BillingMeter, number>> = {
  free: {
    hosted_model_tokens: 50_000,
    cloud_storage_bytes: 1 * 1024 * 1024 * 1024,
    tunnel_minutes: 1_000,
    microvm_minutes: 30,
    account_sync: 1,
  },
  pro: {
    hosted_model_tokens: 2_000_000,
    cloud_storage_bytes: 20 * 1024 * 1024 * 1024,
    tunnel_minutes: 20_000,
    microvm_minutes: 1_200,
    account_sync: 1,
  },
  team: {
    hosted_model_tokens: 10_000_000,
    cloud_storage_bytes: 100 * 1024 * 1024 * 1024,
    tunnel_minutes: 80_000,
    microvm_minutes: 6_000,
    account_sync: 1,
  },
};

export class BillingService extends Context.Service<
  BillingService,
  {
    readonly status: Effect.Effect<BillingStatusResult, BillingError>;
    readonly checkout: (
      input: BillingCheckoutInput,
    ) => Effect.Effect<{ url: string }, BillingError>;
    readonly consume: (meter: BillingMeter, amount: number) => Effect.Effect<void, BillingError>;
    readonly setPlan: (plan: BillingPlanId) => Effect.Effect<void>;
  }
>()("t9/billing/BillingService") {}

const fail = (failure: BillingError["failure"], message: string, meter?: BillingMeter) =>
  new BillingError({
    failure,
    message,
    ...(meter === undefined ? {} : { meter }),
  });

const make = Effect.gen(function* () {
  const accounts = yield* AccountSession.AccountSession;
  const plan = yield* Ref.make<BillingPlanId>(
    (process.env.T9_BILLING_PLAN?.trim() as BillingPlanId | undefined) ?? "pro",
  );
  const usage = yield* Ref.make<Record<BillingMeter, number>>({
    hosted_model_tokens: 0,
    cloud_storage_bytes: 0,
    tunnel_minutes: 0,
    microvm_minutes: 0,
    account_sync: 0,
  });

  const snapshot = Effect.gen(function* () {
    const currentPlan = yield* Ref.get(plan);
    const currentUsage = yield* Ref.get(usage);
    const limits = PLAN_LIMITS[currentPlan];
    return {
      plan: currentPlan,
      periodEndsAt: null,
      checkoutUrl: process.env.T9_STRIPE_CHECKOUT_URL?.trim() || null,
      usage: (Object.keys(limits) as BillingMeter[]).map((meter) => ({
        meter,
        used: currentUsage[meter],
        limit: limits[meter],
      })),
    } satisfies BillingStatusResult;
  });

  return BillingService.of({
    status: snapshot,
    setPlan: (next) => Ref.set(plan, next),
    checkout: Effect.fn("BillingService.checkout")(function* (input) {
      yield* accounts.requireAccount.pipe(
        Effect.mapError((cause) => fail("account_required", cause.message)),
      );
      const base = process.env.T9_STRIPE_CHECKOUT_URL?.trim();
      if (!base) {
        yield* Ref.set(plan, input.plan);
        return { url: `t9://billing/${input.plan}` };
      }
      return { url: `${base}${base.includes("?") ? "&" : "?"}plan=${input.plan}` };
    }),
    consume: Effect.fn("BillingService.consume")(function* (meter, amount) {
      if (!accounts.requiredForCloud()) return;
      yield* accounts.requireAccount.pipe(
        Effect.mapError((cause) => fail("account_required", cause.message, meter)),
      );
      const currentPlan = yield* Ref.get(plan);
      const currentUsage = yield* Ref.get(usage);
      const next = currentUsage[meter] + amount;
      if (next > PLAN_LIMITS[currentPlan][meter]) {
        return yield* fail(
          "quota_exceeded",
          `The ${meter} quota for this plan is exhausted.`,
          meter,
        );
      }
      yield* Ref.set(usage, { ...currentUsage, [meter]: next });
    }),
  });
});

export const layer = Layer.effect(BillingService, make).pipe(Layer.provide(AccountSession.layer));
