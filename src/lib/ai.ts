import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import * as Sentry from "@sentry/nextjs";
import { clearCachedValue, readCachedValue, setCachedValue } from "./job-cache";

// ─── Provider clients ────────────────────────────────────────────────────────
//
// Every call gets a hard timeout and a single retry. Without these a hung
// provider kept users staring at typing dots for 35s+ before a generic
// "Failed" toast (seen live on the mock interview).

const REQUEST_TIMEOUT_MS = 25_000;

/** Groq production IDs. llama-3.3-70b-versatile and llama-3.1-8b-instant shut down 2026-08-16. */
export const GROQ_CHAT_MODEL = "openai/gpt-oss-120b";
export const GROQ_FAST_MODEL = "openai/gpt-oss-20b";
/** TokenRouter free chat model. z-ai/glm-5.3-free left the live catalog in Nov 2026. */
export const TOKENROUTER_CHAT_MODEL = "deepseek/deepseek-v4.1-flash-1214-free";
const TOKENROUTER_DEFAULT_BASE_URL = "https://api.tokenrouter.com/v1";

/** GPT-OSS spends completion tokens on hidden reasoning before any content. */
export const GROQ_REASONING_TOKEN_FLOOR = 1024;

export function groqMaxCompletionTokens(requested: number): number {
  return GROQ_CHAT_MODEL.includes("gpt-oss")
    ? Math.max(requested, GROQ_REASONING_TOKEN_FLOOR)
    : requested;
}

export function extractJsonObject(text: string): Record<string, unknown> | null {
  if (!text?.trim()) return null;
  const stripped = text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?/gi, "")
    .trim();
  const candidates = [stripped];
  const match = stripped.match(/\{[\s\S]*\}/);
  if (match && match[0] !== stripped) candidates.push(match[0]);
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try the next candidate
    }
  }
  return null;
}

type ProviderMessage = {
  content?: string | null;
  reasoning_content?: string | null;
  reasoning?: string | null;
};

/** Prefer assistant content; some TokenRouter models put the answer in reasoning fields. */
export function usableMessageText(message: ProviderMessage | null | undefined, wantJson: boolean): string {
  const content = message?.content?.trim() ?? "";
  if (content && (!wantJson || extractJsonObject(content))) return content;
  const reasoning = message?.reasoning_content?.trim() || message?.reasoning?.trim() || "";
  if (reasoning && (!wantJson || extractJsonObject(reasoning))) return reasoning;
  return content || reasoning;
}

function requireUsableText(
  completion: { choices?: Array<{ finish_reason?: string | null; message?: ProviderMessage | null }> },
  provider: string,
  wantJson: boolean,
): string {
  const choice = completion.choices?.[0];
  const text = usableMessageText(choice?.message, wantJson);
  if (!text) {
    throw new Error(`${provider} returned empty content (finish_reason=${choice?.finish_reason || "unknown"})`);
  }
  if (wantJson && !extractJsonObject(text)) {
    throw new Error(`${provider} returned unparseable JSON (finish_reason=${choice?.finish_reason || "unknown"})`);
  }
  return text;
}

export type JsonSchemaSpec = {
  name: string;
  schema: Record<string, unknown>;
};

export type GenerateOptions = {
  maxTokens?: number;
  temperature?: number;
  /** Passed to Groq and OpenAI only. TokenRouter ignores it. */
  seed?: number;
  json?: boolean;
  /** Strict JSON schema for Groq and OpenAI. TokenRouter is checked with `validate` instead. */
  jsonSchema?: JsonSchemaSpec;
  /** Return false to reject this provider's JSON and try the next one. Must not throw. */
  validate?: (value: Record<string, unknown>) => boolean;
};

/**
 * Groq GPT-OSS and OpenAI both accept strict json_schema. TokenRouter is left
 * on its previous prompt-only path so an unsupported response_format cannot
 * take the fallback down; callers still reject its JSON via `validate`.
 */
export function responseFormatForProvider(
  provider: "groq" | "openai" | "tokenrouter",
  wantJson: boolean,
  jsonSchema?: JsonSchemaSpec,
):
  | { response_format: { type: "json_schema"; json_schema: { name: string; strict: true; schema: Record<string, unknown> } } }
  | { response_format: { type: "json_object" } }
  | Record<string, never> {
  if (jsonSchema && (provider === "groq" || provider === "openai")) {
    return {
      response_format: {
        type: "json_schema",
        json_schema: {
          name: jsonSchema.name,
          strict: true,
          schema: jsonSchema.schema,
        },
      },
    };
  }
  if (wantJson && provider !== "tokenrouter") {
    return { response_format: { type: "json_object" } };
  }
  return {};
}

