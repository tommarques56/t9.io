// oxlint-disable-next-line effecttsgo/node-builtin-import -- attachment ids and files are written synchronously beside the chat store
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type {
  ChatAttachment,
  ModelSelection,
  OrchestrationV2ConversationMessage,
  OrchestrationV2ProviderSession,
  OrchestrationV2ProviderThread,
  OrchestrationV2ProviderTurn,
} from "@t9.io/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import type * as Scope from "effect/Scope";

import * as IdAllocator from "@t9.io/provider-core/server/IdAllocator";
import * as ProviderHost from "@t9.io/provider-core/server/ProviderHost";
import {
  ProviderAdapter,
  ProviderAdapterProtocolError,
  type ProviderAdapterError,
  type ProviderAdapterEvent,
  type ProviderAdapterSessionRuntime,
} from "@t9.io/provider-core/server/ProviderAdapter";
import { makeProviderFailure } from "@t9.io/provider-core/server/failure";
import { turnScopedSelectionTransition } from "@t9.io/provider-core/server/selectionTransition";

import {
  findCatalogModel,
  type OpenRouterCatalog,
  type OpenRouterCatalogModel,
} from "./catalog.ts";
import {
  OPENROUTER_API_ORIGIN,
  OPENROUTER_DEFAULT_MODEL,
  OPENROUTER_DRIVER_KIND,
  OpenRouterProviderCapabilities,
} from "./constants.ts";
import { runCodexOpenRouterTurn } from "./codexAgent.ts";

export interface OpenRouterAdapterOptions {
  readonly instanceId: ProviderAdapter["Service"]["instanceId"];
  readonly apiKey: string;
  readonly catalog: () => Promise<OpenRouterCatalog>;
}

interface ThreadState {
  thread: OrchestrationV2ProviderThread;
  messages: OrchestrationV2ConversationMessage[];
}

interface ActiveTurn {
  readonly providerTurn: OrchestrationV2ProviderTurn;
  readonly abort: AbortController;
  interrupted: boolean;
  finished: boolean;
  turnInput?: Parameters<ProviderAdapterSessionRuntime["startTurn"]>[0];
}

const nativeRef = (nativeId: string) => ({
  driver: OPENROUTER_DRIVER_KIND,
  nativeId,
  strength: "strong" as const,
});

const protocolError = (detail: string, cause?: unknown) =>
  new ProviderAdapterProtocolError({
    driver: OPENROUTER_DRIVER_KIND,
    detail,
    ...(cause === undefined ? {} : { cause }),
  });

function authHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "https://t9.io",
    "X-Title": "T9.io",
  };
}

async function readError(response: Response): Promise<string> {
  const text = await Promise.race([
    response.text(),
    new Promise<string>((resolve) => {
      setTimeout(() => resolve(""), 4000);
    }),
  ]);
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    if (typeof parsed.error === "string") return parsed.error;
    if (parsed.error?.message) return parsed.error.message;
  } catch {
    // Use the raw body when OpenRouter does not return JSON.
  }
  const detail = text.trim() || `OpenRouter request failed (${response.status}).`;
  if (response.status === 402) {
    return `OpenRouter credits are exhausted or this model requires payment. ${detail}`;
  }
  return detail;
}

function requestSignal(signal: AbortSignal, timeoutMs = 60000): AbortSignal {
  return AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
}

function messageText(
  message:
    | {
        content?: string | Array<{ text?: string }>;
        reasoning?: string;
      }
    | undefined,
): string {
  const content = message?.content;
  if (typeof content === "string" && content.trim()) return content;
  if (Array.isArray(content)) {
    const joined = content.map((part) => part.text ?? "").join("");
    if (joined.trim()) return joined;
  }
  return typeof message?.reasoning === "string" ? message.reasoning : "";
}

function attachmentSegment(threadId: string): string {
  const segment = threadId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/gi, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 80)
    .replace(/[-_]+$/g, "");
  return segment || "thread";
}

function imageExtension(mimeType: string): string {
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return ".jpg";
  if (mimeType.includes("webp")) return ".webp";
  if (mimeType.includes("gif")) return ".gif";
  return ".png";
}

