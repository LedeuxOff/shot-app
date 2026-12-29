-- AlterTable
ALTER TABLE "Gift" ADD COLUMN     "refundAmount" INTEGER,
ADD COLUMN     "refundedBy" TEXT;

-- AlterTable
ALTER TABLE "Payout" ADD COLUMN     "failReason" TEXT;
