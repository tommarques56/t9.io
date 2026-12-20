import { ServerConfig } from "../../config.ts";
import type { OpenRouterSettings } from "@t9.io/provider-openrouter/settings";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

import type { ProviderUsageReader, UsageRecord } from "@t9.io/provider-core/server/usage";

import { codexUsageFormat, type CodexScanState } from "./codexUsage.ts";

const OPENROUTER_CODEX_HOME = "codex-openrouter";

function asOpenRouter(records: readonly UsageRecord[]): readonly UsageRecord[] {
  return records.map((record) =>
    record.provider === "codex" ? { ...record, provider: "openrouter" } : record,
  );
}

export const openRouterUsageFormat = {
  ...codexUsageFormat,
  parseLine: (line: string, state: CodexScanState) =>
    asOpenRouter(codexUsageFormat.parseLine(line, state)),
  parseProjected: (projected: unknown, state: CodexScanState) =>
    asOpenRouter(codexUsageFormat.parseProjected(projected, state)),
};

/** OpenRouter text turns are Codex sessions in the isolated home, billed as token cost. */
export const openRouterUsageReader: ProviderUsageReader<
  OpenRouterSettings,
  Path.Path | ServerConfig
> = {
  kind: "transcripts",
  provider: "openrouter",
  format: openRouterUsageFormat,
  directories: Effect.fn("openRouterUsageReader.directories")(function* () {
    const path = yield* Path.Path;
    const config = yield* ServerConfig;
    const home = path.join(config.stateDir, OPENROUTER_CODEX_HOME);
    const sessionsDir = path.join(home, "sessions");
    return [
      {
        dir: sessionsDir,
        transcriptDirs: [sessionsDir, path.join(home, "archived_sessions")],
      },
    ];
  }),
};
