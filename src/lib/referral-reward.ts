import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { getTransactionStatus, initiateTransfer, isMoolreConfigured } from "@/lib/moolre";
import { readEnv } from "@/lib/env";
import { getPostHogClient } from "@/lib/posthog-server";
import { sendRewardCreditedEmail, sendWithdrawalEmail } from "@/lib/transactional-emails";
import { smsRewardCredited } from "@/lib/notify-sms";

// GHS credited to the referrer's in-app earnings balance when their
// referee goes premium. Paid out via Moolre only when they withdraw.
export function getReferralRewardAmount(): number {
  return parseFloat(readEnv("MOOLRE_REFERRAL_REWARD_GHS") || "5");
}

export const MIN_WITHDRAWAL_GHS = 5;

// Called after a subscription activates. Finds the referral that matches
// the new premium user's email and credits the referrer's balance —
// no money moves until the referrer chooses to withdraw. Never throws.
export async function processReferralReward(newPremiumUserId: string): Promise<void> {
  try {
    const referee = await prisma.user.findUnique({
      where: { id: newPremiumUserId },
      select: { email: true },
    });
    if (!referee) return;

    // "pending" = invited, "engaged" = ran their first analysis (bonus
    // credit already given); both are still eligible for the cash reward.
    const referral = await prisma.referral.findFirst({
      where: {
        refereeEmail: referee.email.toLowerCase(),
        status: { in: ["pending", "engaged"] },
      },
      select: { id: true, referrerId: true },
    });
    if (!referral) return;

    // Self-referral guard: never credit a user for their own upgrade.
    if (referral.referrerId === newPremiumUserId) return;

    const amount = getReferralRewardAmount();
    if (!Number.isFinite(amount) || amount <= 0) return;
    const referrer = await prisma.$transaction(async (tx) => {
      const claimed = await tx.referral.updateMany({
        where: { id: referral.id, status: { in: ["pending", "engaged"] } },
        data: { status: "converted", convertedAt: new Date(), rewardStatus: "credited", rewardAmount: amount },
      });
      if (!claimed.count) return null;
      return tx.user.update({
        where: { id: referral.referrerId },
        data: { earningsBalance: { increment: amount } },
        select: { email: true, fullName: true, phone: true, earningsBalance: true },
      });
    });
    if (!referrer) return;

    // The "you just made money" moment — the strongest share trigger we
    // have, delivered on both channels.
    await Promise.all([
      sendRewardCreditedEmail(referrer.email, referrer.fullName, amount, referrer.earningsBalance).catch(() => {}),
      smsRewardCredited(referrer.phone, amount, referrer.earningsBalance),
    ]);

    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: referral.referrerId,
      event: "referral_reward_credited",
      properties: { amount_ghs: amount, referral_id: referral.id },
    });
  } catch (error) {
    console.error("processReferralReward error:", error);
  }
}

export type WithdrawalResult =
  | { ok: true; amount: number; status: "paid" | "processing" }
  | { ok: false; error: string };

// Refund a withdrawal's amount back to the user's balance, but only if
// this caller wins the race to flip the row out of "processing" — a
// concurrent finalize/request path can never double-credit real cash.
async function refundWithdrawal(withdrawalId: string, userId: string, amount: number): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const flipped = await tx.withdrawal.updateMany({
      where: { id: withdrawalId, userId, status: "processing" },
      data: { status: "failed" },
    });
    if (flipped.count !== 1) return false;
    await tx.user.update({
      where: { id: userId },
      data: { earningsBalance: { increment: amount } },
    });
    return true;
  });
}

