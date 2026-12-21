import { describe, expect, it } from "vite-plus/test";

import {
  mergeAccountSnapshot,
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
    expect(sanitizeAccountSnapshot(merged).cloudProjects).toHaveLength(2);
  });
});
