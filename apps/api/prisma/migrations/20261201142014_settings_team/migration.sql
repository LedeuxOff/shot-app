-- AlterTable
ALTER TABLE "StaffAccount" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "VenueOverride" ADD COLUMN     "note" TEXT,
ADD COLUMN     "until" TIMESTAMP(3),
ADD COLUMN     "updatedBy" TEXT;
