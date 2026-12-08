import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { applyPaymentReceipt, findPaymentReceipt } from "@/lib/subscription";
import { verifyCollectionPayment } from "@/lib/moolre";
import { checkRateLimit, getRateLimitHeaders } from "@/lib/ratelimit";

export async function POST(request: NextRequest) {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const rl = await checkRateLimit("payment-verify", { max: 30, window: "1 m" }, clerkId);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please wait a moment." },
        { status: 429, headers: getRateLimitHeaders(rl) },
      );
    }

    const { ref } = await request.json().catch(() => ({})) ?? {};
    if (typeof ref !== "string" || !ref.startsWith("co-") || ref.length > 103) {
      return NextResponse.json({ error: "Invalid payment reference" }, { status: 400 });
    }
    const user = await prisma.user.findUnique({ where: { clerkId }, select: { id: true, isPremium: true } });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const receipt = await findPaymentReceipt(ref);
    if (!receipt || receipt.userId !== user.id) {
      return NextResponse.json(
        { error: "This payment can’t be confirmed automatically. If you were charged, contact support@careeros.live with your payment reference." },
        { status: 404 },
      );
    }
    if (receipt.appliedAt) {
      return NextResponse.json({ isPremium: user.isPremium, message: "This payment has already been applied." });
    }

    const verification = await verifyCollectionPayment(ref, Number(receipt.expectedAmount));
    if (!verification.ok) {
      switch (verification.reason) {
        case "pending":
          return NextResponse.json({ isPremium: false, pending: true, message: "Moolre is still confirming your payment." });
        case "underpaid":
          return NextResponse.json({ error: "The amount paid does not cover the selected plan. Contact support@careeros.live with your payment reference." }, { status: 400 });
        case "failed":
          return NextResponse.json({ isPremium: false, pending: false, message: "Moolre reports this payment did not complete. If money left your wallet, contact support with your payment reference." });
        default:
          return NextResponse.json({ error: "We couldn't confirm the payment. Please try again in a moment." }, { status: 503 });
      }
    }
    await applyPaymentReceipt(ref);
    return NextResponse.json({ isPremium: true, message: "Payment confirmed." });
  } catch {
    console.error("CareerOS payment verification could not complete");
    return NextResponse.json({ error: "Verification failed. Please try again." }, { status: 500 });
  }
}
