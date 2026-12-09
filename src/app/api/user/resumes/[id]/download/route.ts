import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { readResumeFile } from "@/lib/storage";

const noStore = { "Cache-Control": "private, no-store" };
const notFound = () => Response.json({ error: "Resume file not found" }, { status: 404, headers: noStore });

function attachmentHeader(name: string | null) {
  const normalized = (name || "resume").replace(/[^a-zA-Z0-9._-]/g, "-").slice(-180);
  return `attachment; filename="${normalized}"`;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: noStore });

    const { id } = await params;
    const resume = await prisma.resume.findFirst({
      where: { id, user: { clerkId: userId } },
      select: { fileUrl: true, originalName: true },
    });
    // Same response for a missing or another account's document.
    if (!resume?.fileUrl) return notFound();

    const stream = await readResumeFile(resume.fileUrl);
    if (!stream) return notFound();
    return new Response(stream, {
      headers: {
        ...noStore,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": attachmentHeader(resume.originalName),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    console.error("CV download failed");
    return Response.json({ error: "The original file could not be downloaded. Please try again." }, { status: 503, headers: noStore });
  }
}
