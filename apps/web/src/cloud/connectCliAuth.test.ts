import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { connectCliAuthRoutesEnabled } from "./connectCliAuth";

describe("connectCliAuth", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("enables CLI auth routes when Supabase and relay public config are present", () => {
    vi.stubEnv("VITE_T9IO_SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("VITE_T9IO_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("VITE_T9IO_RELAY_URL", "https://relay.example.test");
    // The hosted app channel makes isHostedStaticApp() true without mocking the module.
    vi.stubEnv("VITE_HOSTED_APP_CHANNEL", "latest");
    expect(connectCliAuthRoutesEnabled()).toBe(true);
  });
});
