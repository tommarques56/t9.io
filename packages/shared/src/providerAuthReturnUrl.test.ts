import { describe, expect, it } from "vite-plus/test";
import { providerAuthReturnUrl } from "./providerAuthReturnUrl.ts";

describe("provider auth return destinations", () => {
  it.each(["t9io"])("returns to %s Welcome and the selected settings instance", (scheme) => {
    expect(providerAuthReturnUrl(`${scheme}://app/welcome?code=secret#agents:machine-id`)).toBe(
      `${scheme}://app/welcome#agents:machine-id`,
    );
    expect(
      providerAuthReturnUrl(`${scheme}://app/settings/providers?instanceId=work&code=secret`),
    ).toBe(`${scheme}://app/settings/providers?instanceId=work`);
  });
  it.each(["https://app.t9.io", "https://nightly.app.t9.io", "http://192.168.1.20:5733"])(
    "returns to the hosted or local web app at %s",
    (origin) => {
      expect(providerAuthReturnUrl(`${origin}/settings/providers?instanceId=work&code=secret`)).toBe(
        `${origin}/settings/providers?instanceId=work`,
      );
    },
  );
  it("returns to the mobile provider accounts screen", () => {
    expect(providerAuthReturnUrl("t9io-dev://settings/provider-accounts?code=secret")).toBe(
      "t9io-dev://settings/provider-accounts",
    );
  });
  it.each([
    "t9io://attacker/welcome",
    "t9io://app/welcome/../evil",
    "https://attacker.example/welcome",
  ])("rejects %s", (url) => expect(providerAuthReturnUrl(url)).toBeUndefined());
});
