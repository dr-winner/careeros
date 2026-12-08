import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appendInterviewSignal, isSignalType, listInterviewSignals, parseIncomingSignal, shouldCreateOffer, type InterviewSignal } from "./interview-signal";

describe("interview-signal", () => {
  it("accepts known signal types", () => {
    expect(isSignalType("hello")).toBe(true);
    expect(isSignalType("offer")).toBe(true);
    expect(isSignalType("ice")).toBe(true);
    expect(isSignalType("hack")).toBe(false);
  });

  it("picks a deterministic offerer so both peers do not glare", () => {
    expect(shouldCreateOffer("bbb", "aaa")).toBe(true);
    expect(shouldCreateOffer("aaa", "bbb")).toBe(false);
  });

  it("rejects malformed or oversized signal bodies", () => {
    expect(parseIncomingSignal(null)).toBeNull();
    expect(parseIncomingSignal({ peerId: "p1", type: "nope" })).toBeNull();
    expect(parseIncomingSignal({ peerId: "", type: "hello" })).toBeNull();
    const ok = parseIncomingSignal({ peerId: "p1", type: "hello", payload: { name: "Ada" } });
    expect(ok).toEqual({ peerId: "p1", type: "hello", payload: { name: "Ada" } });
  });
});

const redis = vi.hoisted(() => ({
  configured: false,
  eval: vi.fn(),
  lrange: vi.fn(),
}));

vi.mock("./env", () => ({
  hasUpstashRedisConfigured: () => redis.configured,
  getUpstashRedisConfig: () => ({ url: "https://fixture.invalid", token: "fixture" }),
}));

vi.mock("@upstash/redis", () => ({
  Redis: class FixtureRedis {
    eval = redis.eval;
    lrange = redis.lrange;
  },
}));

describe("interview signal storage", () => {
  beforeEach(() => {
    redis.configured = false;
    redis.eval.mockReset();
    redis.lrange.mockReset();
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("VERCEL", "");
    globalThis.__careerosInterviewSignals__?.clear();
  });

  afterEach(() => vi.unstubAllEnvs());

  it("retains overlapping local writes in increasing order and scopes polling cursors", async () => {
    const inputs = Array.from({ length: 64 }, (_, index) => ({
      peerId: String(index),
      type: "ice" as const,
      payload: { index },
    }));
    const written = await Promise.all(inputs.map((input) => appendInterviewSignal("room", input)));
    expect(new Set(written.map((item) => item.seq)).size).toBe(inputs.length);
    expect(await listInterviewSignals("ROOM")).toEqual(written);
    expect(await listInterviewSignals("room", written[60].seq)).toEqual(written.slice(61));
    expect(await listInterviewSignals("another-room")).toEqual([]);
  });

  it("sends each shared write as a single atomic command and can read JSON and decoded rows", async () => {
    redis.configured = true;
    const rows: InterviewSignal[] = [];
    redis.eval.mockImplementation(async (_script, _keys, args: [string, number]) => {
      const seq = Math.max(args[1], (rows.at(-1)?.seq ?? 0) + 1);
      rows.push({ seq, ...JSON.parse(args[0]) });
      return seq;
    });
    redis.lrange.mockImplementation(async () => [JSON.stringify(rows[0]), rows[1]]);
    const written = await Promise.all(["one", "two"].map((peerId) =>
      appendInterviewSignal("room", { peerId, type: "hello", payload: { seat: peerId } }),
    ));
    expect(redis.eval).toHaveBeenCalledTimes(2);
    expect(redis.lrange).not.toHaveBeenCalled();
    const [script, keys, args] = redis.eval.mock.calls[0];
    expect(script).toContain('redis.call("RPUSH", KEYS[1], row)');
    expect(script).toContain('redis.call("LTRIM", KEYS[1]');
    expect(script).toContain('redis.call("EXPIRE", KEYS[1]');
    expect(keys).toEqual(["interview:sig:v2:ROOM"]);
    expect(args.slice(2)).toEqual([250, 7200]);
    expect(written[1].seq).toBeGreaterThan(written[0].seq);
    expect(await listInterviewSignals("ROOM")).toEqual(written);
    expect(await listInterviewSignals("ROOM", written[0].seq)).toEqual(written.slice(1));
  });

  it("rejects a deployment without shared Redis and never masks a Redis outage", async () => {
    vi.stubEnv("VERCEL", "1");
    const input = { peerId: "peer", type: "bye" as const, payload: null };
    await expect(appendInterviewSignal("room", input)).rejects.toThrow("Shared Redis");
    await expect(listInterviewSignals("room")).rejects.toThrow("Shared Redis");
    redis.configured = true;
    redis.eval.mockRejectedValue(new Error("fixture Redis outage"));
    redis.lrange.mockRejectedValue(new Error("fixture Redis outage"));
    await expect(appendInterviewSignal("room", input)).rejects.toThrow("fixture Redis outage");
    await expect(listInterviewSignals("room")).rejects.toThrow("fixture Redis outage");
    expect(globalThis.__careerosInterviewSignals__?.has("ROOM")).toBeFalsy();
  });
});
