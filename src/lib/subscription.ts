import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { processReferralReward } from "@/lib/referral-reward";
import { sendPremiumActivatedEmail } from "@/lib/transactional-emails";
import { smsPremiumActivated } from "@/lib/notify-sms";

type Plan = "monthly" | "annual" | "lifetime";
type Receipt = { externalRef: string; userId: string; billingCycle: Plan; expectedAmount: number; appliedAt: Date | null };

export async function createPaymentReceipt(userId: string, billingCycle: Exclude<Plan, "lifetime">, configuredAmount: string): Promise<string> {
  const amount = Number(configuredAmount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 9999999999.99 || !/^\d+(?:\.\d{1,2})?$/.test(configuredAmount)) {
    throw new Error("Invalid checkout price");
  }
  const externalRef = `co-${userId}-${billingCycle === "annual" ? "a" : "m"}-${randomBytes(12).toString("hex")}`;
  await prisma.$executeRaw`
    INSERT INTO "BillingReceipt" ("externalRef", "userId", "billingCycle", "expectedAmount")
    VALUES (${externalRef}, ${userId}, ${billingCycle}, ${amount})
  `;
  return externalRef;
}

export async function findPaymentReceipt(externalRef: string): Promise<Receipt | null> {
  if (!/^co-[a-zA-Z0-9-]{3,100}$/.test(externalRef)) return null;
  const [row] = await prisma.$queryRaw<Receipt[]>`
    SELECT "externalRef", "userId", "billingCycle", "expectedAmount"::float8, "appliedAt"
    FROM "BillingReceipt" WHERE "externalRef" = ${externalRef}
  `;
  return row ?? null;
}

// Add calendar months, clamping dates that don't exist in the destination month.
export function periodEnd(start: Date, billingCycle: Exclude<Plan, "lifetime">): Date {
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + (billingCycle === "annual" ? 12 : 1));
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}

export async function applyPaymentReceipt(externalRef: string): Promise<"applied" | "already_applied" | "lifetime_unchanged"> {
  const result = await prisma.$transaction(async (tx) => {
    // Claim by exact reference in the same transaction as entitlement.
    const [receipt] = await tx.$queryRaw<Receipt[]>`
      UPDATE "BillingReceipt" SET "appliedAt" = CURRENT_TIMESTAMP
      WHERE "externalRef" = ${externalRef} AND "appliedAt" IS NULL
      RETURNING "userId", "billingCycle"
    `;
    if (!receipt) return { status: "already_applied" } as const;
    // Serialize two distinct successful payments for the same account.
    const [existing] = await tx.$queryRaw<{ subscriptionStatus: string | null; currentPeriodEnd: Date | null }[]>`
      SELECT "subscriptionStatus", "currentPeriodEnd" FROM "User"
      WHERE "id" = ${receipt.userId} FOR UPDATE
    `;
    if (!existing) throw new Error("Billing account not found");
    if (existing.subscriptionStatus === "lifetime") return { status: "lifetime_unchanged" } as const;
    const now = new Date();
    const start = existing.currentPeriodEnd && existing.currentPeriodEnd > now ? existing.currentPeriodEnd : now;
    const lifetime = receipt.billingCycle === "lifetime";
    const end = receipt.billingCycle === "lifetime" ? null : periodEnd(start, receipt.billingCycle);
    const user = await tx.user.update({
      where: { id: receipt.userId },
      data: {
        isPremium: true,
        premiumSince: now,
        subscriptionStatus: lifetime ? "lifetime" : "active",
        billingCycle: lifetime ? null : receipt.billingCycle,
        currentPeriodEnd: end,
      },
      select: { id: true, email: true, fullName: true, phone: true },
    });
    return { status: "applied", user, billingCycle: receipt.billingCycle } as const;
  });
  if (result.status === "applied") {
    const { user, billingCycle } = result;
    await Promise.allSettled([
      sendPremiumActivatedEmail(user.email, user.fullName, billingCycle),
      smsPremiumActivated(user.phone),
      processReferralReward(user.id),
    ]);
  }
  return result.status;
}
