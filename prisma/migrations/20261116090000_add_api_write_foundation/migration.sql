-- Phase 4 (PR 4.1): the write-surface machinery (file 03 §8/§9).
-- Expand-only: new table + new nullable/defaulted columns.

-- CreateTable
CREATE TABLE "ApiIdempotencyKey" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "responseBody" BYTEA,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiIdempotencyKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApiIdempotencyKey_tokenHash_key_key" ON "ApiIdempotencyKey"("tokenHash", "key");

-- CreateIndex
CREATE INDEX "ApiIdempotencyKey_expiresAt_idx" ON "ApiIdempotencyKey"("expiresAt");

-- AlterTable (per-kind fixed-window rate-limit counters, file 03 §9 split
-- per kind — see the schema comment)
ALTER TABLE "ApiToken" ADD COLUMN     "readWindowStartedAt"  TIMESTAMP(3),
                      ADD COLUMN     "readWindowCount"      INTEGER NOT NULL DEFAULT 0,
                      ADD COLUMN     "writeWindowStartedAt" TIMESTAMP(3),
                      ADD COLUMN     "writeWindowCount"     INTEGER NOT NULL DEFAULT 0;