function writeAttachmentFile(
  attachmentsDir: string,
  threadId: string,
  bytes: Uint8Array,
  extension: string,
): string {
  const id = `${attachmentSegment(threadId)}-${NodeCrypto.randomUUID()}`;
  NodeFS.mkdirSync(attachmentsDir, { recursive: true });
  NodeFS.writeFileSync(NodePath.join(attachmentsDir, `${id}${extension}`), bytes);
  return id;
}

function decodeDataUrl(dataUrl: string): { mimeType: string; bytes: Uint8Array } | undefined {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl);
  if (!match?.[1] || !match[2]) return undefined;
  return { mimeType: match[1], bytes: Uint8Array.from(Buffer.from(match[2], "base64")) };
}

async function downloadBytes(url: string, apiKey: string): Promise<Uint8Array> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
  if (!response.ok) throw new Error(await readError(response));
  return new Uint8Array(await response.arrayBuffer());
}

function userContent(
  text: string,
  attachments: ReadonlyArray<ChatAttachment>,
  resolvePath: (attachment: ChatAttachment) => string | null,
): unknown {
  const images = attachments.filter(
    (attachment) => attachment.type === "image" || attachment.mimeType.startsWith("image/"),
  );
  if (images.length === 0) return text;
  const parts: Array<Record<string, unknown>> = [];
  if (text.trim()) parts.push({ type: "text", text });
  for (const image of images) {
    const path = resolvePath(image);
    if (!path || !NodeFS.existsSync(path)) continue;
    const bytes = NodeFS.readFileSync(path);
    parts.push({
      type: "image_url",
      image_url: { url: `data:${image.mimeType};base64,${bytes.toString("base64")}` },
    });
  }
  return parts.length > 0 ? parts : text;
}

async function streamChat(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly messages: ReadonlyArray<{ role: string; content: unknown }>;
  readonly signal: AbortSignal;
  readonly onDelta?: (text: string) => void;
}): Promise<string> {
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/chat/completions`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({
      model: input.model,
      messages: input.messages,
      stream: true,
    }),
    signal: input.signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  if (!response.body) throw new Error("OpenRouter returned an empty chat stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let parsed: {
        choices?: Array<{
          delta?: { content?: string | Array<{ text?: string }>; reasoning?: string };
        }>;
      };
      try {
        parsed = JSON.parse(data) as typeof parsed;
      } catch {
        continue;
      }
      const deltaPayload = parsed.choices?.[0]?.delta;
      const content = deltaPayload?.content;
      const delta =
        typeof content === "string"
          ? content
          : Array.isArray(content)
            ? content.map((part) => part.text ?? "").join("")
            : typeof deltaPayload?.reasoning === "string"
              ? deltaPayload.reasoning
              : "";
      if (!delta) continue;
      text += delta;
      input.onDelta?.(text);
    }
  }
  return text;
}

async function completeChat(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly messages: ReadonlyArray<{ role: string; content: unknown }>;
  readonly signal: AbortSignal;
}): Promise<string> {
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/chat/completions`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({
      model: input.model,
      messages: input.messages,
      stream: false,
    }),
    signal: requestSignal(input.signal),
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as {
    choices?: Array<{
      message?: { content?: string | Array<{ text?: string }>; reasoning?: string };
    }>;
  };
  return messageText(payload.choices?.[0]?.message);
}

async function generateImage(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly prompt: string;
  readonly signal: AbortSignal;
}): Promise<{ mimeType: string; bytes: Uint8Array }> {
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/images`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({
      model: input.model,
      prompt: input.prompt,
      response_format: "b64_json",
    }),
    signal: input.signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as {
    data?: Array<{ b64_json?: string; url?: string; media_type?: string }>;
  };
  const first = payload.data?.[0];
  if (first?.b64_json) {
    return {
      mimeType: first.media_type ?? "image/png",
      bytes: Uint8Array.from(Buffer.from(first.b64_json, "base64")),
    };
  }
  if (first?.url) {
    if (first.url.startsWith("data:")) {
      const decoded = decodeDataUrl(first.url);
      if (decoded) return decoded;
    }
    return {
      mimeType: first.media_type ?? "image/png",
      bytes: await downloadBytes(first.url, input.apiKey),
    };
  }
  throw new Error("OpenRouter returned no image.");
}

async function generateSpeech(input: {
  readonly apiKey: string;
  readonly model: OpenRouterCatalogModel;
  readonly text: string;
  readonly signal: AbortSignal;
}): Promise<Uint8Array> {
  const voice = input.model.voices[0];
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/audio/speech`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({
      model: input.model.id,
      input: input.text,
      ...(voice ? { voice } : {}),
      response_format: "mp3",
    }),
    signal: input.signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  return new Uint8Array(await response.arrayBuffer());
}