function acceptedText(
  text: string,
  provider: string,
  validate?: (value: Record<string, unknown>) => boolean,
): string {
  if (!validate) return text;
  const parsed = extractJsonObject(text);
  if (!parsed || !validate(parsed)) {
    throw new Error(`${provider} JSON did not match the required schema`);
  }
  return text;
}

function getOpenAIClient(): OpenAI {
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 1,
  });
}

function getGroqClient(): OpenAI {
  return new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: "https://api.groq.com/openai/v1",
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 1,
  });
}

function getTokenRouterClient(): OpenAI {
  return new OpenAI({
    apiKey: process.env.TOKENROUTER_API_KEY,
    baseURL: process.env.TOKENROUTER_BASE_URL || TOKENROUTER_DEFAULT_BASE_URL,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 1,
  });
}

function getAnthropicClient(): Anthropic {
  return new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 1,
  });
}

// ─── Outage tracking ─────────────────────────────────────────────────────────
//
// When every provider fails we record which provider failed, the error class,
// and the HTTP status. The provider's message is not stored or sent on: it can
// echo the prompt. /api/ai/status uses this so the UI can say the checker is down.

export const AI_OUTAGE_CACHE_KEY = "ai:outage";
const AI_OUTAGE_TTL_MS = 10 * 60 * 1000;

export type AiOutageRecord = {
  at: string;
  reasons: string[];
};

export class AiUnavailableError extends Error {
  readonly reasons: string[];

  constructor(reasons: string[]) {
    super(
      reasons.length
        ? `No AI provider available: ${reasons.join(" | ")}`
        : "No AI provider available: no provider API key is configured",
    );
    this.name = "AiUnavailableError";
    this.reasons = reasons;
  }
}

let outageRecordedLocally = false;

/** Provider name, error class, and HTTP status. Never the provider message. */
export function describeProviderFailure(provider: string, err: unknown): string {
  const error = err as { name?: unknown; status?: unknown; constructor?: { name?: string } };
  const rawName = typeof error?.name === "string" && error.name.trim()
    ? error.name.trim()
    : typeof error?.constructor?.name === "string"
      && error.constructor.name
      && error.constructor.name !== "Object"
      ? error.constructor.name
      : "Error";
  const name = /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(rawName) ? rawName : "Error";
  const status = typeof error?.status === "number"
    && Number.isInteger(error.status)
    && error.status >= 100
    && error.status <= 599
    ? error.status
    : null;
  return status === null ? `${provider} ${name}` : `${provider} ${name} ${status}`;
}

function recordOutage(reasons: string[]): void {
  outageRecordedLocally = true;
  const record: AiOutageRecord = { at: new Date().toISOString(), reasons };
  setCachedValue(AI_OUTAGE_CACHE_KEY, record, AI_OUTAGE_TTL_MS);
  const failure = new AiUnavailableError(reasons);
  Sentry.captureException(failure, {
    level: "error",
    tags: { area: "ai", providers_tried: String(reasons.length) },
  });
}

function recordSuccess(): void {
  if (!outageRecordedLocally) return;
  outageRecordedLocally = false;
  clearCachedValue(AI_OUTAGE_CACHE_KEY);
}

export async function getAiOutage(): Promise<AiOutageRecord | null> {
  return readCachedValue<AiOutageRecord>(AI_OUTAGE_CACHE_KEY);
}

// ─── Standard generation (Groq → TokenRouter → OpenAI) ───────────────────────
//
// Used for: job fit analysis, cover letters, skill extraction, interview
// questions, CV analysis. Groq GPT-OSS is the free/cheap primary path.
// Falls back to TokenRouter, then OpenAI gpt-4o-mini (JSON mode).

