import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { hasCloudPublicConfig, resolveCloudPublicConfig } from "./publicConfig.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("hasCloudPublicConfig", () => {
  it("uses desktop defaults only when the frontend has no Connect deployment", () => {
    const connectConfig = {
      supabaseUrl: "https://supabase.example.com",
      supabaseAnonKey: "anon-desktop",
      relayUrl: "https://relay.example.com",
    };
    vi.stubEnv("VITE_T9IO_SUPABASE_URL", "");
    vi.stubEnv("VITE_T9IO_SUPABASE_ANON_KEY", "");
    vi.stubEnv("VITE_T9IO_RELAY_URL", "");
    vi.stubGlobal("window", { desktopBridge: {} });
    expect(hasCloudPublicConfig()).toBe(false);

    vi.stubGlobal("window", { desktopBridge: { connectConfig } });
    expect(resolveCloudPublicConfig()).toMatchObject(connectConfig);
    expect(hasCloudPublicConfig()).toBe(true);

    vi.stubEnv("VITE_T9IO_RELAY_URL", "https://self-hosted.example.test");
    expect(hasCloudPublicConfig()).toBe(false);
    expect(resolveCloudPublicConfig().supabaseUrl).toBeNull();

    vi.stubEnv("VITE_T9IO_SUPABASE_URL", "https://self-hosted.supabase.test");
    vi.stubEnv("VITE_T9IO_SUPABASE_ANON_KEY", "anon-self-hosted");
    expect(resolveCloudPublicConfig()).toMatchObject({
      supabaseUrl: "https://self-hosted.supabase.test",
      supabaseAnonKey: "anon-self-hosted",
      relayUrl: "https://self-hosted.example.test",
    });
  });

  it("rejects an insecure relay URL", () => {
    vi.stubEnv("VITE_T9IO_SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("VITE_T9IO_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("VITE_T9IO_RELAY_URL", "http://relay.example.test");

    expect(hasCloudPublicConfig()).toBe(false);
  });

  it("allows local docker loopback URLs", () => {
    vi.stubEnv("VITE_T9IO_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("VITE_T9IO_SUPABASE_ANON_KEY", "anon-local");
    vi.stubEnv("VITE_T9IO_RELAY_URL", "http://127.0.0.1:8787");

    expect(hasCloudPublicConfig()).toBe(true);
  });
});