async function generateVideo(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly prompt: string;
  readonly signal: AbortSignal;
}): Promise<Uint8Array> {
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/videos`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({ model: input.model, prompt: input.prompt }),
    signal: input.signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  const submitted = (await response.json()) as {
    id?: string;
    polling_url?: string;
    status?: string;
  };
  const pollingUrl =
    submitted.polling_url ??
    (submitted.id ? `${OPENROUTER_API_ORIGIN}/api/v1/videos/${submitted.id}` : undefined);
  if (!pollingUrl) throw new Error("OpenRouter did not return a video job.");
  for (let attempt = 0; attempt < 90; attempt++) {
    if (input.signal.aborted) throw new Error("Video generation was interrupted.");
    await new Promise((resolve) => setTimeout(resolve, 4000));
    const poll = await fetch(pollingUrl, {
      headers: { Authorization: `Bearer ${input.apiKey}` },
      signal: input.signal,
    });
    if (!poll.ok) throw new Error(await readError(poll));
    const status = (await poll.json()) as {
      status?: string;
      unsigned_urls?: string[];
      error?: string;
    };
    if (status.status === "completed") {
      const url = status.unsigned_urls?.[0];
      if (!url) throw new Error("OpenRouter completed the video without a download URL.");
      return downloadBytes(url, input.apiKey);
    }
    if (
      status.status === "failed" ||
      status.status === "cancelled" ||
      status.status === "expired"
    ) {
      throw new Error(status.error ?? `Video generation ${status.status}.`);
    }
  }
  throw new Error("Video generation timed out.");
}

async function transcribeAudio(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly attachments: ReadonlyArray<ChatAttachment>;
  readonly resolvePath: (attachment: ChatAttachment) => string | null;
  readonly signal: AbortSignal;
}): Promise<string> {
  const audio = input.attachments.find((attachment) => attachment.mimeType.startsWith("audio/"));
  if (!audio) throw new Error("Attach an audio file to use a transcription model.");
  const path = input.resolvePath(audio);
  if (!path) throw new Error("The audio attachment could not be read.");
  const bytes = NodeFS.readFileSync(path);
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/audio/transcriptions`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({
      model: input.model,
      input_audio: {
        data: bytes.toString("base64"),
        format: audio.mimeType.split("/")[1] ?? "wav",
      },
    }),
    signal: input.signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as { text?: string };
  return payload.text?.trim() || "The transcription model returned no text.";
}

async function embedText(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly text: string;
  readonly signal: AbortSignal;
}): Promise<string> {
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/embeddings`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({ model: input.model, input: input.text }),
    signal: input.signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
  const embedding = payload.data?.[0]?.embedding ?? [];
  const preview = embedding
    .slice(0, 8)
    .map((value) => value.toFixed(5))
    .join(", ");
  return `Embedding dimensions: ${embedding.length}${preview ? `\nPreview: ${preview}` : ""}`;
}

async function rerankText(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly text: string;
  readonly signal: AbortSignal;
}): Promise<string> {
  const lines = input.text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const query = lines[0] ?? input.text;
  const documents = lines.length > 1 ? lines.slice(1) : [input.text];
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/rerank`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({ model: input.model, query, documents }),
    signal: input.signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  return JSON.stringify(await response.json(), null, 2);
}

