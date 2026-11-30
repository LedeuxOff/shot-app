-- CreateEnum
CREATE TYPE "MenuCategory" AS ENUM ('cocktail', 'shot', 'soft', 'wine');

-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "category" "MenuCategory" NOT NULL DEFAULT 'cocktail',
ADD COLUMN     "description" TEXT,
ADD COLUMN     "photoUrl" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "volume" TEXT;
