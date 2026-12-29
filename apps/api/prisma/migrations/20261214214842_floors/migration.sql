-- CreateTable
CREATE TABLE "VenueFloor" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "outline" JSONB NOT NULL,
    "items" JSONB NOT NULL,
    "bgKey" TEXT,
    "bgOpacity" INTEGER NOT NULL DEFAULT 40,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VenueFloor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VenueBookingSettings" (
    "venueId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "durationMin" INTEGER NOT NULL DEFAULT 180,
    "holdMin" INTEGER NOT NULL DEFAULT 15,
    "confirm" TEXT NOT NULL DEFAULT 'manual',
    "freeCancelHours" INTEGER NOT NULL DEFAULT 3,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VenueBookingSettings_pkey" PRIMARY KEY ("venueId")
);

-- CreateIndex
CREATE INDEX "VenueFloor_venueId_sort_idx" ON "VenueFloor"("venueId", "sort");

-- AddForeignKey
ALTER TABLE "VenueFloor" ADD CONSTRAINT "VenueFloor_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VenueBookingSettings" ADD CONSTRAINT "VenueBookingSettings_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;
