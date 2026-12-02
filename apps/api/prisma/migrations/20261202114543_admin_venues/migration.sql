-- AlterTable
ALTER TABLE "Venue" ADD COLUMN     "blockReason" TEXT,
ADD COLUMN     "blockedUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "VenueNote" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VenueNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VenueNote_venueId_createdAt_idx" ON "VenueNote"("venueId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "VenueNote" ADD CONSTRAINT "VenueNote_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VenueNote" ADD CONSTRAINT "VenueNote_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
