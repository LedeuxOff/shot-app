-- AlterTable
ALTER TABLE "Venue" ADD COLUMN     "floorSeats" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "VenueBookingSettings" ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'plan',
ADD COLUMN     "tables" JSONB NOT NULL DEFAULT '[]';