export async function generateWithFallback(
  prompt: string,
  systemPrompt: string,
  options: GenerateOptions = {},
): Promise<{ text: string; model: string }> {
  const wantJson = options.json !== false;
  const maxTokens = options.maxTokens || 800;
  const temperature = options.temperature ?? 0.3;
  const seeded = options.seed !== undefined ? { seed: options.seed } : {};
  const reasons: string[] = [];

  // ── Tier 1: Groq GPT-OSS 120B ──────────────────────────────────────────
  if (process.env.GROQ_API_KEY) {
    try {
      const client = getGroqClient();
      const groqMaxTokens = groqMaxCompletionTokens(maxTokens);
      // GPT-OSS fields (reasoning_effort, include_reasoning, max_completion_tokens)
      // are Groq extensions on top of the OpenAI chat schema.
      const completion = await client.chat.completions.create({
        model: GROQ_CHAT_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        max_tokens: groqMaxTokens,
        max_completion_tokens: groqMaxTokens,
        temperature,
        ...seeded,
        reasoning_effort: "low",
        include_reasoning: false,
        ...responseFormatForProvider("groq", wantJson, options.jsonSchema),
      } as unknown as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming);
      const text = acceptedText(requireUsableText(completion, "groq", wantJson), "groq", options.validate);
      recordSuccess();
      return { text, model: `groq-${GROQ_CHAT_MODEL}` };
    } catch (err) {
      const reason = describeProviderFailure("groq", err);
      reasons.push(reason);
      console.warn("Groq failed, falling back to TokenRouter:", reason);
    }
  }

  // ── Tier 2: TokenRouter ────────────────────────────────────────────────
  if (process.env.TOKENROUTER_API_KEY) {
    try {
      const client = getTokenRouterClient();
      const completion = await client.chat.completions.create({
        model: TOKENROUTER_CHAT_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        max_tokens: maxTokens,
        temperature,
        // Free DeepSeek on TokenRouter defaults to high reasoning, which can
        // spend the whole max_tokens budget before any JSON content.
        reasoning_effort: "low",
        ...responseFormatForProvider("tokenrouter", wantJson, options.jsonSchema),
      } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming);
      const text = acceptedText(requireUsableText(completion, "tokenrouter", wantJson), "tokenrouter", options.validate);
      recordSuccess();
      return { text, model: `tokenrouter-${TOKENROUTER_CHAT_MODEL}` };
    } catch (err) {
      const reason = describeProviderFailure("tokenrouter", err);
      reasons.push(reason);
      console.warn("TokenRouter failed, falling back to OpenAI:", reason);
    }
  }

  // ── Tier 3: OpenAI GPT-4o-mini ──────────────────────────────────────────
  if (process.env.OPENAI_API_KEY) {
    try {
      const client = getOpenAIClient();
      const completion = await client.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        max_tokens: maxTokens,
        temperature,
        ...seeded,
        ...responseFormatForProvider("openai", wantJson, options.jsonSchema),
      });
      const text = acceptedText(requireUsableText(completion, "openai", wantJson), "openai", options.validate);
      recordSuccess();
      return { text, model: "gpt-4o-mini" };
    } catch (err) {
      const reason = describeProviderFailure("openai", err);
      reasons.push(reason);
      console.warn("OpenAI failed:", reason);
    }
  }

  recordOutage(reasons);
  throw new AiUnavailableError(reasons);
}

// ─── Premium generation (Claude Sonnet) ──────────────────────────────────────
//
// Used for: CV regeneration, premium job analysis.
// Claude Sonnet gives the most nuanced, honest career advice and is far less
// likely to hallucinate match scores or generic platitudes.

export async function generatePremium(
  prompt: string,
  systemPrompt: string,
  options: {
    maxTokens?: number;
    temperature?: number;
    json?: boolean;
  } = {},
): Promise<{ text: string; model: string }> {
  const maxTokens = options.maxTokens || 2000;
  const temperature = options.temperature ?? 0.4;
  const json = options.json ?? false;

  // ── Tier 1: Claude Sonnet ────────────────────────────────────────────────
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const client = getAnthropicClient();
      const message = await client.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages: [{ role: "user", content: prompt }],
      });
      const text =
        message.content[0]?.type === "text" ? message.content[0].text : "";
      recordSuccess();
      return { text, model: "claude-sonnet-4-6" };
    } catch (err) {
      console.warn("Claude Sonnet failed, falling back to GPT-4o:", describeProviderFailure("anthropic", err));
    }
  }

  // ── Tier 2: OpenAI GPT-4o (premium fallback) ────────────────────────────
  if (process.env.OPENAI_API_KEY) {
    try {
      const client = getOpenAIClient();
      const completion = await client.chat.completions.create({
        model: "gpt-4o",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        max_tokens: maxTokens,
        temperature,
        ...(json ? { response_format: { type: "json_object" as const } } : {}),
      });
      const text = completion.choices[0]?.message?.content || "";
      recordSuccess();
      return { text, model: "gpt-4o" };
    } catch (err) {
      console.warn("GPT-4o failed, falling back to Groq:", describeProviderFailure("openai", err));
    }
  }

  // ── Tier 3: Groq, then gpt-4o-mini (last resort — keep quality tiers above)
  return generateWithFallback(prompt, systemPrompt, { maxTokens, temperature, json });
}
