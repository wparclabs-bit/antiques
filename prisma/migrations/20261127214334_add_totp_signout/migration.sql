-- DropForeignKey
ALTER TABLE "Valuation" DROP CONSTRAINT "Valuation_setById_fkey";

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "totpPending" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "totpConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "totpSecret" TEXT;

-- AddForeignKey
ALTER TABLE "Valuation" ADD CONSTRAINT "Valuation_setById_fkey" FOREIGN KEY ("setById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
