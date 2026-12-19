import { describe, expect, it } from "vitest";
import {
  FOLLOW_UP_SNOOZE_DAYS,
  FOLLOW_UP_WAIT_DAYS,
  applyFollowUpAction,
  buildFollowUpDraft,
  canReceiveFollowUpEmail,
  defaultFollowUpDueAt,
  effectiveFollowUpDueAt,
  followUpReminderRoleLines,
  followUpReminderSubject,
  isFollowUpDue,
  planFollowUpReminderEmails,
  selectDueFollowUps,
  shouldSendFollowUpReminder,
  type FollowUpApplication,
} from "./application-follow-up";

const APPLIED_AT = new Date("2026-12-01T09:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const CV_MARKER = "UNIQUE_CV_MARKER Ama kept this curriculum vitae only in the resume record";

function app(overrides: Partial<FollowUpApplication> = {}): FollowUpApplication {
  return {
    id: "app-1",
    status: "Applied",
    appliedAt: APPLIED_AT,
    jobTitle: "Market operations lead",
    companyName: "Osu Provisions",
    ...overrides,
  };
}

function daysAfter(days: number, from: Date = APPLIED_AT): Date {
  return new Date(from.getTime() + days * DAY_MS);
}

describe("follow-up due-date calculation", () => {
  it("becomes due 7 days after appliedAt", () => {
    const application = app();
    expect(defaultFollowUpDueAt(application)?.toISOString()).toBe(daysAfter(FOLLOW_UP_WAIT_DAYS).toISOString());
    expect(isFollowUpDue(application, daysAfter(FOLLOW_UP_WAIT_DAYS - 1))).toBe(false);
    expect(isFollowUpDue(application, daysAfter(FOLLOW_UP_WAIT_DAYS))).toBe(true);
  });

  it("uses a user-set follow-up date instead of appliedAt + 7 days", () => {
    const customDue = daysAfter(10);
    const application = app({ followUpDueAt: customDue });
    expect(defaultFollowUpDueAt(application)?.toISOString()).toBe(customDue.toISOString());
    expect(isFollowUpDue(application, daysAfter(FOLLOW_UP_WAIT_DAYS))).toBe(false);
    expect(isFollowUpDue(application, customDue)).toBe(true);
  });

  it("is not due without appliedAt or a user-set date", () => {
    expect(isFollowUpDue(app({ appliedAt: null }), daysAfter(30))).toBe(false);
  });

  it("stays due for Screening and Interview until followed up or closed", () => {
    expect(isFollowUpDue(app({ status: "Screening" }), daysAfter(8))).toBe(true);
    expect(isFollowUpDue(app({ status: "Interview" }), daysAfter(8))).toBe(true);
  });

  it("is not due after follow-up, rejection, offer, or withdrawal", () => {
    const dueNow = daysAfter(8);
    expect(isFollowUpDue(app({ followedUpAt: dueNow }), dueNow)).toBe(false);
    expect(isFollowUpDue(app({ status: "Rejected" }), dueNow)).toBe(false);
    expect(isFollowUpDue(app({ status: "Offer" }), dueNow)).toBe(false);
    expect(isFollowUpDue(app({ status: "Withdrawn" }), dueNow)).toBe(false);
  });

  it("selects only the applications that are currently due", () => {
    const due = app({ id: "due" });
    const waiting = app({ id: "waiting", appliedAt: daysAfter(3) });
    const closed = app({ id: "closed", status: "Rejected" });
    expect(selectDueFollowUps([due, waiting, closed], daysAfter(8)).map((item) => item.id)).toEqual(["due"]);
  });
});

describe("snooze and mark-followed-up transitions", () => {
  it("clears the due state when marked followed up", () => {
    const now = daysAfter(8);
    const application = app();
    const patch = applyFollowUpAction(application, "mark_followed_up", now);
    expect(patch.followedUpAt?.toISOString()).toBe(now.toISOString());
    expect(isFollowUpDue({ ...application, ...patch }, now)).toBe(false);
  });

  it("snoozes for 7 days and becomes due again afterwards", () => {
    const now = daysAfter(8);
    const application = app();
    const patch = applyFollowUpAction(application, "snooze", now);
    const snoozed = { ...application, ...patch };
    expect(patch.followUpSnoozedUntil?.toISOString()).toBe(daysAfter(FOLLOW_UP_SNOOZE_DAYS, now).toISOString());
    expect(isFollowUpDue(snoozed, now)).toBe(false);
    expect(isFollowUpDue(snoozed, daysAfter(FOLLOW_UP_SNOOZE_DAYS - 1, now))).toBe(false);
    expect(isFollowUpDue(snoozed, daysAfter(FOLLOW_UP_SNOOZE_DAYS, now))).toBe(true);
    expect(effectiveFollowUpDueAt(snoozed)?.toISOString()).toBe(patch.followUpSnoozedUntil?.toISOString());
  });

  it("rejects follow-up actions on closed or already followed-up applications", () => {
    expect(() => applyFollowUpAction(app({ status: "Rejected" }), "snooze")).toThrow(/not waiting/);
    expect(() => applyFollowUpAction(app({ followedUpAt: daysAfter(8) }), "mark_followed_up")).toThrow(/not waiting/);
  });
});

describe("follow-up draft text", () => {
  it("builds a polite deterministic draft from the role and company", () => {
    const draft = buildFollowUpDraft({
      jobTitle: "Market operations lead",
      companyName: "Osu Provisions",
    });
    expect(draft).toBe(
      [
        "Hello,",
        "",
        "I hope you are well. I am writing to follow up on my application for the Market operations lead role at Osu Provisions.",
        "",
        "I remain interested in the position and would welcome the chance to speak with the team. Please let me know if you need any further information from me.",
        "",
        "Thank you for your time.",
        "",
        "Kind regards",
      ].join("\n"),
    );
    expect(draft).toBe(buildFollowUpDraft({ jobTitle: "Market operations lead", companyName: "Osu Provisions" }));
  });

  it("falls back when the title or company is missing and never includes CV text", () => {
    const draft = buildFollowUpDraft({ jobTitle: "  ", companyName: null });
    expect(draft).toContain("the role");
    expect(draft).toContain("your team");
    expect(draft).not.toContain(CV_MARKER);
  });
});

describe("follow-up email eligibility and deduplication", () => {
  it("requires a job-seeker email address", () => {
    expect(canReceiveFollowUpEmail("ama@example.test")).toBe(true);
    expect(canReceiveFollowUpEmail("  ")).toBe(false);
    expect(canReceiveFollowUpEmail(null)).toBe(false);
  });

  it("emails a due follow-up once, then skips repeats in the same cycle", () => {
    const dueNow = daysAfter(8);
    const application = app();
    expect(shouldSendFollowUpReminder(application, dueNow)).toBe(true);

    const reminded = app({ followUpReminderSentAt: dueNow });
    expect(isFollowUpDue(reminded, dueNow)).toBe(true);
    expect(shouldSendFollowUpReminder(reminded, daysAfter(9))).toBe(false);
  });

  it("emails again after a snooze expires", () => {
    const firstDue = daysAfter(8);
    const snoozedUntil = daysAfter(FOLLOW_UP_SNOOZE_DAYS, firstDue);
    const application = app({
      followUpSnoozedUntil: snoozedUntil,
      followUpReminderSentAt: firstDue,
    });
    expect(shouldSendFollowUpReminder(application, daysAfter(1, firstDue))).toBe(false);
    expect(shouldSendFollowUpReminder(application, snoozedUntil)).toBe(true);
  });

  it("plans one email per eligible user and lists only roles due this cycle", () => {
    const dueNow = daysAfter(8);
    const planned = planFollowUpReminderEmails(
      [
        {
          id: "user-1",
          email: "ama@example.test",
          fullName: "Ama Mensah",
          applications: [
            app({ id: "due" }),
            app({ id: "already-sent", followUpReminderSentAt: dueNow }),
            app({ id: "closed", status: "Offer" }),
          ],
        },
        {
          id: "user-2",
          email: null,
          fullName: "No Email",
          applications: [app({ id: "no-email" })],
        },
        {
          id: "user-3",
          email: "kofi@example.test",
          fullName: "Kofi",
          applications: [app({ id: "waiting", appliedAt: daysAfter(4) })],
        },
      ],
      dueNow,
    );

    expect(planned).toHaveLength(1);
    expect(planned[0]?.userId).toBe("user-1");
    expect(planned[0]?.applications.map((item) => item.id)).toEqual(["due"]);
    expect(followUpReminderSubject(planned[0]!.applications)).toBe(
      "Follow up on Market operations lead at Osu Provisions",
    );
    expect(followUpReminderRoleLines(planned[0]!.applications)).toEqual([
      "Market operations lead at Osu Provisions",
    ]);
    expect(JSON.stringify(planned)).not.toContain(CV_MARKER);
  });

  it("uses a plural subject when several roles are due", () => {
    expect(
      followUpReminderSubject([
        app({ id: "a" }),
        app({ id: "b", jobTitle: "Analyst", companyName: "Northwind" }),
      ]),
    ).toBe("Follow up on 2 applications");
  });
});
