/*
  Warnings:

  - You are about to drop the column `redeemedBy` on the `Gift` table. All the data in the column will be lost.
  - Added the required column `code` to the `Gift` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Gift" DROP COLUMN "redeemedBy",
ADD COLUMN     "code" TEXT NOT NULL,
ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "redeemedById" TEXT,
ADD COLUMN     "refundReason" TEXT;

-- AlterTable
ALTER TABLE "Venue" ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'Europe/Moscow';

-- CreateIndex
CREATE INDEX "Gift_venueId_status_expiresAt_idx" ON "Gift"("venueId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "Gift_venueId_code_idx" ON "Gift"("venueId", "code");

-- AddForeignKey
ALTER TABLE "Gift" ADD CONSTRAINT "Gift_redeemedById_fkey" FOREIGN KEY ("redeemedById") REFERENCES "VenueMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
