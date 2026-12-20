import { describe, expect, it } from "vite-plus/test";

import {
  T9_MCP_TOOL_NAMES,
  resolveT9McpSummaryAction,
  resolveT9McpToolPresentation,
} from "./t9McpToolPresentation.ts";

describe("resolveT9McpToolPresentation", () => {
  it("recognizes every T9 tool across provider prefixes and completion suffixes", () => {
    for (const tool of T9_MCP_TOOL_NAMES) {
      const presentation = resolveT9McpToolPresentation(tool);
      for (const prefix of [
        "mcp__t9io__",
        "mcp__t9_code__",
        "mcp__t9io__",
        "T9-code.",
        "t9io.",
        "t9io-direct.",
        "mcp__t9_code_direct__",
        "t9_code/",
        "t9io:",
        "mcp_t9io_",
        "T9.io ",
        "t9io · ",
      ]) {
        expect(resolveT9McpToolPresentation(`${prefix}${tool} completed`), tool).toEqual(
          presentation,
        );
      }
      expect(resolveT9McpToolPresentation(`mcp__another-server__${tool}`), tool).toBeNull();
    }
  });
});

describe("resolveT9McpSummaryAction", () => {
  it("summarizes an action tool by the action each call ran", () => {
    expect(resolveT9McpSummaryAction("mcp__t9io__t9_queue", { action: "list" })).toBe("queue-list");
    expect(resolveT9McpSummaryAction("t9_queue", { action: "edit" })).toBe("queue-edit");
    expect(resolveT9McpSummaryAction("t9_thread_transfer", { action: "status" })).toBe(
      "thread-transfers",
    );
    expect(resolveT9McpSummaryAction("t9_thread_configure", {})).toBe("thread-configuration");
    expect(resolveT9McpSummaryAction("schedule_task", { scheduledTaskId: "task-1" })).toBe(
      "schedule-update",
    );
    expect(resolveT9McpSummaryAction("delegate_task", { task: "x" })).toBe("delegate");
  });
});