async function decideText(input: {
  readonly apiKey: string;
  readonly model: string;
  readonly text: string;
  readonly signal: AbortSignal;
}): Promise<string> {
  const response = await fetch(`${OPENROUTER_API_ORIGIN}/api/v1/decisions`, {
    method: "POST",
    headers: authHeaders(input.apiKey),
    body: JSON.stringify({ model: input.model, input: input.text }),
    signal: input.signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  return JSON.stringify(await response.json(), null, 2);
}

export const makeOpenRouterAdapter = Effect.fn("makeOpenRouterAdapter")(function* (
  options: OpenRouterAdapterOptions,
) {
  const idAllocator = yield* IdAllocator.IdAllocatorV2;
  const host = yield* ProviderHost.ProviderHost;

  return ProviderAdapter.of({
    instanceId: options.instanceId,
    driver: OPENROUTER_DRIVER_KIND,
    getCapabilities: () => Effect.succeed(OpenRouterProviderCapabilities),
    planSelectionTransition: () => Effect.succeed(turnScopedSelectionTransition()),
    openSession: Effect.fn("OpenRouterAdapter.openSession")(function* (input) {
      const scope = yield* Effect.scope;
      const now = yield* DateTime.now;
      const cwd = input.runtimePolicy.cwd ?? host.paths.cwd;
      let session: OrchestrationV2ProviderSession = {
        id: input.providerSessionId,
        driver: OPENROUTER_DRIVER_KIND,
        providerInstanceId: options.instanceId,
        status: "ready",
        cwd,
        model: input.modelSelection.model,
        capabilities: OpenRouterProviderCapabilities,
        createdAt: now,
        updatedAt: now,
        lastError: null,
      };
      const events = yield* Queue.unbounded<ProviderAdapterEvent, ProviderAdapterError>();
      const threads = new Map<string, ThreadState>();
      let thread: OrchestrationV2ProviderThread | undefined;
      let active: ActiveTurn | undefined;

      const emit = (event: ProviderAdapterEvent) => Queue.offer(events, event).pipe(Effect.asVoid);

      const updateSession = Effect.fnUntraced(function* (
        status: OrchestrationV2ProviderSession["status"],
        lastError: string | null = session.lastError,
      ) {
        session = { ...session, status, lastError, updatedAt: yield* DateTime.now };
        yield* emit({
          type: "provider_session.updated",
          driver: OPENROUTER_DRIVER_KIND,
          providerSession: session,
        });
      });

      const ensureThread = Effect.fnUntraced(function* (args: {
        readonly threadId: OrchestrationV2ProviderThread["appThreadId"] extends infer T
          ? NonNullable<T>
          : never;
        readonly modelSelection: ModelSelection;
        readonly existingProviderThread?: OrchestrationV2ProviderThread;
      }) {
        const createdAt = yield* DateTime.now;
        const nativeId =
          args.existingProviderThread?.nativeThreadRef?.nativeId ?? NodeCrypto.randomUUID();
        thread = args.existingProviderThread
          ? {
              ...args.existingProviderThread,
              providerSessionId: input.providerSessionId,
              nativeThreadRef: nativeRef(nativeId),
              status: "idle",
              updatedAt: createdAt,
            }
          : {
              id: idAllocator.derive.providerThread({
                driver: OPENROUTER_DRIVER_KIND,
                providerInstanceId: options.instanceId,
                nativeThreadId: nativeId,
              }),
              driver: OPENROUTER_DRIVER_KIND,
              providerInstanceId: options.instanceId,
              providerSessionId: input.providerSessionId,
              appThreadId: args.threadId,
              ownerNodeId: null,
              nativeThreadRef: nativeRef(nativeId),
              nativeConversationHeadRef: null,
              status: "idle",
              firstRunOrdinal: null,
              lastRunOrdinal: null,
              handoffIds: [],
              forkedFrom: null,
              createdAt,
              updatedAt: createdAt,
            };
        if (!threads.has(thread.id)) threads.set(thread.id, { thread, messages: [] });
        else threads.get(thread.id)!.thread = thread;
        session = { ...session, model: args.modelSelection.model };
        yield* emit({
          type: "provider_thread.updated",
          driver: OPENROUTER_DRIVER_KIND,
          providerThread: thread,
        });
        return thread;
      });

      const publishAssistant = Effect.fnUntraced(function* (args: {
        readonly turnInput: Parameters<ProviderAdapterSessionRuntime["startTurn"]>[0];
        readonly turn: ActiveTurn;
        readonly text: string;
        readonly streaming: boolean;
        readonly attachments?: ReadonlyArray<ChatAttachment>;
      }) {
        const time = yield* DateTime.now;
        const nativeItemId = `${args.turn.providerTurn.id}:assistant`;
        const messageId = idAllocator.derive.messageFromProviderItem({
          driver: OPENROUTER_DRIVER_KIND,
          nativeItemId,
        });
        const itemId = idAllocator.derive.turnItemFromProviderItem({
          driver: OPENROUTER_DRIVER_KIND,
          nativeItemId,
        });
        const nodeId = idAllocator.derive.nodeFromProviderItem({
          driver: OPENROUTER_DRIVER_KIND,
          nativeItemId,
        });
        const message: OrchestrationV2ConversationMessage = {
          id: messageId,
          threadId: args.turnInput.threadId,
          runId: args.turnInput.runId,
          nodeId,
          role: "assistant",
          text: args.text,
          attachments: [...(args.attachments ?? [])],
          streaming: args.streaming,
          createdBy: "agent",
          creationSource: "provider",
          createdAt: time,
          updatedAt: time,
        };
        const state = threads.get(args.turnInput.providerThread.id);
        if (state) {
          const index = state.messages.findIndex((entry) => entry.id === messageId);
          if (index >= 0) state.messages[index] = message;
          else state.messages.push(message);
        }
        yield* emit({ type: "message.updated", driver: OPENROUTER_DRIVER_KIND, message });
        yield* emit({
          type: "node.updated",
          driver: OPENROUTER_DRIVER_KIND,
          node: {
            id: nodeId,
            threadId: args.turnInput.threadId,
            runId: args.turnInput.runId,
            parentNodeId: args.turnInput.rootNodeId,
            rootNodeId: args.turnInput.rootNodeId,
            kind: "assistant_message",
            status: args.streaming ? "running" : "completed",
            countsForRun: false,
            providerThreadId: args.turnInput.providerThread.id,
            providerTurnId: args.turn.providerTurn.id,
            nativeItemRef: nativeRef(nativeItemId),
            runtimeRequestId: null,
            checkpointScopeId: null,
            startedAt: time,
            completedAt: args.streaming ? null : time,
          },
        });
        yield* emit({
          type: "turn_item.updated",
          driver: OPENROUTER_DRIVER_KIND,
          turnItem: {
            id: itemId,
            nodeId,
            threadId: args.turnInput.threadId,
            runId: args.turnInput.runId,
            providerThreadId: args.turnInput.providerThread.id,
            providerTurnId: args.turn.providerTurn.id,
            nativeItemRef: nativeRef(nativeItemId),
            parentItemId: null,
            ordinal: 1,
            status: args.streaming ? "running" : "completed",
            title: null,
            startedAt: time,
            completedAt: args.streaming ? null : time,
            updatedAt: time,
            type: "assistant_message",
            messageId,
            text: args.text,
            streaming: args.streaming,
            ...(args.attachments && args.attachments.length > 0
              ? { attachments: [...args.attachments] }
              : {}),
          },
        });
      });

      const finishTurn = Effect.fnUntraced(function* (args: {
        readonly turnInput: Parameters<ProviderAdapterSessionRuntime["startTurn"]>[0];
        readonly turn: ActiveTurn;
        readonly status: "completed" | "interrupted" | "failed";
        readonly detail?: string;
      }) {
        if (args.turn.finished) return;
        args.turn.finished = true;
        const completedAt = yield* DateTime.now;
        const providerTurn: OrchestrationV2ProviderTurn = {
          ...args.turn.providerTurn,
          status: args.status === "failed" ? "failed" : args.status,
          completedAt,
        };
        yield* emit({
          type: "provider_turn.updated",
          driver: OPENROUTER_DRIVER_KIND,
          threadId: args.turnInput.threadId,
          providerTurn,
        });
        if (thread) {
          thread = {
            ...thread,
            status: args.status === "failed" ? "error" : "idle",
            lastRunOrdinal: args.turnInput.runOrdinal,
            updatedAt: completedAt,
          };
          yield* emit({
            type: "provider_thread.updated",
            driver: OPENROUTER_DRIVER_KIND,
            providerThread: thread,
          });
        }
        yield* updateSession(args.status === "failed" ? "error" : "ready", args.detail ?? null);
        if (args.status === "failed") {
          const failure = makeProviderFailure({
            class: "provider_error",
            message: args.detail ?? "OpenRouter turn failed.",
          });
          yield* emit({
            type: "turn.terminal",
            driver: OPENROUTER_DRIVER_KIND,
            providerThreadId: args.turnInput.providerThread.id,
            providerTurnId: args.turn.providerTurn.id,
            runOrdinal: args.turnInput.runOrdinal,
            status: "failed",
            failure,
            failureItemOrdinal: 1,
            threadDisposition: "reusable",
          });
        } else {
          yield* emit({
            type: "turn.terminal",
            driver: OPENROUTER_DRIVER_KIND,
            providerThreadId: args.turnInput.providerThread.id,
            providerTurnId: args.turn.providerTurn.id,
            runOrdinal: args.turnInput.runOrdinal,
            status: args.status,
            failure: null,
            threadDisposition: "reusable",
          });
        }
        if (active === args.turn) active = undefined;
      });

      const runTurn = Effect.fnUntraced(function* (
        turnInput: Parameters<ProviderAdapterSessionRuntime["startTurn"]>[0],
        turn: ActiveTurn,
      ) {
        if (!options.apiKey) {
          yield* finishTurn({
            turnInput,
            turn,
            status: "failed",
            detail: "Add an OpenRouter API key in provider settings, or set OPENROUTER_API_KEY.",
          });
          return;
        }
        const attachments: ChatAttachment[] = [];
        let text = "";
        try {
          const catalog = yield* Effect.tryPromise({
            try: () => options.catalog(),
            catch: (cause) => cause,
          });
          const modelId = turnInput.modelSelection.model || OPENROUTER_DEFAULT_MODEL;
          const model = findCatalogModel(catalog, modelId);
          const route = model?.route ?? "text";
          const prompt = turnInput.message.text;
          const state = threads.get(turnInput.providerThread.id);
          if (state) {
            state.messages.push({
              id: turnInput.message.messageId,
              threadId: turnInput.threadId,
              runId: turnInput.runId,
              nodeId: turnInput.rootNodeId,
              role: "user",
              text: prompt,
              attachments: [...turnInput.message.attachments],
              streaming: false,
              createdBy: turnInput.message.createdBy,
              creationSource: turnInput.message.creationSource,
              createdAt: yield* DateTime.now,
              updatedAt: yield* DateTime.now,
            });
          }

          if (route === "image") {
            yield* publishAssistant({
              turnInput,
              turn,
              text: "Generating image…",
              streaming: true,
            });
            const image = yield* Effect.tryPromise({
              try: () =>
                generateImage({
                  apiKey: options.apiKey,
                  model: modelId,
                  prompt,
                  signal: turn.abort.signal,
                }),
              catch: (cause) => cause,
            });
            const extension = imageExtension(image.mimeType);
            const id = writeAttachmentFile(
              host.paths.attachmentsDir,
              turnInput.threadId,
              image.bytes,
              extension,
            );
            attachments.push({
              type: "image",
              id,
              name: `image${extension}`,
              mimeType: image.mimeType.startsWith("image/") ? image.mimeType : "image/png",
              sizeBytes: image.bytes.byteLength,
            });
            text = "Generated image.";
          } else if (route === "speech") {
            yield* publishAssistant({
              turnInput,
              turn,
              text: "Generating speech…",
              streaming: true,
            });
            const bytes = yield* Effect.tryPromise({
              try: () =>
                generateSpeech({
                  apiKey: options.apiKey,
                  model: model ?? {
                    id: modelId,
                    name: modelId,
                    outputModalities: ["speech"],
                    inputModalities: ["text"],
                    voices: [],
                    group: "Speech",
                    route: "speech",
                  },
                  text: prompt,
                  signal: turn.abort.signal,
                }),
              catch: (cause) => cause,
            });
            const id = writeAttachmentFile(
              host.paths.attachmentsDir,
              turnInput.threadId,
              bytes,
              ".mp3",
            );
            attachments.push({
              type: "file",
              id,
              name: "speech.mp3",
              mimeType: "audio/mpeg",
              sizeBytes: Math.max(bytes.byteLength, 1),
            });
            text = "Generated speech.";
          } else if (route === "video") {
            yield* publishAssistant({
              turnInput,
              turn,
              text: "Generating video…",
              streaming: true,
            });
            const bytes = yield* Effect.tryPromise({
              try: () =>
                generateVideo({
                  apiKey: options.apiKey,
                  model: modelId,
                  prompt,
                  signal: turn.abort.signal,
                }),
              catch: (cause) => cause,
            });
            const id = writeAttachmentFile(
              host.paths.attachmentsDir,
              turnInput.threadId,
              bytes,
              ".mp4",
            );
            attachments.push({
              type: "file",
              id,
              name: "video.mp4",
              mimeType: "video/mp4",
              sizeBytes: Math.max(bytes.byteLength, 1),
            });
            text = "Generated video.";
          } else if (route === "transcription") {
            text = yield* Effect.tryPromise({
              try: () =>
                transcribeAudio({
                  apiKey: options.apiKey,
                  model: modelId,
                  attachments: turnInput.message.attachments,
                  resolvePath: host.resolveAttachmentPath,
                  signal: turn.abort.signal,
                }),
              catch: (cause) => cause,
            });
          } else if (route === "embeddings") {
            text = yield* Effect.tryPromise({
              try: () =>
                embedText({
                  apiKey: options.apiKey,
                  model: modelId,
                  text: prompt,
                  signal: turn.abort.signal,
                }),
              catch: (cause) => cause,
            });
          } else if (route === "rerank") {
            text = yield* Effect.tryPromise({
              try: () =>
                rerankText({
                  apiKey: options.apiKey,
                  model: modelId,
                  text: prompt,
                  signal: turn.abort.signal,
                }),
              catch: (cause) => cause,
            });
          } else if (route === "decisions") {
            text = yield* Effect.tryPromise({
              try: () =>
                decideText({
                  apiKey: options.apiKey,
                  model: modelId,
                  text: prompt,
                  signal: turn.abort.signal,
                }),
              catch: (cause) => cause,
            });
          } else {
            const history = (state?.messages ?? [])
              .filter((message) => message.role === "user" || message.role === "assistant")
              .slice(0, -1)
              .map((message) => ({
                role: message.role,
                text: message.text,
              }));
            yield* publishAssistant({
              turnInput,
              turn,
              text: "Working on this laptop…",
              streaming: true,
            });
            const codexResult = yield* Effect.tryPromise({
              try: () =>
                runCodexOpenRouterTurn({
                  apiKey: options.apiKey,
                  model: modelId,
                  cwd: session.cwd ?? host.paths.cwd,
                  stateDir: host.paths.stateDir,
                  prompt,
                  history,
                  signal: turn.abort.signal,
                  onDelta: (delta) => {
                    void Effect.runFork(
                      publishAssistant({
                        turnInput,
                        turn,
                        text: delta,
                        streaming: true,
                      }),
                    );
                  },
                }),
              catch: (cause) => ({
                ok: false as const,
                error: cause instanceof Error ? cause.message : String(cause),
              }),
            });
            if (!codexResult.ok) {
              throw new Error(codexResult.error);
            }
            text = codexResult.text;
          }
          if (turn.interrupted) {
            yield* finishTurn({ turnInput, turn, status: "interrupted" });
            return;
          }
          yield* publishAssistant({
            turnInput,
            turn,
            text: text || "Done.",
            streaming: false,
            attachments,
          });
          yield* finishTurn({ turnInput, turn, status: "completed" });
        } catch (cause) {
          if (turn.interrupted || turn.abort.signal.aborted) {
            yield* finishTurn({ turnInput, turn, status: "interrupted" });
            return;
          }
          const detail = cause instanceof Error ? cause.message : "OpenRouter request failed.";
          yield* finishTurn({ turnInput, turn, status: "failed", detail });
        }
      });

      const runtime: ProviderAdapterSessionRuntime = {
        instanceId: options.instanceId,
        driver: OPENROUTER_DRIVER_KIND,
        providerSessionId: input.providerSessionId,
        get providerSession() {
          return session;
        },
        events: Stream.fromQueue(events),
        ensureThread: (args) =>
          ensureThread({
            threadId: args.threadId,
            modelSelection: args.modelSelection,
            ...(args.existingProviderThread
              ? { existingProviderThread: args.existingProviderThread }
              : {}),
          }).pipe(
            Effect.mapError((cause) =>
              protocolError("Failed to open the OpenRouter thread.", cause),
            ),
          ),
        resumeThread: (args) =>
          ensureThread({
            threadId: args.threadId ?? args.providerThread.appThreadId ?? input.threadId,
            modelSelection: args.modelSelection ?? input.modelSelection,
            existingProviderThread: args.providerThread,
          }).pipe(
            Effect.mapError((cause) =>
              protocolError("Failed to resume the OpenRouter thread.", cause),
            ),
          ),
        startTurn: (turnInput) =>
          Effect.gen(function* () {
            if (active && (active.interrupted || active.finished || active.abort.signal.aborted)) {
              active = undefined;
            }
            if (active) {
              active.interrupted = true;
              active.abort.abort();
              if (active.turnInput) {
                yield* finishTurn({
                  turnInput: active.turnInput,
                  turn: active,
                  status: "interrupted",
                });
              } else {
                active.finished = true;
                active = undefined;
              }
            }
            const startedAt = yield* DateTime.now;
            const nativeId = NodeCrypto.randomUUID();
            const providerTurn: OrchestrationV2ProviderTurn = {
              id: idAllocator.derive.providerTurn({
                driver: OPENROUTER_DRIVER_KIND,
                nativeTurnId: `${options.instanceId}:${nativeId}`,
              }),
              providerThreadId: turnInput.providerThread.id,
              nodeId: turnInput.rootNodeId,
              runAttemptId: turnInput.attemptId,
              nativeTurnRef: nativeRef(nativeId),
              ordinal: turnInput.providerTurnOrdinal,
              status: "running",
              startedAt,
              completedAt: null,
              model: turnInput.modelSelection.model,
            };
            const turn: ActiveTurn = {
              providerTurn,
              abort: new AbortController(),
              interrupted: false,
              finished: false,
              turnInput,
            };
            active = turn;
            thread = turnInput.providerThread;
            yield* emit({
              type: "provider_turn.updated",
              driver: OPENROUTER_DRIVER_KIND,
              threadId: turnInput.threadId,
              providerTurn,
            });
            yield* updateSession("running", null);
            yield* runTurn(turnInput, turn).pipe(Effect.forkIn(scope));
          }),
        steerTurn: () => protocolError("OpenRouter turns cannot be steered"),
        interruptTurn: (args) =>
          Effect.gen(function* () {
            if (!active || active.providerTurn.id !== args.providerTurnId) return;
            active.interrupted = true;
            active.abort.abort();
            if (active.turnInput) {
              yield* finishTurn({
                turnInput: active.turnInput,
                turn: active,
                status: "interrupted",
              });
            } else {
              active.finished = true;
              active = undefined;
            }
          }),
        respondToRuntimeRequest: () => Effect.void,
        readThreadSnapshot: (args) =>
          Effect.succeed({
            providerThread: args.providerThread,
            messages: threads.get(args.providerThread.id)?.messages ?? [],
            runtimeRequests: [],
          }),
        rollbackThread: (args) =>
          Effect.succeed({
            providerThread: args.providerThread,
            messages: threads.get(args.providerThread.id)?.messages ?? [],
            runtimeRequests: [],
          }),
        forkThread: (args) =>
          ensureThread({
            threadId: args.targetThreadId,
            modelSelection: args.modelSelection ?? input.modelSelection,
          }),
      };

      yield* emit({
        type: "provider_session.updated",
        driver: OPENROUTER_DRIVER_KIND,
        providerSession: session,
      });
      return runtime;
    }),
  });
});
