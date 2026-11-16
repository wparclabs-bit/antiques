-- Phase 4 (PR 4.3): token-attributed valuations (see the schema comment).
-- Expand-only: the cockpit keeps attributing setById; tokens label instead.

-- AlterTable
ALTER TABLE "Valuation" ALTER COLUMN "setById" DROP NOT NULL;
ALTER TABLE "Valuation" ADD COLUMN "setByLabel" TEXT;