// Send the user's full earnings balance to their verified MoMo wallet.
// The balance is deducted atomically before the transfer (no double-spend
// across parallel requests) and refunded if the transfer fails outright.
export async function requestWithdrawal(userId: string): Promise<WithdrawalResult> {
  if (!isMoolreConfigured()) {
    return { ok: false, error: "Withdrawals are temporarily unavailable. Please try again later." };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { earningsBalance: true, momoNumber: true, momoChannel: true, email: true, fullName: true },
  });
  if (!user) return { ok: false, error: "Account not found." };

  if (!user.momoNumber || !user.momoChannel) {
    return { ok: false, error: "Add your Mobile Money number in your profile first." };
  }

  const amount = Math.floor(user.earningsBalance * 100) / 100;
  if (amount < MIN_WITHDRAWAL_GHS) {
    return { ok: false, error: `Minimum withdrawal is GHS ${MIN_WITHDRAWAL_GHS}.` };
  }

  // Record and reserve funds atomically before the provider call. Never
  // submit this transfer a second time, even if the first response is lost.
  const momoNumber = user.momoNumber;
  const txRef = `wd-${randomUUID()}`;
  const withdrawal = await prisma.$transaction(async (tx) => {
    const deducted = await tx.user.updateMany({
      where: { id: userId, earningsBalance: { gte: amount } },
      data: { earningsBalance: { decrement: amount } },
    });
    if (!deducted.count) return null;
    return tx.withdrawal.create({
      data: { userId, amount, txRef, momoNumber },
    });
  });
  if (!withdrawal) return { ok: false, error: "Balance changed — please refresh and try again." };

  let finalStatus: number | null = null;
  try {
    const transfer = await initiateTransfer({
      amount: amount.toFixed(2),
      receiver: user.momoNumber,
      channel: user.momoChannel,
      externalref: txRef,
      reference: "CareerOS referral earnings",
    });
    if (transfer.settled) finalStatus = 1;
  } catch (error) {
    // A timeout is not a failure: the provider may still pay.
    console.error("Withdrawal initiation status unknown:", error);
  }
  if (finalStatus !== 1) {
    try {
      finalStatus = (await getTransactionStatus(txRef)).txstatus;
    } catch {
      // Reconcile the same reference later. Do not release funds on silence.
    }
  }

  try {
    if (finalStatus === 2 && await refundWithdrawal(withdrawal.id, userId, amount)) {
      return { ok: false, error: "Transfer failed on the network. Your balance was restored." };
    }
    if (finalStatus === 1) {
      const paid = await prisma.withdrawal.updateMany({
        where: { id: withdrawal.id, userId, status: "processing" },
        data: { status: "paid", paidAt: new Date() },
      });
      if (paid.count) {
        await sendWithdrawalEmail(user.email, user.fullName, amount, user.momoNumber).catch(() => {});
        return { ok: true, amount, status: "paid" };
      }
    }
    const current = await prisma.withdrawal.findUnique({
      where: { id: withdrawal.id },
      select: { status: true },
    });
    if (current?.status === "paid") return { ok: true, amount, status: "paid" };
    if (current?.status === "failed") {
      return { ok: false, error: "Transfer failed on the network. Your balance was restored." };
    }
  } catch (error) {
    console.error("Withdrawal reconciliation will retry:", error);
  }
  return { ok: true, amount, status: "processing" };
}

// Resolve withdrawals stuck in "processing" by checking the transfer's
// final status with Moolre. Called when the user views their referrals.
export async function finalizeProcessingWithdrawals(userId: string): Promise<void> {
  if (!isMoolreConfigured()) return;

  const processing = await prisma.withdrawal.findMany({
    where: { userId, status: "processing" },
    select: { id: true, txRef: true, amount: true },
  });

  for (const w of processing) {
    try {
      const status = await getTransactionStatus(w.txRef);
      if (status.txstatus === 1) {
        await prisma.withdrawal.updateMany({
          where: { id: w.id, status: "processing" },
          data: { status: "paid", paidAt: new Date() },
        });
      } else if (status.txstatus === 2) {
        // Guarded refund — two concurrent page loads can't both credit.
        await refundWithdrawal(w.id, userId, w.amount);
      }
      // txstatus 0 or null: still in flight — leave for the next check.
    } catch (error) {
      console.error(`Finalize withdrawal check failed for ${w.id}:`, error);
    }
  }
}
