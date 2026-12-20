import {
  AcpRegistryDriver,
  type AcpRegistryDriverEnv,
} from "@t9.io/provider-acp-registry/server/driver";
import { AntigravityDriver, type AntigravityDriverEnv } from "./Drivers/AntigravityDriver.ts";
import { ClaudeDriver, type ClaudeDriverEnv } from "./Drivers/ClaudeDriver.ts";
import { CodexDriver, type CodexDriverEnv } from "./Drivers/CodexDriver.ts";
import { CursorDriver, type CursorDriverEnv } from "@t9.io/provider-cursor/server";
import { FxDriver, type FxDriverEnv } from "@t9.io/provider-fx/server";
import { OpenCodeDriver, type OpenCodeDriverEnv } from "@t9.io/provider-opencode/server/driver";
import { MuseDriver, type MuseDriverEnv } from "@t9.io/provider-muse/server/driver";
import { PiDriver, type PiDriverEnv } from "@t9.io/provider-pi/server/driver";
import type { AnyProviderDriver, ProviderUsageReaderEnv } from "@t9.io/provider-core/server/driver";
import { KiroDriver, type KiroDriverEnv } from "@t9.io/provider-kiro/server";
import {
  OpenRouterDriver,
  type OpenRouterDriverEnv,
} from "@t9.io/provider-openrouter/server/driver";

import { openRouterUsageReader } from "./Drivers/openRouterUsage.ts";

const OpenRouterUsageDriver = {
  ...OpenRouterDriver,
  usage: openRouterUsageReader,
};

export type BuiltInDriversEnv =
  | AcpRegistryDriverEnv
  | AntigravityDriverEnv
  | ClaudeDriverEnv
  | CodexDriverEnv
  | CursorDriverEnv
  | FxDriverEnv
  | KiroDriverEnv
  | OpenCodeDriverEnv
  | PiDriverEnv
  | MuseDriverEnv
  | OpenRouterDriverEnv;

export const BUILT_IN_DRIVERS: ReadonlyArray<AnyProviderDriver<BuiltInDriversEnv>> = [
  OpenRouterDriver,
  CodexDriver,
  ClaudeDriver,
  CursorDriver,
  FxDriver,
  OpenCodeDriver,
  AntigravityDriver,
  KiroDriver,
  PiDriver,
  MuseDriver,
  AcpRegistryDriver,
];

export type BuiltInUsageReadersEnv =
  | ProviderUsageReaderEnv<typeof ClaudeDriver>
  | ProviderUsageReaderEnv<typeof CodexDriver>
  | ProviderUsageReaderEnv<typeof OpenCodeDriver>
  | ProviderUsageReaderEnv<typeof AntigravityDriver>
  | ProviderUsageReaderEnv<typeof CursorDriver>
  | ProviderUsageReaderEnv<typeof PiDriver>
  | ProviderUsageReaderEnv<typeof MuseDriver>
  | ProviderUsageReaderEnv<typeof OpenRouterUsageDriver>;

/** Order matters: aggregation keeps the first duplicate record. */
export const BUILT_IN_USAGE_DRIVERS: ReadonlyArray<
  AnyProviderDriver<BuiltInDriversEnv, BuiltInUsageReadersEnv>
> = [
  ClaudeDriver,
  CodexDriver,
  OpenRouterUsageDriver,
  PiDriver,
  OpenCodeDriver,
  MuseDriver,
  AntigravityDriver,
  CursorDriver,
];
