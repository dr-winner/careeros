import { prisma } from "@/lib/db";
import {
  FOLLOW_UP_OPEN_STATUSES,
  planFollowUpReminderEmails,
  type FollowUpReminderCandidate,
} from "@/lib/application-follow-up";
import { sendFollowUpReminderEmail } from "@/lib/transactional-emails";

const BATCH_SIZE = 100;

export async function sendDueFollowUpReminders(now: Date = new Date()): Promise<number> {
  let sent = 0;
  let cursor: string | undefined;

  while (true) {
    const users = await prisma.user.findMany({
      take: BATCH_SIZE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      where: {
        applications: {
          some: {
            status: { in: [...FOLLOW_UP_OPEN_STATUSES] },
            followedUpAt: null,
          },
        },
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        applications: {
          where: {
            status: { in: [...FOLLOW_UP_OPEN_STATUSES] },
            followedUpAt: null,
          },
          select: {
            id: true,
            status: true,
            appliedAt: true,
            followedUpAt: true,
            followUpDueAt: true,
            followUpSnoozedUntil: true,
            followUpReminderSentAt: true,
            jobTitle: true,
            companyName: true,
          },
        },
      },
      orderBy: { id: "asc" },
    });

    if (users.length === 0) break;
    cursor = users[users.length - 1].id;

    const planned = planFollowUpReminderEmails(users as FollowUpReminderCandidate[], now);

    for (const reminder of planned) {
      const result = await sendFollowUpReminderEmail(
        reminder.email,
        reminder.fullName,
        reminder.applications.map((application) => ({
          jobTitle: application.jobTitle ?? null,
          companyName: application.companyName ?? null,
        })),
      );

      if (!result.success) continue;

      await prisma.application.updateMany({
        where: { id: { in: reminder.applications.map((application) => application.id) } },
        data: { followUpReminderSentAt: now },
      });
      sent++;
    }

    if (users.length < BATCH_SIZE) break;
  }

  return sent;
}
