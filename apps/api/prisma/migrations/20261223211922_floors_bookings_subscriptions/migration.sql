-- CreateTable
CREATE TABLE "VenueSubscription" (
    "venueId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "nextPeriod" TEXT,
    "method" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "trialUsed" BOOLEAN NOT NULL DEFAULT false,
    "cardToken" TEXT,
    "cardBrand" TEXT,
    "cardLast4" TEXT,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "failedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VenueSubscription_pkey" PRIMARY KEY ("venueId")
);

-- CreateTable
CREATE TABLE "SubscriptionCharge" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "period" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "externalId" TEXT,
    "invoiceNumber" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "SubscriptionCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VenueSubscription_status_periodEnd_idx" ON "VenueSubscription"("status", "periodEnd");

-- CreateIndex
CREATE INDEX "SubscriptionCharge_venueId_createdAt_idx" ON "SubscriptionCharge"("venueId", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionCharge_status_createdAt_idx" ON "SubscriptionCharge"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "VenueSubscription" ADD CONSTRAINT "VenueSubscription_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionCharge" ADD CONSTRAINT "SubscriptionCharge_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;
