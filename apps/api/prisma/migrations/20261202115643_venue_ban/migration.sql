-- AlterEnum
ALTER TYPE "VenueStatus" ADD VALUE 'banned';

-- AlterTable
ALTER TABLE "Venue" ADD COLUMN     "banReason" TEXT,
ADD COLUMN     "bannedAt" TIMESTAMP(3),
ADD COLUMN     "bannedUntil" TIMESTAMP(3);
