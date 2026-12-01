-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('draft', 'submitted', 'approved', 'rejected');

-- AlterTable
ALTER TABLE "Venue" ADD COLUMN     "formats" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "VenueApplication" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'draft',
    "step" TEXT NOT NULL DEFAULT 'company',
    "data" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "rejectReason" TEXT,
    "venueId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VenueApplication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VenueApplication_phone_key" ON "VenueApplication"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "VenueApplication_venueId_key" ON "VenueApplication"("venueId");

-- CreateIndex
CREATE INDEX "VenueApplication_status_submittedAt_idx" ON "VenueApplication"("status", "submittedAt");
