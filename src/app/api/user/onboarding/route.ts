import { auth, clerkClient } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDbUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const inputSchema = z.object({
  preferences: z.object({
    workModes: z.array(z.enum(["Remote", "Hybrid", "On-site", "Contract"])).max(4).optional(),
    jobTypes: z.array(z.enum(["Full-time", "Part-time", "Freelance", "Internship"])).max(4).optional(),
    remoteOnly: z.boolean().optional(),
  }).optional(),
  alert: z.object({
    keywords: z.string().trim().min(1).max(200),
    location: z.string().trim().max(200).optional(),
    frequency: z.enum(["daily", "weekly"]),
  }).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Your session has ended. Sign in and try again." }, { status: 401 });
    }

    // Preserve compatibility with the old bodyless intentional Skip.
    const text = await request.text();
    let body: unknown = {};
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        return NextResponse.json({ error: "Invalid setup request." }, { status: 400 });
      }
    }
    const parsed = inputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Check your preferences and job alert details, then try again." }, { status: 400 });
    }

    if (parsed.data.alert) {
      const user = await getDbUser();
      if (!user || user.clerkId !== userId) {
        return NextResponse.json({ error: "Your profile is not ready. Please try again." }, { status: 503 });
      }
      const { keywords, location, frequency } = parsed.data.alert;
      const data = {
        name: "My Job Alert",
        searchQuery: keywords,
        location: location || null,
        alertEnabled: true,
        alertFrequency: frequency,
      };

      // A retry after a lost response or Clerk error updates the same alert.
      // Only this route uses this reserved namespace; regular searches use CUIDs.
      const id = `onboard-alert:${user.id}`;
      await prisma.savedSearch.upsert({
        where: { id },
        create: { id, userId: user.id, ...data },
        update: data,
        select: { id: true },
      });
    }

    const client = await clerkClient();
    // Clerk merges this patch without resending unrelated metadata.
    await client.users.updateUserMetadata(userId, {
      publicMetadata: {
        onboardingComplete: true,
        ...(parsed.data.preferences ? { onboardingJobPreferences: parsed.data.preferences } : {}),
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error saving onboarding:", error);
    return NextResponse.json({ error: "Could not finish setup. Please try again." }, { status: 500 });
  }
}
