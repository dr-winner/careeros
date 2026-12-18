import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getDbUser } from "@/lib/auth";
import { deleteResumeFile } from "@/lib/storage";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const dbUser = await getDbUser();

    if (!dbUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const resume = await prisma.resume.findFirst({
      where: {
        id,
        userId: dbUser.id,
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (!resume) {
      return NextResponse.json({ error: "Resume not found" }, { status: 404 });
    }

    await prisma.$transaction([
      prisma.resume.updateMany({
        where: { userId: dbUser.id },
        data: { isPrimary: false },
      }),
      prisma.resume.update({
        where: { id: resume.id },
        data: { isPrimary: true },
      }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error setting primary resume:", error);
    return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const dbUser = await getDbUser();

    if (!dbUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const resume = await prisma.resume.findFirst({
      where: { id, userId: dbUser.id },
      select: { id: true, fileUrl: true },
    });

    if (!resume) {
      return NextResponse.json({ error: "Resume not found" }, { status: 404 });
    }

    if (resume.fileUrl) {
      try {
        await deleteResumeFile(resume.fileUrl);
      } catch {
        // Keep the metadata when storage cannot confirm deletion so the
        // user can retry and an operator can still locate the object.
        console.error("CV storage deletion did not complete");
        return NextResponse.json(
          { error: "The original file could not be deleted. Please try again." },
          { status: 503 },
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      const deleted = await tx.resume.delete({
        where: { id: resume.id, userId: dbUser.id, fileUrl: resume.fileUrl },
        select: { isPrimary: true },
      });

      if (deleted.isPrimary) {
        const next = await tx.resume.findFirst({
          where: { userId: dbUser.id },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { id: true },
        });
        if (next) {
          await tx.resume.update({ where: { id: next.id }, data: { isPrimary: true } });
        }
      }
    });

    return NextResponse.json({ success: true });
  } catch {
    console.error("CV record deletion did not complete");
    return NextResponse.json({ error: "Could not finish deleting the CV. Please try again." }, { status: 500 });
  }
}
