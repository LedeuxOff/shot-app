/*
  Warnings:

  - You are about to drop the column `login` on the `VenueMember` table. All the data in the column will be lost.
  - You are about to drop the column `mustChangePassword` on the `VenueMember` table. All the data in the column will be lost.
  - You are about to drop the column `name` on the `VenueMember` table. All the data in the column will be lost.
  - You are about to drop the column `passwordHash` on the `VenueMember` table. All the data in the column will be lost.
  - You are about to drop the column `phone` on the `VenueMember` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[accountId,venueId]` on the table `VenueMember` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `accountId` to the `VenueMember` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "VenueMember_login_key";

-- AlterTable
ALTER TABLE "Venue" ADD COLUMN     "logoUrl" TEXT;

-- AlterTable
ALTER TABLE "VenueMember" DROP COLUMN "login",
DROP COLUMN "mustChangePassword",
DROP COLUMN "name",
DROP COLUMN "passwordHash",
DROP COLUMN "phone",
ADD COLUMN     "accountId" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "OrgAccount" (
    "id" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabledAt" TIMESTAMP(3),

    CONSTRAINT "OrgAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgSession" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "venueId" TEXT,
    "userAgent" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "OrgSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgAccount_login_key" ON "OrgAccount"("login");

-- CreateIndex
CREATE UNIQUE INDEX "OrgSession_tokenHash_key" ON "OrgSession"("tokenHash");

-- CreateIndex
CREATE INDEX "OrgSession_accountId_idx" ON "OrgSession"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "VenueMember_accountId_venueId_key" ON "VenueMember"("accountId", "venueId");

-- AddForeignKey
ALTER TABLE "VenueMember" ADD CONSTRAINT "VenueMember_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "OrgAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgSession" ADD CONSTRAINT "OrgSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "OrgAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
