/*
  Warnings:

  - You are about to drop the column `photoUrl` on the `MenuItem` table. All the data in the column will be lost.
  - You are about to drop the column `logoUrl` on the `Venue` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "MenuItem" DROP COLUMN "photoUrl",
ADD COLUMN     "photoKey" TEXT;

-- AlterTable
ALTER TABLE "Venue" DROP COLUMN "logoUrl",
ADD COLUMN     "ageLimit" INTEGER NOT NULL DEFAULT 18,
ADD COLUMN     "avgCheck" TEXT,
ADD COLUMN     "coverKey" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "entranceHint" TEXT,
ADD COLUMN     "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "hours" JSONB,
ADD COLUMN     "link" TEXT,
ADD COLUMN     "logoKey" TEXT,
ADD COLUMN     "phone" TEXT;

-- CreateTable
CREATE TABLE "VenuePhoto" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VenuePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VenuePhoto_venueId_sort_idx" ON "VenuePhoto"("venueId", "sort");

-- AddForeignKey
ALTER TABLE "VenuePhoto" ADD CONSTRAINT "VenuePhoto_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
