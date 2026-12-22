import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as NodeCrypto from "node:crypto";

import * as BillingService from "./BillingService.ts";

const verifyStripeSignature = (payload: string, header: string | undefined, secret: string) => {
  if (!header) return false;
  const items = Object.fromEntries(
    header.split(",").map((part) => {
      const [key, ...rest] = part.split("=");
      return [key?.trim() ?? "", rest.join("=")];
    }),
  );
  const timestamp = items.t;
  const signature = items.v1;
  if (!timestamp || !signature) return false;
  const expected = NodeCrypto.createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
  try {
    return NodeCrypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
};

export const routeLayer = Layer.unwrap(
  Effect.gen(function* () {
    const billing = yield* BillingService.BillingService;
    return HttpRouter.add(
      "POST",
      "/billing/stripe-webhook",
      Effect.gen(function* () {
        const secret =
          process.env.T9_STRIPE_WEBHOOK_SECRET?.trim() || process.env.STRIPE_WEBHOOK_SECRET?.trim();
        if (!secret) {
          return HttpServerResponse.jsonUnsafe(
            { error: "stripe_webhook_unconfigured" },
            { status: 404 },
          );
        }
        const request = yield* HttpServerRequest.HttpServerRequest;
        const payload = yield* request.text;
        const signature = request.headers["stripe-signature"];
        if (!verifyStripeSignature(payload, signature, secret)) {
          return HttpServerResponse.jsonUnsafe({ error: "invalid_signature" }, { status: 400 });
        }
        const event = JSON.parse(payload) as {
          type?: string;
          data?: { object?: { metadata?: { plan?: string } } };
        };
        const plan = event.data?.object?.metadata?.plan;
        if (
          (event.type === "checkout.session.completed" ||
            event.type === "customer.subscription.updated") &&
          (plan === "free" || plan === "pro" || plan === "team")
        ) {
          yield* billing.setPlan(plan);
        }
        return HttpServerResponse.jsonUnsafe({ received: true });
      }),
    );
  }),
);
