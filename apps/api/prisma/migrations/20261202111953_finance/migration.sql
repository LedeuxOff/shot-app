-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('processing', 'paid', 'failed');

-- AlterTable
ALTER TABLE "Gift" ADD COLUMN     "refundedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "VenueRequisites" (
    "venueId" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "inn" TEXT NOT NULL,
    "ogrn" TEXT NOT NULL,
    "bik" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "offerAcceptedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VenueRequisites_pkey" PRIMARY KEY ("venueId")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "periodFrom" DATE NOT NULL,
    "periodTo" DATE NOT NULL,
    "payoutDate" DATE NOT NULL,
    "gross" INTEGER NOT NULL,
    "commission" INTEGER NOT NULL,
    "refunds" INTEGER NOT NULL,
    "net" INTEGER NOT NULL,
    "giftsCount" INTEGER NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'processing',
    "provider" TEXT NOT NULL,
    "externalId" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payout_venueId_payoutDate_idx" ON "Payout"("venueId", "payoutDate" DESC);

-- CreateIndex
CREATE INDEX "Payout_status_createdAt_idx" ON "Payout"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_venueId_periodFrom_key" ON "Payout"("venueId", "periodFrom");

-- CreateIndex
CREATE INDEX "Gift_venueId_paidAt_idx" ON "Gift"("venueId", "paidAt");

-- CreateIndex
CREATE INDEX "Gift_venueId_refundedAt_idx" ON "Gift"("venueId", "refundedAt");

-- AddForeignKey
ALTER TABLE "VenueRequisites" ADD CONSTRAINT "VenueRequisites_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
