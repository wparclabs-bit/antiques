-- CreateTable
CREATE TABLE "BackupReport" (
    "id" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "manifest" JSONB NOT NULL,
    "sha256" TEXT NOT NULL,

    CONSTRAINT "BackupReport_pkey" PRIMARY KEY ("id")
);
