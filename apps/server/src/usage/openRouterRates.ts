import type { ModelRate, RateTable, TokenRates } from "./usagePricing.ts";

function price(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function tokenRates(pricing: Record<string, unknown>): TokenRates | null {
  const input = price(pricing.prompt);
  const output = price(pricing.completion);
  if (input === null || output === null) return null;
  const cacheRead = price(pricing.input_cache_read);
  const cacheWrite = price(pricing.input_cache_write) ?? input;
  return {
    inputCostPerToken: input,
    outputCostPerToken: output,
    cacheReadCostPerToken: cacheRead,
    cacheCreationCostPerToken: cacheWrite,
    cacheCreation1hCostPerToken: cacheWrite,
  };
}

function modelRate(rates: TokenRates): ModelRate {
  return {
    ...rates,
    fast: null,
    ultrafast: null,
    contextTiers: [],
  };
}

/** OpenRouter publishes per-token prices on each catalog model. */
export function parseOpenRouterRateTable(document: unknown): RateTable {
  const table = new Map<string, ModelRate>();
  const data =
    document && typeof document === "object" && "data" in document && Array.isArray(document.data)
      ? document.data
      : [];
  for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id.trim().toLowerCase() : "";
    const pricing =
      record.pricing && typeof record.pricing === "object"
        ? (record.pricing as Record<string, unknown>)
        : null;
    if (!id || pricing === null) continue;
    const rates = tokenRates(pricing);
    if (rates === null) continue;
    table.set(id, modelRate(rates));
  }
  return table;
}

/** OpenRouter catalog prices win for the model ids its sessions record. */
export function mergeOpenRouterRates(base: RateTable, openRouter: RateTable): RateTable {
  if (openRouter.size === 0) return base;
  const merged = new Map(base);
  for (const [key, rate] of openRouter) merged.set(key, rate);
  return merged;
}
