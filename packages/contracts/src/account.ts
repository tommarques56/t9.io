import * as Schema from "effect/Schema";

import { IsoDateTime, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const AccountProvider = Schema.Literal("supabase");
export type AccountProvider = typeof AccountProvider.Type;

export const AccountBindInput = Schema.Struct({
  accessToken: TrimmedNonEmptyString,
});
export type AccountBindInput = typeof AccountBindInput.Type;

export const AccountSession = Schema.Struct({
  accountId: TrimmedNonEmptyString,
  email: Schema.NullOr(TrimmedNonEmptyString),
  boundAt: IsoDateTime,
});
export type AccountSession = typeof AccountSession.Type;

export const AccountStatusResult = Schema.Struct({
  signedIn: Schema.Boolean,
  account: Schema.NullOr(AccountSession),
  requiredForCloud: Schema.Boolean,
});
export type AccountStatusResult = typeof AccountStatusResult.Type;

export class AccountError extends Schema.TaggedError<AccountError>()("AccountError", {
  failure: Schema.Literals([
    "not_configured",
    "invalid_token",
    "account_required",
    "quota_exceeded",
  ]),
  message: TrimmedNonEmptyString,
  cause: Schema.optional(Schema.Defect()),
}) {}
