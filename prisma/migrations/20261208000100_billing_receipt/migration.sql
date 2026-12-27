CREATE TABLE "BillingReceipt" (
  "externalRef" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "billingCycle" TEXT NOT NULL,
  "expectedAmount" DECIMAL(12,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "appliedAt" TIMESTAMP(3),
  CONSTRAINT "BillingReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BillingReceipt_expectedAmount_check" CHECK ("expectedAmount" > 0),
  CONSTRAINT "BillingReceipt_billingCycle_check" CHECK ("billingCycle" IN ('monthly','annual','lifetime'))
);
