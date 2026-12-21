import { describe, expect, it } from "vite-plus/test";

import { filterHostedProviders, hostedModelsAllowed, isHostedT9Instance } from "./hostedModels.ts";

describe("hosted models gate", () => {
  it("hides T9 hosted models from guests and keeps personal providers", () => {
    expect(isHostedT9Instance("t9-hosted")).toBe(true);
    expect(hostedModelsAllowed(false)).toBe(false);
    expect(
      filterHostedProviders(
        [{ instanceId: "t9-hosted" }, { instanceId: "codex" }],
        false,
      ).map((entry) => entry.instanceId),
    ).toEqual(["codex"]);
  });
});
