import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AiUnavailableError } from "@/lib/ai";
import { hasAiProviderConfigured } from "@/lib/env";
import { assessFitPreview } from "@/lib/fit-preview-run";
import { checkRateLimit, getRateLimitHeaders, RATE_LIMITS } from "@/lib/ratelimit";
import { getZodErrorMessage } from "@/lib/validation";

export const maxDuration = 60;

// Anonymous instant fit check for the landing page. One model call returns
// requirements; the score, verdict, gap count, teaser, and edit are derived
// in code. Nothing from the CV or advert is stored or written to logs.

const previewSchema = z.object({
  jobText: z.string().trim().min(100, "Paste the full job advert (at least a few sentences).").max(8000),
  cvText: z.string().trim().min(150, "Paste more of your CV — a few sections at least.").max(15000),
  // Honeypot: humans never see this field.
  website: z.string().max(100).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0] || "anonymous";
    // Costs AI money on a public endpoint: strict per-IP cap, fail-closed.
    const rateLimitResult = await checkRateLimit("preview", RATE_LIMITS.preview, ip, { failClosed: true });
    if (!rateLimitResult.success) {
      return NextResponse.json(
        { error: "You've used your free previews for now — create a free account for 3 full analyses every month." },
        { status: 429, headers: getRateLimitHeaders(rateLimitResult) },
      );
    }

    const parsed = previewSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: getZodErrorMessage(parsed.error) }, { status: 400 });
    }
    if (parsed.data.website) {
      return NextResponse.json({ error: "Preview unavailable." }, { status: 400 });
    }

    if (!hasAiProviderConfigured()) {
      return NextResponse.json(
        { error: "The instant preview is briefly unavailable — sign up free to run a full analysis." },
        { status: 503 },
      );
    }

    const { jobText, cvText } = parsed.data;

    // Untrusted input into an LLM prompt. The model output only affects this
    // visitor's own preview. Do not log jobText, cvText, or the model payload.
    const report = await assessFitPreview(jobText, cvText);
    return NextResponse.json(report);
  } catch (error) {
    console.error("Fit preview error:", error instanceof Error ? error.name : "unknown");
    if (error instanceof AiUnavailableError) {
      return NextResponse.json(
        { error: "The instant preview is briefly unavailable — sign up free to run a full analysis." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "Preview failed — try again, or sign up free for the full analysis." },
      { status: 500 },
    );
  }
}
