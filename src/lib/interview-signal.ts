import { Redis } from "@upstash/redis";
import { getUpstashRedisConfig, hasUpstashRedisConfigured } from "./env";

export const SIGNAL_TYPES = ["hello", "offer", "answer", "ice", "bye"] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

export type InterviewSignal = {
  seq: number;
  peerId: string;
  type: SignalType;
  payload: unknown;
  ts: number;
};

const SIGNAL_TTL_SEC = 60 * 60 * 2;
const SIGNAL_MAX = 250;
const PAYLOAD_MAX_CHARS = 12_000;

let redisClient: Redis | null = null;

function getRedis(): Redis | null {
  if (!hasUpstashRedisConfigured()) return null;
  if (redisClient) return redisClient;
  const config = getUpstashRedisConfig();
  redisClient = new Redis({ url: config.url!, token: config.token! });
  return redisClient;
}

type MemoryBucket = { signals: InterviewSignal[]; expiresAt: number };

declare global {
  var __careerosInterviewSignals__: Map<string, MemoryBucket> | undefined;
}

function memoryStore(): Map<string, MemoryBucket> {
  if (!globalThis.__careerosInterviewSignals__) {
    globalThis.__careerosInterviewSignals__ = new Map();
  }
  return globalThis.__careerosInterviewSignals__;
}

function redisKey(roomCode: string): string {
  // Separate from the legacy JSON-string key; a running legacy pilot should
  // start fresh rooms when switching to this list format.
  return `interview:sig:v2:${roomCode}`;
}

export function isSignalType(value: string): value is SignalType {
  return (SIGNAL_TYPES as readonly string[]).includes(value);
}

export function shouldCreateOffer(myPeerId: string, theirPeerId: string): boolean {
  return myPeerId > theirPeerId;
}

export function parseIncomingSignal(body: unknown): { peerId: string; type: SignalType; payload: unknown } | null {
  if (!body || typeof body !== "object") return null;
  const rec = body as Record<string, unknown>;
  const peerId = typeof rec.peerId === "string" ? rec.peerId.trim() : "";
  const type = typeof rec.type === "string" ? rec.type.trim() : "";
  if (!peerId || peerId.length > 80) return null;
  if (!isSignalType(type)) return null;
  const payload: unknown = rec.payload ?? null;
  try {
    const encoded = JSON.stringify(payload);
    if (encoded.length > PAYLOAD_MAX_CHARS) return null;
  } catch {
    return null;
  }
  return { peerId, type, payload };
}

// Allocate the cursor and append as one Redis operation. Computing the
// cursor in the caller (or using INCR and RPUSH in separate requests) can
// lose a signal or append it after a newer cursor has already been read.
const APPEND_SIGNAL = `
local last = redis.call("LINDEX", KEYS[1], -1)
local previous = last and tonumber(string.match(last, '^{"seq":(%d+),')) or 0
local seq = math.max(tonumber(ARGV[2]), previous + 1)
local row = '{"seq":' .. string.format('%.0f', seq) .. ',' .. string.sub(ARGV[1], 2)
redis.call("RPUSH", KEYS[1], row)
redis.call("LTRIM", KEYS[1], -tonumber(ARGV[3]), -1)
redis.call("EXPIRE", KEYS[1], tonumber(ARGV[4]))
return seq
`;

function getSharedRedis(): Redis | null {
  const redis = getRedis();
  if (!redis && (process.env.VERCEL === "1" || process.env.NODE_ENV === "production")) {
    throw new Error("Shared Redis is required for deployed interview signaling.");
  }
  return redis;
}

export async function appendInterviewSignal(
  roomCode: string,
  input: { peerId: string; type: SignalType; payload: unknown },
): Promise<InterviewSignal> {
  const code = roomCode.toUpperCase();
  const row = { peerId: input.peerId, type: input.type, payload: input.payload ?? null, ts: Date.now() };
  const redis = getSharedRedis();
  if (redis) {
    const args = [JSON.stringify(row), row.ts, SIGNAL_MAX, SIGNAL_TTL_SEC];
    const seq = await redis.eval<typeof args, number>(APPEND_SIGNAL, [redisKey(code)], args);
    if (!Number.isSafeInteger(seq) || seq < 1) throw new Error("Interview signal was not acknowledged.");
    return { ...row, seq };
  }

  // Local only. The read, append and trim complete synchronously, so two
  // pending promises cannot overwrite each other's changes.
  const store = memoryStore();
  const bucket = store.get(code);
  const signals = bucket && bucket.expiresAt > row.ts ? bucket.signals : [];
  const seq = Math.max(row.ts, (signals.at(-1)?.seq ?? 0) + 1);
  const next = { ...row, seq };
  store.set(code, {
    signals: [...signals, next].slice(-SIGNAL_MAX),
    expiresAt: row.ts + SIGNAL_TTL_SEC * 1000,
  });
  return next;
}

export async function listInterviewSignals(roomCode: string, afterSeq = 0): Promise<InterviewSignal[]> {
  const code = roomCode.toUpperCase();
  const redis = getSharedRedis();
  if (redis) {
    const rows = await redis.lrange<unknown>(redisKey(code), 0, -1);
    return rows.map(parseStoredSignal).filter((item): item is InterviewSignal => !!item && item.seq > afterSeq);
  }
  const bucket = memoryStore().get(code);
  return bucket && bucket.expiresAt > Date.now()
    ? bucket.signals.filter((item) => item.seq > afterSeq)
    : [];
}

function parseStoredSignal(value: unknown): InterviewSignal | null {
  if (typeof value === "string") {
    try {
      return asSignal(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return asSignal(value);
}

function asSignal(value: unknown): InterviewSignal | null {
  if (!value || typeof value !== "object") return null;
  const rec = value as Record<string, unknown>;
  if (typeof rec.seq !== "number" || typeof rec.peerId !== "string" || !isSignalType(String(rec.type))) {
    return null;
  }
  return {
    seq: rec.seq,
    peerId: rec.peerId,
    type: rec.type as SignalType,
    payload: rec.payload,
    ts: typeof rec.ts === "number" ? rec.ts : Date.now(),
  };
}
