import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_SELF_HOSTED_RELAY_URL,
  preferLanThenTunnel,
  resolveSelfHostedRelayUrl,
} from "./selfHosted.ts";

describe("self-hosted tunnel discovery", () => {
  it("defaults to the docker relay and prefers LAN", () => {
    expect(resolveSelfHostedRelayUrl(null)).toBe(DEFAULT_SELF_HOSTED_RELAY_URL);
    expect(resolveSelfHostedRelayUrl("https://relay.example/")).toBe("https://relay.example");
    expect(preferLanThenTunnel([{ lan: false }, { lan: true }]).map((entry) => entry.lan)).toEqual([
      true,
      false,
    ]);
  });
});
