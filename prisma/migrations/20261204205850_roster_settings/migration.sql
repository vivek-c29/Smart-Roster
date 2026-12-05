-- CreateTable
CREATE TABLE "RosterSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "maxConsecutiveWorkDays" INTEGER NOT NULL DEFAULT 6,

    CONSTRAINT "RosterSettings_pkey" PRIMARY KEY ("id")
);
