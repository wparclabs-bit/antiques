-- CreateTable
CREATE TABLE "ShowcaseSetting" (
    "id" TEXT NOT NULL,
    "collectionName" TEXT NOT NULL,
    "tagline" TEXT,
    "whatsappNumber" TEXT,
    "heroImagePublicId" TEXT,
    "heroImageFormat" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShowcaseSetting_pkey" PRIMARY KEY ("id")
);
