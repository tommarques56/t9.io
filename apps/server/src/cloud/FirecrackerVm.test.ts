import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";

import * as AccountSession from "../account/AccountSession.ts";
import * as BillingService from "../billing/BillingService.ts";
import * as ServerConfig from "../config.ts";
import * as FirecrackerVm from "./FirecrackerVm.ts";

const layer = FirecrackerVm.layer.pipe(
  Layer.provideMerge(AccountSession.layer),
  Layer.provideMerge(BillingService.layer),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "firecracker-vm-test-" })),
  Layer.provideMerge(NodeServices.layer),
  Layer.provideMerge(NodeCrypto.layer),
);

it.layer(layer)("FirecrackerVm", (it) => {
  it.effect("refuses to start without KVM instead of falling back to Docker", () =>
    Effect.gen(function* () {
      process.env.T9_SUPABASE_URL = "";
      const vms = yield* FirecrackerVm.FirecrackerVm;
      const error = yield* vms.start({ repository: "t9/demo" }).pipe(Effect.flip);
      assert.isTrue(
        error.failure === "kvm_unavailable" || error.failure === "firecracker_unavailable",
      );
    }),
  );
});
