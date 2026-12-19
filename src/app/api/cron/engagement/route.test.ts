import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  findUsers: vi.fn(),
  sendReEngagementEmail: vi.fn(),
  sendWeeklyDigestEmail: vi.fn(),
  sendDueFollowUpReminders: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findMany: mocks.findUsers },
  },
}));

vi.mock("@/lib/transactional-emails", () => ({
  sendReEngagementEmail: mocks.sendReEngagementEmail,
  sendWeeklyDigestEmail: mocks.sendWeeklyDigestEmail,
}));

vi.mock("@/lib/follow-up-reminders", () => ({
  sendDueFollowUpReminders: mocks.sendDueFollowUpReminders,
}));

import { GET } from "./route";

describe("engagement cron follow-up reminders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test-cron-secret";
    mocks.findUsers.mockResolvedValue([]);
    mocks.sendDueFollowUpReminders.mockResolvedValue(2);
  });

  it("rejects requests without the cron secret", async () => {
    const response = await GET(new NextRequest("https://careeros.test/api/cron/engagement"));
    expect(response.status).toBe(401);
    expect(mocks.sendDueFollowUpReminders).not.toHaveBeenCalled();
  });

  it("sends due follow-up reminders through the engagement cron", async () => {
    const response = await GET(
      new NextRequest("https://careeros.test/api/cron/engagement", {
        headers: { authorization: "Bearer test-cron-secret" },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.sendDueFollowUpReminders).toHaveBeenCalledTimes(1);
    expect(body.emailsSent.followUp).toBe(2);
  });
});
