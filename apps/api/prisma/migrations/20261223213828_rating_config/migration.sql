-- CreateTable
CREATE TABLE "RatingConfig" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "config" JSONB NOT NULL,
    "next" JSONB,
    "nextFrom" TIMESTAMP(3),
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RatingConfig_pkey" PRIMARY KEY ("id")
);
