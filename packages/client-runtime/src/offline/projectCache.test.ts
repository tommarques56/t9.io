import { describe, expect, it } from "vite-plus/test";

import {
  emptyOfflineProjectCache,
  mergeOfflineFile,
  queueOfflineMessage,
  resolveOfflineConflict,
  upsertOfflineFile,
} from "./projectCache.ts";

describe("offline project cache", () => {
  it("keeps dirty local files and offers a merge choice", () => {
    const local = {
      relativePath: "README.md",
      contents: "local",
      updatedAt: "2026-01-02T00:00:00.000Z",
      dirty: true,
    };
    const remote = {
      relativePath: "README.md",
      contents: "server",
      updatedAt: "2026-01-03T00:00:00.000Z",
      dirty: false,
    };
    expect(mergeOfflineFile(local, remote).status).toBe("conflict");
    expect(resolveOfflineConflict(local, remote, "merge").contents).toContain("local");
    const cache = upsertOfflineFile(emptyOfflineProjectCache("p1"), local);
    expect(
      queueOfflineMessage(cache, { threadId: "t1", text: "hi", queuedAt: local.updatedAt })
        .queuedMessages,
    ).toHaveLength(1);
  });
});
