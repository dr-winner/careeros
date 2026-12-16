import { describe, expect, it } from "vitest";
import { extractJsonObject, groqMaxCompletionTokens, GROQ_REASONING_TOKEN_FLOOR, responseFormatForProvider } from "./ai";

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
