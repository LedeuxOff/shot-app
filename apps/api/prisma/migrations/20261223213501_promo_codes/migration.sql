-- CreateTable
CREATE TABLE "PromoCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "venueId" TEXT,
    "audience" TEXT NOT NULL DEFAULT 'all',
    "perUser" INTEGER NOT NULL DEFAULT 1,
    "limit" INTEGER NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,
    "until" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'on',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromoRedemption" (
    "id" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "userId" TEXT,
    "venueId" TEXT,
    "cost" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromoRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PromoCode_code_key" ON "PromoCode"("code");

-- CreateIndex
CREATE INDEX "PromoCode_status_until_idx" ON "PromoCode"("status", "until");

-- CreateIndex
CREATE INDEX "PromoRedemption_codeId_createdAt_idx" ON "PromoRedemption"("codeId", "createdAt");

-- CreateIndex
CREATE INDEX "PromoRedemption_createdAt_idx" ON "PromoRedemption"("createdAt");

-- CreateIndex
CREATE INDEX "PromoRedemption_codeId_venueId_idx" ON "PromoRedemption"("codeId", "venueId");

-- CreateIndex
CREATE INDEX "PromoRedemption_codeId_userId_idx" ON "PromoRedemption"("codeId", "userId");

-- AddForeignKey
ALTER TABLE "PromoRedemption" ADD CONSTRAINT "PromoRedemption_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "PromoCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
