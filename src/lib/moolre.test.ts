import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTransactionStatus, initiateTransfer, verifyCollectionPayment } from "./moolre";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function respond(data: object) {
  fetchMock.mockResolvedValueOnce(Response.json({ status: 1, data }));
}

describe("Moolre with mocked network only", () => {
  it("accepts a matched, settled collection at the issued price", async () => {
    respond({ txstatus: "1", txtype: "1", externalref: "co-test", amount: "25.00", value: "24.37" });
    await expect(verifyCollectionPayment("co-test", 25)).resolves.toEqual({ ok: true, amount: 25 });
  });

  it.each([
    [{ externalref: "co-other", amount: "25" }, "error"],
    [{ externalref: "co-test", txtype: 2, amount: "25" }, "error"],
    [{ externalref: "co-test" }, "error"],
    [{ externalref: "co-test", amount: "23" }, "underpaid"],
    [{ externalref: "co-test", txstatus: "0" }, "pending"],
  ])("rejects insufficient verification: %o", async (response, reason) => {
    respond({ txstatus: 1, ...response });
    await expect(verifyCollectionPayment("co-test", 25)).resolves.toMatchObject({ ok: false, reason });
  });

  it("includes the same durable idempotency key on the transfer request", async () => {
    respond({ txstatus: 0 });
    await expect(initiateTransfer({ amount: "5", receiver: "0000000000", channel: 1, externalref: "wd-test" }))
      .resolves.toMatchObject({ settled: false });
    expect(fetchMock.mock.calls[0][1].headers["Idempotency-Key"]).toBe("wd-test");
  });

  it("won't finalize a payout from the wrong reference or type", async () => {
    respond({ txstatus: "2", txtype: 2, externalref: "wd-other" });
    respond({ txstatus: "2", txtype: 1, externalref: "wd-test" });
    respond({ txstatus: "2", txtype: 2, externalref: "wd-test" });
    await expect(getTransactionStatus("wd-test")).resolves.toEqual({ txstatus: null });
    await expect(getTransactionStatus("wd-test")).resolves.toEqual({ txstatus: null });
    await expect(getTransactionStatus("wd-test")).resolves.toEqual({ txstatus: 2 });
  });
});
