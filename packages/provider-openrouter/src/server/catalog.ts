import type { ServerProviderModel, ServerProviderSubProvider } from "@t9.io/contracts";
import { createModelCapabilities } from "@t9.io/shared/model";

import { OPENROUTER_API_ORIGIN, OPENROUTER_DEFAULT_MODEL } from "./constants.ts";

export type OpenRouterModality =
  | "text"
  | "image"
  | "speech"
  | "video"
  | "audio"
  | "transcription"
  | "embeddings"
  | "rerank"
  | "decisions";

export interface OpenRouterCatalogModel {
  readonly id: string;
  readonly name: string;
  readonly outputModalities: ReadonlyArray<string>;
  readonly inputModalities: ReadonlyArray<string>;
  readonly voices: ReadonlyArray<string>;
  readonly group: string;
  readonly route: OpenRouterModality;
}

export interface OpenRouterCatalog {
  readonly models: ReadonlyArray<OpenRouterCatalogModel>;
  readonly pickerModels: ReadonlyArray<ServerProviderModel>;
  readonly subProviders: ReadonlyArray<ServerProviderSubProvider>;
}

const GROUP_ORDER = [
  "Text",
  "Image",
  "Speech",
  "Video",
  "Audio",
  "Transcription",
  "Embeddings",
  "Rerank",
  "Decisions",
] as const;

const EMPTY_CAPABILITIES = createModelCapabilities({ optionDescriptors: [] });

const asStringArray = (value: unknown): ReadonlyArray<string> =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

const modalityList = (value: unknown): ReadonlyArray<string> => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry === "string") return [entry];
    if (entry && typeof entry === "object" && "type" in entry && typeof entry.type === "string") {
      return [entry.type];
    }
    return [];
  });
};

export function classifyOpenRouterModel(outputModalities: ReadonlyArray<string>): {
  readonly group: string;
  readonly route: OpenRouterModality;
} {
  const outputs = new Set(outputModalities);
  if (outputs.has("speech") && !outputs.has("text")) return { group: "Speech", route: "speech" };
  if (outputs.has("image") && !outputs.has("text")) return { group: "Image", route: "image" };
  if (outputs.has("video") && !outputs.has("text")) return { group: "Video", route: "video" };
  if (outputs.has("transcription")) return { group: "Transcription", route: "transcription" };
  if (outputs.has("embeddings")) return { group: "Embeddings", route: "embeddings" };
  if (outputs.has("rerank")) return { group: "Rerank", route: "rerank" };
  if (outputs.has("decisions")) return { group: "Decisions", route: "decisions" };
  if (outputs.has("audio") && !outputs.has("text")) return { group: "Audio", route: "audio" };
  if (outputs.has("image")) return { group: "Image", route: "text" };
  if (outputs.has("video")) return { group: "Video", route: "text" };
  if (outputs.has("audio")) return { group: "Audio", route: "text" };
  return { group: "Text", route: "text" };
}

function voicesFromModel(model: Record<string, unknown>): ReadonlyArray<string> {
  const supported = model.supported_voices;
  if (Array.isArray(supported)) {
    return supported.filter((entry): entry is string => typeof entry === "string");
  }
  const architecture = model.architecture;
  if (architecture && typeof architecture === "object" && "output_modalities" in architecture) {
    // speech catalog uses typed output descriptors
  }
  const outputs = model.output_modalities;
  if (Array.isArray(outputs)) {
    for (const entry of outputs) {
      if (!entry || typeof entry !== "object") continue;
      const params = (entry as { supported_parameters?: { voice?: { values?: unknown } } })
        .supported_parameters;
      const values = params?.voice?.values;
      if (Array.isArray(values)) {
        return values.filter((value): value is string => typeof value === "string");
      }
    }
  }
  return [];
}

export function parseOpenRouterCatalog(payload: unknown): OpenRouterCatalog {
  const data =
    payload && typeof payload === "object" && "data" in payload && Array.isArray(payload.data)
      ? payload.data
      : [];
  const models: OpenRouterCatalogModel[] = [];
  const seen = new Set<string>();
  for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id.trim() : "";
    const name = typeof record.name === "string" && record.name.trim() ? record.name.trim() : id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const architecture =
      record.architecture && typeof record.architecture === "object"
        ? (record.architecture as Record<string, unknown>)
        : {};
    const outputModalities = modalityList(
      architecture.output_modalities ?? record.output_modalities,
    );
    const inputModalities = modalityList(architecture.input_modalities ?? record.input_modalities);
    const classified = classifyOpenRouterModel(outputModalities);
    models.push({
      id,
      name,
      outputModalities,
      inputModalities,
      voices: voicesFromModel(record),
      group: classified.group,
      route: classified.route,
    });
  }
  models.sort((left, right) => {
    const group =
      GROUP_ORDER.indexOf(left.group as (typeof GROUP_ORDER)[number]) -
      GROUP_ORDER.indexOf(right.group as (typeof GROUP_ORDER)[number]);
    return group !== 0 ? group : left.name.localeCompare(right.name);
  });
  const defaultId =
    models.find((model) => model.id === OPENROUTER_DEFAULT_MODEL)?.id ??
    models.find((model) => model.route === "text")?.id ??
    models[0]?.id;
  const pickerModels: ServerProviderModel[] = models.map((model) => ({
    slug: model.id,
    name: model.name,
    subProvider: model.group,
    isCustom: false,
    ...(model.id === defaultId ? { isDefault: true } : {}),
    supportsAudioInput: model.inputModalities.includes("audio"),
    capabilities: EMPTY_CAPABILITIES,
  }));
  const present = new Set(models.map((model) => model.group));
  const subProviders = GROUP_ORDER.filter((group) => present.has(group)).map((name) => ({ name }));
  return { models, pickerModels, subProviders };
}

export async function fetchOpenRouterCatalog(
  fetchImpl: typeof fetch = fetch,
): Promise<OpenRouterCatalog> {
  const response = await fetchImpl(`${OPENROUTER_API_ORIGIN}/api/v1/models?output_modalities=all`);
  if (!response.ok) {
    throw new Error(`OpenRouter catalog request failed (${response.status}).`);
  }
  return parseOpenRouterCatalog(await response.json());
}

export function findCatalogModel(
  catalog: OpenRouterCatalog,
  slug: string,
): OpenRouterCatalogModel | undefined {
  return catalog.models.find((model) => model.id === slug);
}
