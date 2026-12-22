import * as Schema from "effect/Schema";

import { IsoDateTime, NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const BillingPlanId = Schema.Literals(["free", "pro", "team"]);
export type BillingPlanId = typeof BillingPlanId.Type;

export const BillingMeter = Schema.Literals([
  "hosted_model_tokens",
  "cloud_storage_bytes",
  "tunnel_minutes",
  "microvm_minutes",
  "account_sync",
]);
export type BillingMeter = typeof BillingMeter.Type;

export const BillingUsage = Schema.Struct({
  meter: BillingMeter,
  used: NonNegativeInt,
  limit: NonNegativeInt,
});
export type BillingUsage = typeof BillingUsage.Type;

export const BillingStatusResult = Schema.Struct({
  plan: BillingPlanId,
  periodEndsAt: Schema.NullOr(IsoDateTime),
  usage: Schema.Array(BillingUsage),
  checkoutUrl: Schema.NullOr(TrimmedNonEmptyString),
});
export type BillingStatusResult = typeof BillingStatusResult.Type;

export const BillingCheckoutInput = Schema.Struct({
  plan: BillingPlanId,
});
export type BillingCheckoutInput = typeof BillingCheckoutInput.Type;

export const BillingCheckoutResult = Schema.Struct({
  url: TrimmedNonEmptyString,
});
export type BillingCheckoutResult = typeof BillingCheckoutResult.Type;

export class BillingError extends Schema.TaggedError<BillingError>()("BillingError", {
  failure: Schema.Literals([
    "account_required",
    "quota_exceeded",
    "not_configured",
    "checkout_failed",
  ]),
  meter: Schema.optional(BillingMeter),
  message: TrimmedNonEmptyString,
  cause: Schema.optional(Schema.Defect()),
}) {}
