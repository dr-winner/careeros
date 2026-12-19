import { describe, expect, it } from "vitest";
import { updateApplicationSchema } from "./validation";

describe("application follow-up updates", () => {
  it("accepts mark followed up, snooze, and a user-set follow-up date", () => {
    expect(updateApplicationSchema.parse({ followUpAction: "mark_followed_up" }).followUpAction).toBe(
      "mark_followed_up",
    );
    expect(updateApplicationSchema.parse({ followUpAction: "snooze" }).followUpAction).toBe("snooze");
    const parsed = updateApplicationSchema.parse({ followUpDueAt: "2026-12-20T09:00:00.000Z" });
    expect(parsed.followUpDueAt).toBeInstanceOf(Date);
    expect(updateApplicationSchema.parse({ followUpDueAt: null }).followUpDueAt).toBeNull();
  });

  it("rejects an invalid follow-up date", () => {
    expect(() => updateApplicationSchema.parse({ followUpDueAt: "not-a-date" })).toThrow();
  });
});
