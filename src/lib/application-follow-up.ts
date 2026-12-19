/**
 * Application follow-up reminders.
 *
 * CareerOS never emails or messages an employer. Every follow-up is a draft
 * the job seeker copies and sends themselves. Reminder emails go only to the
 * signed-in user and list role title + company — never CV text.
 */

export const FOLLOW_UP_WAIT_DAYS = 7;
export const FOLLOW_UP_SNOOZE_DAYS = 7;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const FOLLOW_UP_CLOSED_STATUSES = ["Rejected", "Offer", "Withdrawn"] as const;
export const FOLLOW_UP_OPEN_STATUSES = ["Applied", "Screening", "Interview"] as const;

export type FollowUpAction = "mark_followed_up" | "snooze";

export interface FollowUpApplication {
  id: string;
  status: string;
  appliedAt: Date | string | null;
  followedUpAt?: Date | string | null;
  followUpDueAt?: Date | string | null;
  followUpSnoozedUntil?: Date | string | null;
  followUpReminderSentAt?: Date | string | null;
  jobTitle?: string | null;
  companyName?: string | null;
}

export interface FollowUpDraftInput {
  jobTitle?: string | null;
  companyName?: string | null;
}

export interface FollowUpTransition {
  followedUpAt?: Date | null;
  followUpSnoozedUntil?: Date | null;
  followUpDueAt?: Date | null;
}

export interface FollowUpReminderCandidate {
  id: string;
  email: string | null;
  fullName: string | null;
  applications: FollowUpApplication[];
}

export interface PlannedFollowUpReminder {
  userId: string;
  email: string;
  fullName: string | null;
  applications: FollowUpApplication[];
}

function parseDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function trimmed(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

export function isFollowUpClosedStatus(status: string): boolean {
  return (FOLLOW_UP_CLOSED_STATUSES as readonly string[]).includes(status);
}

export function isFollowUpOpenStatus(status: string): boolean {
  return (FOLLOW_UP_OPEN_STATUSES as readonly string[]).includes(status);
}

/** Default due instant: user-set date, otherwise 7 days after appliedAt. */
export function defaultFollowUpDueAt(application: FollowUpApplication): Date | null {
  const customDue = parseDate(application.followUpDueAt);
  if (customDue) return customDue;
  const appliedAt = parseDate(application.appliedAt);
  if (!appliedAt) return null;
  return addDays(appliedAt, FOLLOW_UP_WAIT_DAYS);
}

/**
 * Instant the application next becomes due.
 * A snooze later than the default due date pushes the due instant out.
 */
export function effectiveFollowUpDueAt(application: FollowUpApplication): Date | null {
  const baseDue = defaultFollowUpDueAt(application);
  if (!baseDue) return null;
  const snoozedUntil = parseDate(application.followUpSnoozedUntil);
  if (snoozedUntil && snoozedUntil.getTime() > baseDue.getTime()) {
    return snoozedUntil;
  }
  return baseDue;
}

export function isFollowUpDue(
  application: FollowUpApplication,
  now: Date = new Date(),
): boolean {
  if (!isFollowUpOpenStatus(application.status)) return false;
  if (isFollowUpClosedStatus(application.status)) return false;
  if (parseDate(application.followedUpAt)) return false;

  const dueAt = effectiveFollowUpDueAt(application);
  if (!dueAt) return false;
  return now.getTime() >= dueAt.getTime();
}

export function selectDueFollowUps<T extends FollowUpApplication>(
  applications: T[],
  now: Date = new Date(),
): T[] {
  return applications.filter((application) => isFollowUpDue(application, now));
}

export function applyFollowUpAction(
  application: FollowUpApplication,
  action: FollowUpAction,
  now: Date = new Date(),
): FollowUpTransition {
  if (!isFollowUpOpenStatus(application.status) || parseDate(application.followedUpAt)) {
    throw new Error("This application is not waiting on a follow-up");
  }

  if (action === "mark_followed_up") {
    return {
      followedUpAt: now,
      followUpSnoozedUntil: null,
    };
  }

  return {
    followUpSnoozedUntil: addDays(now, FOLLOW_UP_SNOOZE_DAYS),
  };
}

export function buildFollowUpDraft(input: FollowUpDraftInput): string {
  const role = trimmed(input.jobTitle) || "the role";
  const company = trimmed(input.companyName) || "your team";

  return [
    "Hello,",
    "",
    `I hope you are well. I am writing to follow up on my application for the ${role} role at ${company}.`,
    "",
    "I remain interested in the position and would welcome the chance to speak with the team. Please let me know if you need any further information from me.",
    "",
    "Thank you for your time.",
    "",
    "Kind regards",
  ].join("\n");
}

export function canReceiveFollowUpEmail(email: string | null | undefined): boolean {
  return Boolean(email?.trim());
}

/**
 * A due follow-up is emailed once per due cycle.
 * After a snooze (or a later user-set date) expires, the new due instant
 * is after the previous reminder, so the application can be emailed again.
 */
export function shouldSendFollowUpReminder(
  application: FollowUpApplication,
  now: Date = new Date(),
): boolean {
  if (!isFollowUpDue(application, now)) return false;
  const dueAt = effectiveFollowUpDueAt(application);
  if (!dueAt) return false;
  const sentAt = parseDate(application.followUpReminderSentAt);
  if (!sentAt) return true;
  return sentAt.getTime() < dueAt.getTime();
}

export function planFollowUpReminderEmails(
  users: FollowUpReminderCandidate[],
  now: Date = new Date(),
): PlannedFollowUpReminder[] {
  const planned: PlannedFollowUpReminder[] = [];

  for (const user of users) {
    const email = user.email?.trim() ?? "";
    if (!canReceiveFollowUpEmail(email)) continue;

    const applications = user.applications.filter((application) =>
      shouldSendFollowUpReminder(application, now),
    );
    if (applications.length === 0) continue;

    planned.push({
      userId: user.id,
      email,
      fullName: user.fullName,
      applications,
    });
  }

  return planned;
}

export function followUpReminderSubject(applications: FollowUpApplication[]): string {
  if (applications.length === 1) {
    const role = trimmed(applications[0]?.jobTitle) || "your application";
    const company = trimmed(applications[0]?.companyName);
    return company
      ? `Follow up on ${role} at ${company}`
      : `Follow up on ${role}`;
  }
  return `Follow up on ${applications.length} applications`;
}

export function followUpReminderRoleLines(applications: FollowUpApplication[]): string[] {
  return applications.map((application) => {
    const role = trimmed(application.jobTitle) || "Untitled role";
    const company = trimmed(application.companyName);
    return company ? `${role} at ${company}` : role;
  });
}
