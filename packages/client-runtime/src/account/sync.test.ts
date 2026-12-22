import { describe, expect, it } from "vite-plus/test";

import {
  mergeAccountSnapshot,
  mergeLinkedEnvironments,
  missingAccountEnvironments,
  preferredPublishedEndpoint,
  publishEndpointCandidates,
  sanitizeAccountSnapshot,
  stripForbiddenSyncFields,
} from "./sync.ts";

describe("account sync", () => {
  it("drops secrets and merges remote then local", () => {
    expect(
      stripForbiddenSyncFields({
        theme: "dark",
        apiKey: "nope",
        nested: { oauthSecret: "nope", locale: "fr" },
      }),
    ).toEqual({ theme: "dark", nested: { locale: "fr" } });

    const merged = mergeAccountSnapshot(
      {
        settings: { theme: "light" },
        preferences: { ui: "local" },
        linkedEnvironments: [{ environmentId: "lan", label: "Desk", endpoint: "http://10.0.0.2" }],
        cloudProjects: [
          { projectId: "p1", title: "Local", storage: "cloud", workspaceRoot: "/cloud/p1" },
        ],
      },
      {
        settings: { theme: "dark", apiKey: "secret" },
        preferences: { ui: "remote", locale: "fr" },
        linkedEnvironments: [
          { environmentId: "relay", label: "Cloud", endpoint: "https://relay.example" },
        ],
        cloudProjects: [
          { projectId: "p2", title: "Remote", storage: "dropbox", workspaceRoot: "/drive/p2" },
        ],
      },
    );

    expect(merged.settings).toEqual({ theme: "light" });
    expect(merged.preferences).toEqual({ ui: "local", locale: "fr" });
    expect(merged.linkedEnvironments.map((entry) => entry.environmentId).sort()).toEqual([
      "lan",
      "relay",
    ]);
    expect(merged.linkedEnvironments.find((entry) => entry.environmentId === "lan")?.endpoint).toBe(
      "http://10.0.0.2",
    );
    expect(
      mergeLinkedEnvironments(
        [{ environmentId: "desk", label: "Desk", endpoint: null }],
        [{ environmentId: "desk", label: "Desk", endpoint: "http://10.0.0.2" }],
      )[0]?.endpoint,
    ).toBe("http://10.0.0.2");
    expect(sanitizeAccountSnapshot(merged).cloudProjects).toHaveLength(2);
  });

  it("lists unregistered account machines and prefers a reachable published URL", () => {
    expect(
      missingAccountEnvironments(
        [
          { environmentId: "desk", label: "Desk", endpoint: null },
          { environmentId: "laptop", label: "Laptop", endpoint: "http://10.0.0.2" },
        ],
        ["desk"],
      ).map((entry) => entry.environmentId),
    ).toEqual(["laptop"]);
    expect(
      preferredPublishedEndpoint(
        [
          {
            httpBaseUrl: "http://127.0.0.1:3773",
            reachability: "loopback",
            status: "available",
          },
          { httpBaseUrl: "http://192.168.1.8:3773", reachability: "lan", status: "available" },
        ],
        "http://127.0.0.1:3773",
      ),
    ).toBe("http://192.168.1.8:3773");
    expect(
      publishEndpointCandidates(
        [
          {
            httpBaseUrl: "http://127.0.0.1:3773",
            reachability: "loopback",
            status: "available",
          },
          { httpBaseUrl: "http://192.168.1.8:3773", reachability: "lan", status: "available" },
        ],
        ["http://127.0.0.1:3773"],
      )[0],
    ).toBe("http://192.168.1.8:3773");
    expect(
      mergeLinkedEnvironments(
        [{ environmentId: "desk", label: "Desk", endpoint: "http://127.0.0.1:3773" }],
        [{ environmentId: "desk", label: "Desk", endpoint: "http://192.168.1.8:3773" }],
      )[0]?.endpoint,
    ).toBe("http://192.168.1.8:3773");
  });
});
