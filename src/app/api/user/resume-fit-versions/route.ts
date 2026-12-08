import { NextResponse } from "next/server";
import { getDbUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";

const noStore = { headers: { "Cache-Control": "private, no-store" } };

export async function GET() {
  try {
    const userId = await getDbUserId();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401, ...noStore });
    const records = await prisma.resume.findMany({
      where: { userId },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: { id: true, originalName: true, versionLabel: true, skills: { select: { skillName: true } } },
    });
    return NextResponse.json({ versions: records.map((resume, index) => ({
      id: resume.id,
      label: resume.versionLabel || resume.originalName || `CV version ${index + 1}`,
      skills: resume.skills.map((skill) => skill.skillName),
    })) }, noStore);
  } catch {
    return NextResponse.json({ error: "Could not load CV versions." }, { status: 500, ...noStore });
  }
}
