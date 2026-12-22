import { describe, expect, it } from "vite-plus/test";

import { parseListedModels, protocolFor } from "./localModelApis.ts";
import { mergeAccountModels, parseAccountModelRow } from "./accountModels.ts";

describe("local model APIs", () => {
  it("reads Ollama tags and OpenAI model lists", () => {
    expect(parseListedModels({ models: [{ name: "llama3.2" }] })).toEqual([
      { id: "llama3.2", name: "llama3.2" },
    ]);
    expect(parseListedModels({ data: [{ id: "gpt-4.1", name: "GPT" }] })).toEqual([
      { id: "gpt-4.1", name: "GPT" },
    ]);
  });

  it("uses the Ollama native protocol unless the URL already ends in /v1", () => {
    expect(protocolFor("ollama", "http://127.0.0.1:11434")).toBe("ollama");
    expect(protocolFor("ollama", "http://127.0.0.1:11434/v1")).toBe("openai");
    expect(protocolFor("llamacpp", "http://127.0.0.1:8080/v1")).toBe("openai");
  });
});

describe("account models", () => {
  it("keeps the API key on the account row", () => {
    expect(
      parseAccountModelRow({
        connection_id: "c1",
        kind: "local",
        api: "ollama",
        label: "Ollama",
        base_url: "http://127.0.0.1:11434",
        api_key: "secret",
        models: [{ id: "llama3.2", name: "llama3.2" }],
        selected_model_id: "llama3.2",
        updated_at: "2026-12-21T00:00:00.000Z",
      }),
    ).toMatchObject({
      connectionId: "c1",
      apiKey: "secret",
      selectedModelId: "llama3.2",
    });
  });

  it("prefers the newer local connection when merging", () => {
    const remote = parseAccountModelRow({
      connection_id: "c1",
      kind: "byok",
      api: "openrouter",
      label: "OpenRouter",
      updated_at: "2026-12-20T00:00:00.000Z",
    });
    const local = parseAccountModelRow({
      connection_id: "c1",
      kind: "byok",
      api: "openrouter",
      label: "Mine",
      updated_at: "2026-12-21T00:00:00.000Z",
    });
    expect(remote).not.toBeNull();
    expect(local).not.toBeNull();
    expect(mergeAccountModels([local!], [remote!])[0]?.label).toBe("Mine");
  });
});
