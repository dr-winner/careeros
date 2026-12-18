import { extractJsonObject, generateWithFallback, type GenerateOptions } from "./ai";
import {
  FIT_PREVIEW_JSON_SCHEMA,
  FIT_PREVIEW_SYSTEM,
  buildFitPreviewPrompt,
  deriveFitReport,
  isFitModelOutput,
  type FitPreviewReport,
} from "./fit-preview";

export type FitPreviewGenerate = (
  prompt: string,
  systemPrompt: string,
  options?: GenerateOptions,
) => Promise<{ text: string; model: string }>;

// One provider call. Score and copy are derived in code from the requirement list.
export async function assessFitPreview(
  jobText: string,
  cvText: string,
  generate: FitPreviewGenerate = generateWithFallback,
): Promise<FitPreviewReport> {
  const { text } = await generate(buildFitPreviewPrompt(jobText, cvText), FIT_PREVIEW_SYSTEM, {
    maxTokens: 1536,
    temperature: 0,
    seed: 0,
    json: true,
    jsonSchema: { name: "fit_preview", schema: FIT_PREVIEW_JSON_SCHEMA },
    validate: isFitModelOutput,
  });
  const parsed = extractJsonObject(text);
  if (!parsed) throw new Error("Unparseable preview response");
  return deriveFitReport(parsed, cvText, jobText);
}
