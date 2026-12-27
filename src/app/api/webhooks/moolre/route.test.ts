import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ find: vi.fn(), apply: vi.fn(), verify: vi.fn() }));
vi.mock("@/lib/subscription", () => ({ findPaymentReceipt: mocks.find, applyPaymentReceipt: mocks.apply }));
vi.mock("@/lib/moolre", () => ({ verifyCollectionPayment: mocks.verify }));
import { POST } from "./route";

const call = (body: object) => POST(new NextRequest("https://example.test/api/webhooks/moolre", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.find.mockResolvedValue({ expectedAmount: 25, appliedAt: null });
  mocks.verify.mockResolvedValue({ ok: true, amount: 25 });
  mocks.apply.mockResolvedValue("applied");
});

it("accepts a hosted-link callback and verifies provider status before activating", async () => {
  const resp = await call({ code: "PV05", data: { externalref: "co-test" } });
  expect(await resp.json()).toMatchObject({ activated: true });
  expect(mocks.verify).toHaveBeenCalledWith("co-test", 25);
  expect(mocks.apply).toHaveBeenCalledOnce();
});

it("does not query the provider for a paid or unknown reference", async () => {
  mocks.find.mockResolvedValueOnce(null).mockResolvedValueOnce({ appliedAt: new Date() });
  const resp = await call({ code: "P01", data: { hooks: [
    { data: { externalref: "co-unknown" } }, { data: { externalref: "co-applied" } },
  ] } });
  expect(resp.status).toBe(200);
  expect(mocks.verify).not.toHaveBeenCalled();
  expect(mocks.apply).not.toHaveBeenCalled();
});

it("dedupes a batch reference, and asks for retry after an unknown lookup outcome", async () => {
  mocks.verify.mockResolvedValue({ ok: false, reason: "error" });
  const resp = await call({ code: "P01", data: { hooks: [
    { data: { externalref: "co-pending" } }, { data: { externalref: "co-pending" } },
  ] } });
  expect(resp.status).toBe(503);
  expect(mocks.verify).toHaveBeenCalledOnce();
  expect(mocks.apply).not.toHaveBeenCalled();
});
