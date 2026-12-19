import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUsers: vi.fn(),
  updateMany: vi.fn(),
  sendFollowUpReminderEmail: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findMany: mocks.findUsers },
    application: { updateMany: mocks.updateMany },
  },
}));

vi.mock("@/lib/transactional-emails", () => ({
  sendFollowUpReminderEmail: mocks.sendFollowUpReminderEmail,
}));

import { sendDueFollowUpReminders } from "./follow-up-reminders";

const NOW = new Date("2026-12-10T09:00:00.000Z");
const APPLIED_AT = new Date("2026-12-01T09:00:00.000Z");
const CV_MARKER = "UNIQUE_CV_MARKER Ama kept this curriculum vitae only in the resume record";

function dueApplication(overrides: Record<string, unknown> = {}) {
  return {
    id: "app-due",
    status: "Applied",
    appliedAt: APPLIED_AT,
    followedUpAt: null,
    followUpDueAt: null,
    followUpSnoozedUntil: null,
    followUpReminderSentAt: null,
    jobTitle: "Market operations lead",
    companyName: "Osu Provisions",
    ...overrides,
  };
}

describe("sendDueFollowUpReminders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.sendFollowUpReminderEmail.mockResolvedValue({ success: true });
  });

  it("emails the job seeker once and stamps the due applications", async () => {
    mocks.findUsers.mockResolvedValueOnce([
      {
        id: "user-1",
        email: "ama@example.test",
        fullName: "Ama Mensah",
        applications: [dueApplication()],
      },
    ]);

    const sent = await sendDueFollowUpReminders(NOW);

    expect(sent).toBe(1);
    expect(mocks.sendFollowUpReminderEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendFollowUpReminderEmail).toHaveBeenCalledWith(
      "ama@example.test",
      "Ama Mensah",
      [{ jobTitle: "Market operations lead", companyName: "Osu Provisions" }],
    );
    expect(JSON.stringify(mocks.sendFollowUpReminderEmail.mock.calls)).not.toContain(CV_MARKER);
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["app-due"] } },
      data: { followUpReminderSentAt: NOW },
    });
  });

  it("does not re-email a follow-up that was already reminded this cycle", async () => {
    mocks.findUsers.mockResolvedValueOnce([
      {
        id: "user-1",
        email: "ama@example.test",
        fullName: "Ama Mensah",
        applications: [dueApplication({ followUpReminderSentAt: NOW })],
      },
    ]);

    const sent = await sendDueFollowUpReminders(NOW);

    expect(sent).toBe(0);
    expect(mocks.sendFollowUpReminderEmail).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("does not stamp applications when the email send fails", async () => {
    mocks.findUsers.mockResolvedValueOnce([
      {
        id: "user-1",
        email: "ama@example.test",
        fullName: "Ama Mensah",
        applications: [dueApplication()],
      },
    ]);
    mocks.sendFollowUpReminderEmail.mockResolvedValueOnce({ success: false });

    const sent = await sendDueFollowUpReminders(NOW);

    expect(sent).toBe(0);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("skips users without an email address", async () => {
    mocks.findUsers.mockResolvedValueOnce([
      {
        id: "user-1",
        email: "",
        fullName: "Ama Mensah",
        applications: [dueApplication()],
      },
    ]);

    const sent = await sendDueFollowUpReminders(NOW);

    expect(sent).toBe(0);
    expect(mocks.sendFollowUpReminderEmail).not.toHaveBeenCalled();
  });
});
