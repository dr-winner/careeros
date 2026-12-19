-- Additive only: follow-up reminder fields on Application.

ALTER TABLE "Application" ADD COLUMN "followedUpAt" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN "followUpDueAt" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN "followUpSnoozedUntil" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN "followUpReminderSentAt" TIMESTAMP(3);

CREATE INDEX "Application_userId_followedUpAt_idx" ON "Application"("userId", "followedUpAt");
