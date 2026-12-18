import { NextRequest, NextResponse } from "next/server";
import { applyPaymentReceipt, findPaymentReceipt } from "@/lib/subscription";
import { verifyCollectionPayment } from "@/lib/moolre";

// The callback never grants access on its own. Look up an issued receipt
// first and confirm its exact reference and price server-to-server.
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const callbackCode = body?.code;
    const event = body?.data?.event ?? body?.event;
    if (!["P01", "PV05", "PV02", "SS01"].includes(callbackCode) && event !== "payment.succeeded") {
      return NextResponse.json({ received: true });
    }

    // Accept the older per-payment callback and current paginated delivery.
    const hooks: unknown[] = Array.isArray(body?.data?.hooks) ? body.data.hooks : [];
    if (hooks.length > 50) return NextResponse.json({ error: "Callback page too large" }, { status: 413 });
    const candidates = [body?.data?.externalref, ...hooks.map((hook) =>
      (hook as { data?: { externalref?: unknown } } | null)?.data?.externalref
    )];
    let activated = false;
    let retry = false;
    for (const ref of new Set(candidates)) {
      if (typeof ref !== "string") continue;
      const receipt = await findPaymentReceipt(ref);
      if (!receipt || receipt.appliedAt) continue;

      const verification = await verifyCollectionPayment(ref, Number(receipt.expectedAmount));
      if (!verification.ok) {
        if (verification.reason === "error" || verification.reason === "pending") retry = true;
        continue;
      }
      if (await applyPaymentReceipt(ref) === "applied") activated = true;
    }
    if (retry) return NextResponse.json({ error: "Verification unavailable" }, { status: 503 });
    return NextResponse.json({ received: true, activated });
  } catch {
    console.error("Moolre callback could not complete verification or activation");
    return NextResponse.json({ error: "Activation failed, retry" }, { status: 500 });
  }
}
