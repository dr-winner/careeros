import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const findUser = vi.fn();
  const userUpdate = vi.fn();
  const reserve = vi.fn();
  const updateWithdrawal = vi.fn();
  const createWithdrawal = vi.fn();
  const findWithdrawal = vi.fn();
  const findWithdrawals = vi.fn();
  const transfer = vi.fn();
  const status = vi.fn();
  const mail = vi.fn();
  const capture = vi.fn();
  const tx = {
    user: { updateMany: reserve, update: userUpdate },
    withdrawal: { updateMany: updateWithdrawal, create: createWithdrawal },
  };
  const transaction = vi.fn((fn) => fn(tx));
  return { findUser, userUpdate, reserve, updateWithdrawal, createWithdrawal, findWithdrawal, findWithdrawals, transfer, status, mail, capture, transaction };
});
vi.mock("@/lib/db", () => ({ prisma: {
  $transaction: mocks.transaction,
  user: { findUnique: mocks.findUser },
  withdrawal: { updateMany: mocks.updateWithdrawal, findUnique: mocks.findWithdrawal, findMany: mocks.findWithdrawals },
} }));
vi.mock("@/lib/moolre", () => ({ getTransactionStatus: mocks.status, initiateTransfer: mocks.transfer, isMoolreConfigured: () => true }));
vi.mock("@/lib/transactional-emails", () => ({ sendWithdrawalEmail: mocks.mail, sendRewardCreditedEmail: vi.fn() }));
vi.mock("@/lib/notify-sms", () => ({ smsRewardCredited: vi.fn() }));
vi.mock("@/lib/posthog-server", () => ({ getPostHogClient: () => ({ capture: mocks.capture }) }));

import { finalizeProcessingWithdrawals, requestWithdrawal } from "./referral-reward";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findUser.mockResolvedValue({ earningsBalance: 5, momoNumber: "0000000000", momoChannel: 1, email: "test@example.org" });
  mocks.reserve.mockResolvedValue({ count: 1 });
  mocks.createWithdrawal.mockResolvedValue({ id: "wd-row" });
  mocks.status.mockResolvedValue({ txstatus: null });
  mocks.updateWithdrawal.mockResolvedValue({ count: 1 });
  mocks.findWithdrawal.mockResolvedValue({ status: "processing" });
  mocks.findWithdrawals.mockResolvedValue([{ id: "wd-row", txRef: "wd-test", amount: 5 }]);
  mocks.mail.mockResolvedValue(undefined);
});

describe("withdrawal reconciliation without any provider calls", () => {
  it("never refunds or resubmits a transfer that timed out without a final result", async () => {
    mocks.transfer.mockRejectedValueOnce(new Error("lost response"));
    await expect(requestWithdrawal("user")).resolves.toEqual({ ok: true, amount: 5, status: "processing" });
    expect(mocks.transfer).toHaveBeenCalledTimes(1);
    const sameReference = mocks.createWithdrawal.mock.calls[0][0].data.txRef;
    expect(mocks.transfer.mock.calls[0][0].externalref).toBe(sameReference);
    expect(mocks.status).toHaveBeenCalledWith(sameReference);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.mail).not.toHaveBeenCalled();
  });

  it("does not initiate a provider payout when the reservation lost the race", async () => {
    mocks.reserve.mockResolvedValueOnce({ count: 0 });
    await expect(requestWithdrawal("user")).resolves.toMatchObject({ ok: false });
    expect(mocks.createWithdrawal).not.toHaveBeenCalled();
    expect(mocks.transfer).not.toHaveBeenCalled();
  });

  it("does not initiate a provider payout when transaction creation fails", async () => {
    mocks.createWithdrawal.mockRejectedValueOnce(new Error("DB unavailable"));
    await expect(requestWithdrawal("user")).rejects.toThrow("DB unavailable");
    expect(mocks.transfer).not.toHaveBeenCalled();
  });

  it("only returns the reserved balance once on a verified final failure", async () => {
    mocks.updateWithdrawal.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    mocks.status.mockResolvedValue({ txstatus: 2 });
    await finalizeProcessingWithdrawals("user");
    await finalizeProcessingWithdrawals("user");
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
    expect(mocks.userUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.userUpdate).toHaveBeenCalledWith({
      where: { id: "user" }, data: { earningsBalance: { increment: 5 } },
    });
    expect(mocks.transfer).not.toHaveBeenCalled();
  });

  it("marks a confirmed unknown-response transfer as paid without submitting again", async () => {
    mocks.transfer.mockRejectedValueOnce(new Error("timeout"));
    mocks.status.mockResolvedValueOnce({ txstatus: 1 });
    await expect(requestWithdrawal("user")).resolves.toEqual({ ok: true, amount: 5, status: "paid" });
    expect(mocks.transfer).toHaveBeenCalledTimes(1);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });
});
