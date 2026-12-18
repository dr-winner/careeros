import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const raw = vi.fn();
  const update = vi.fn();
  const execute = vi.fn();
  const transaction = vi.fn((fn) => fn({ $queryRaw: raw, user: { update } }));
  return { raw, update, execute, transaction };
});
const notices = vi.hoisted(() => ({ mail: vi.fn(), sms: vi.fn(), reward: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { $queryRaw: db.raw, $executeRaw: db.execute, $transaction: db.transaction } }));
vi.mock("@/lib/referral-reward", () => ({ processReferralReward: notices.reward }));
vi.mock("@/lib/transactional-emails", () => ({ sendPremiumActivatedEmail: notices.mail }));
vi.mock("@/lib/notify-sms", () => ({ smsPremiumActivated: notices.sms }));

import { applyPaymentReceipt, createPaymentReceipt, findPaymentReceipt, periodEnd } from "./subscription";

beforeEach(() => {
  vi.clearAllMocks();
  db.raw.mockReset();
  db.update.mockReset();
});

describe("payment receipts", () => {
  it("persists a random id and original checkout amount before payment", async () => {
    const ref = await createPaymentReceipt("u123", "annual", "199.25");
    expect(ref).toMatch(/^co-u123-a-[a-f0-9]{24}$/);
    expect(db.execute.mock.calls[0].slice(1)).toEqual([ref, "u123", "annual", 199.25]);
    await expect(createPaymentReceipt("u123", "monthly", "25.001")).rejects.toThrow("Invalid checkout price");
    expect(db.execute).toHaveBeenCalledTimes(1);
  });

  it("doesn't infer payment ownership or privilege from the reference", async () => {
    db.raw.mockResolvedValueOnce([]);
    await expect(findPaymentReceipt("co-u123-1720000000000")).resolves.toBeNull();
  });

  it("does not extend twice or resend notifications on a duplicate event", async () => {
    db.raw.mockResolvedValueOnce([{ userId: "u123", billingCycle: "monthly" }]);
    db.raw.mockResolvedValueOnce([{ subscriptionStatus: "active", currentPeriodEnd: new Date("2099-11-30T00:00Z") }]);
    db.raw.mockResolvedValueOnce([]);
    db.update.mockResolvedValueOnce({ id: "u123", email: "test@example.org", fullName: "Test", phone: null });
    await expect(applyPaymentReceipt("co-test")).resolves.toBe("applied");
    await expect(applyPaymentReceipt("co-test")).resolves.toBe("already_applied");
    expect(db.update).toHaveBeenCalledTimes(1);
    expect(db.update.mock.calls[0][0].data.currentPeriodEnd).toEqual(new Date("2099-12-30T00:00Z"));
    expect(notices.mail).toHaveBeenCalledTimes(1);
    expect(notices.reward).toHaveBeenCalledTimes(1);
  });

  it("preserves lifetime access", async () => {
    db.raw.mockResolvedValueOnce([{ userId: "u123", billingCycle: "monthly" }]);
    db.raw.mockResolvedValueOnce([{ subscriptionStatus: "lifetime", currentPeriodEnd: null }]);
    await expect(applyPaymentReceipt("co-test")).resolves.toBe("lifetime_unchanged");
    expect(db.update).not.toHaveBeenCalled();
    expect(notices.mail).not.toHaveBeenCalled();
  });

  it("bubbles a DB failure so receipt claim can roll back and callback can retry", async () => {
    db.raw.mockResolvedValueOnce([{ userId: "u123", billingCycle: "monthly" }]);
    db.raw.mockResolvedValueOnce([{ subscriptionStatus: null, currentPeriodEnd: null }]);
    db.update.mockRejectedValueOnce(new Error("database unavailable"));
    await expect(applyPaymentReceipt("co-test")).rejects.toThrow("database unavailable");
    expect(notices.mail).not.toHaveBeenCalled();
  });

  it("clamps month-end renewals", () => {
    expect(periodEnd(new Date("2028-01-31T12:30Z"), "monthly")).toEqual(new Date("2028-02-29T12:30Z"));
    expect(periodEnd(new Date("2028-02-29T12:30Z"), "annual")).toEqual(new Date("2029-02-28T12:30Z"));
  });
});
