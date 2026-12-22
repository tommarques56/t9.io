import { describe, expect, it } from "vite-plus/test";

import {
  liveSyncChannelName,
  parseLiveCommandPayload,
  parseLiveShellSnapshot,
  parseLiveThreadSnapshot,
  parseSyncMessageRow,
  parseSyncThreadRow,
  stripLiveSyncSecrets,
} from "./supabaseLiveSync.ts";

describe("supabase live sync", () => {
  it("keeps the private channel scoped to the signed-in user", () => {
    expect(liveSyncChannelName("user-1")).toBe("t9-live:user-1");
  });

  it("drops secrets and reads compact snapshots", () => {
    expect(stripLiveSyncSecrets({ title: "Hello", accessToken: "nope" })).toEqual({
      title: "Hello",
    });
    expect(
      parseLiveShellSnapshot({
        environmentId: "env-1",
        label: "Desk",
        threads: [{ id: "t1", projectId: "p1", title: "Fix sync", status: "running" }],
      }),
    ).toEqual({
      environmentId: "env-1",
      label: "Desk",
      threads: [
        {
          id: "t1",
          projectId: "p1",
          title: "Fix sync",
          status: "running",
          updatedAt: "",
          preview: null,
        },
      ],
    });
    expect(
      parseLiveThreadSnapshot({
        environmentId: "env-1",
        threadId: "t1",
        projectId: "p1",
        title: "Fix sync",
        messages: [{ id: "m1", role: "user", text: "Ship it", oauthSecret: "nope" }],
      })?.messages,
    ).toEqual([{ id: "m1", role: "user", text: "Ship it" }]);
    expect(parseLiveCommandPayload({ threadId: "t1", projectId: "p1", text: "  hi  " })).toEqual({
      threadId: "t1",
      projectId: "p1",
      text: "hi",
    });
  });

  it("reads account-owned thread and message rows", () => {
    expect(
      parseSyncThreadRow({
        thread_id: "t1",
        project_id: "cloud",
        title: "Fix sync",
        status: "idle",
        preview: "Hello",
        updated_at: "2026-12-21T00:00:00.000Z",
        accessToken: "nope",
      }),
    ).toEqual({
      threadId: "t1",
      projectId: "cloud",
      title: "Fix sync",
      status: "idle",
      preview: "Hello",
      updatedAt: "2026-12-21T00:00:00.000Z",
      connectionId: null,
      modelId: null,
    });
    expect(
      parseSyncMessageRow({
        message_id: "m1",
        thread_id: "t1",
        role: "user",
        text: "Ship it",
        created_at: "2026-12-21T00:00:00.000Z",
        oauthSecret: "nope",
      }),
    ).toEqual({
      messageId: "m1",
      threadId: "t1",
      role: "user",
      text: "Ship it",
      createdAt: "2026-12-21T00:00:00.000Z",
    });
  });
});
