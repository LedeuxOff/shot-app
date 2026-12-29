-- CreateTable
CREATE TABLE "PromoCampaign" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "hoursFrom" INTEGER NOT NULL DEFAULT 18,
    "hoursTo" INTEGER NOT NULL DEFAULT 4,
    "budget" INTEGER NOT NULL,
    "spent" INTEGER NOT NULL DEFAULT 0,
    "views" INTEGER NOT NULL DEFAULT 0,
    "came" INTEGER NOT NULL DEFAULT 0,
    "state" TEXT NOT NULL DEFAULT 'on',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromoCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PromoCampaign_state_endsAt_idx" ON "PromoCampaign"("state", "endsAt");

-- CreateIndex
CREATE INDEX "PromoCampaign_venueId_startsAt_idx" ON "PromoCampaign"("venueId", "startsAt");
