import { afterEach, describe, expect, it, vi } from "vitest";

const { createCompletion, captureException } = vi.hoisted(() => ({
  createCompletion: vi.fn(),
  captureException: vi.fn<(error: unknown, hint?: unknown) => string>(() => "event-id"),
}));

vi.mock("openai", () => ({
  default: class OpenAI {
    chat = { completions: { create: createCompletion } };
  },
}));

vi.mock("@sentry/nextjs", () => ({
  captureException,
}));

import {
  AI_OUTAGE_CACHE_KEY,
  AiUnavailableError,
  describeProviderFailure,
  extractJsonObject,
  generateWithFallback,
  getAiOutage,
  groqMaxCompletionTokens,
  GROQ_REASONING_TOKEN_FLOOR,
  responseFormatForProvider,
} from "./ai";
import { clearCachedValue } from "./job-cache";

describe("groqMaxCompletionTokens", () => {
  it("raises short JSON budgets so GPT-OSS can finish after reasoning", () => {
    expect(groqMaxCompletionTokens(350)).toBe(GROQ_REASONING_TOKEN_FLOOR);
    expect(groqMaxCompletionTokens(600)).toBe(GROQ_REASONING_TOKEN_FLOOR);
  });

  it("keeps larger caller budgets", () => {
    expect(groqMaxCompletionTokens(2000)).toBe(2000);
  });
});

describe("extractJsonObject", () => {
  it("returns null for empty or reasoning-only content", () => {
    expect(extractJsonObject("")).toBeNull();
    expect(extractJsonObject("   ")).toBeNull();
    expect(extractJsonObject("<think>spent the whole budget</think>")).toBeNull();
  });

  it("parses raw JSON and fenced JSON", () => {
    expect(extractJsonObject('{"fitScore": 62, "verdict": "Stretch Role"}')).toMatchObject({
      fitScore: 62,
      verdict: "Stretch Role",
    });
    expect(extractJsonObject('```json\n{"fitScore": 80}\n```')).toMatchObject({ fitScore: 80 });
  });

  it("strips think tags and surrounding prose", () => {
    const text = `<think>{"decoy": true}</think>\nHere you go:\n{"fitScore": 41, "matchedSkills": ["Linux"]}\n`;
    expect(extractJsonObject(text)).toMatchObject({
      fitScore: 41,
      matchedSkills: ["Linux"],
    });
  });

  it("rejects truncated objects instead of throwing", () => {
    expect(extractJsonObject('{"fitScore": 50, "verdict": "Partial')).toBeNull();
  });
});

describe("responseFormatForProvider", () => {
  const schema = { name: "fit_preview", schema: { type: "object" } };

  it("uses strict json_schema for Groq and OpenAI", () => {
    expect(responseFormatForProvider("groq", true, schema)).toEqual({
      response_format: { type: "json_schema", json_schema: { name: "fit_preview", strict: true, schema: schema.schema } },
    });
    expect(responseFormatForProvider("openai", true, schema)).toMatchObject({
      response_format: { type: "json_schema", json_schema: { strict: true } },
    });
  });

  it("leaves TokenRouter on the prompt-only path", () => {
    expect(responseFormatForProvider("tokenrouter", true, schema)).toEqual({});
    expect(responseFormatForProvider("tokenrouter", true)).toEqual({});
  });

  it("keeps json_object for callers that do not pass a schema", () => {
    expect(responseFormatForProvider("openai", true)).toEqual({ response_format: { type: "json_object" } });
    expect(responseFormatForProvider("groq", false)).toEqual({});
  });
});

describe("describeProviderFailure", () => {
  const marker = "UNIQUE_CV_MARKER the pasted CV was echoed by the provider";

  it("keeps the provider, error class, and status, and drops the message", () => {
    const err = Object.assign(new Error(marker), { name: "RateLimitError", status: 429, code: marker });
    expect(describeProviderFailure("groq", err)).toBe("groq RateLimitError 429");
    expect(describeProviderFailure("openai", Object.assign(new TypeError(marker), { status: 500 }))).toBe("openai TypeError 500");
    expect(describeProviderFailure("tokenrouter", new Error(marker))).toBe("tokenrouter Error");
    expect(describeProviderFailure("groq", { name: `Error: ${marker}`, status: 400, message: marker })).toBe("groq Error 400");
    expect(describeProviderFailure("groq", { status: 99, message: marker })).toBe("groq Error");
  });
});

describe("generateWithFallback outage", () => {
  const marker = "UNIQUE_CV_MARKER pasted CV inside the provider error";
  const keys = ["GROQ_API_KEY", "TOKENROUTER_API_KEY", "OPENAI_API_KEY"] as const;
  const previous: Partial<Record<(typeof keys)[number], string | undefined>> = {};

  afterEach(() => {
    clearCachedValue(AI_OUTAGE_CACHE_KEY);
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    vi.restoreAllMocks();
  });

  it("does not cache or send the provider message when every provider fails", async () => {
    for (const key of keys) previous[key] = process.env[key];
    process.env.GROQ_API_KEY = "test-groq";
    process.env.TOKENROUTER_API_KEY = "test-tokenrouter";
    process.env.OPENAI_API_KEY = "test-openai";
    createCompletion.mockRejectedValue(Object.assign(new Error(marker), { name: "APIError", status: 429 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    captureException.mockClear();

    let thrown: unknown;
    try {
      await generateWithFallback(`candidate text ${marker}`, "system");
      thrown = null;
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(AiUnavailableError);
    const failure = thrown as AiUnavailableError;
    const recorded = captureException.mock.calls[0]?.[0] as AiUnavailableError | undefined;

    const outage = await getAiOutage();
    expect(outage?.reasons).toEqual([
      "groq APIError 429",
      "tokenrouter APIError 429",
      "openai APIError 429",
    ]);
    expect(failure.reasons).toEqual(outage?.reasons);
    expect(recorded).toBeInstanceOf(AiUnavailableError);
    expect(recorded?.reasons).toEqual(outage?.reasons);
    const forwarded = [
      failure.message,
      recorded?.message,
      ...(outage?.reasons ?? []),
      ...warn.mock.calls.flat().map(String),
      JSON.stringify(captureException.mock.calls[0]?.[1] ?? {}),
    ].join("\n");
    expect(forwarded).not.toContain(marker);
    expect(forwarded).not.toContain("candidate text");
  });
});
