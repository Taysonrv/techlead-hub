BEGIN;
CREATE TABLE IF NOT EXISTS "WeeklyQualityPersonalSchedule" (
  "userId" INTEGER PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "enabled" BOOLEAN NOT NULL,
  "time" TEXT NOT NULL,
  "days" INTEGER[] NOT NULL
);
ALTER TABLE "WeeklyQualityReviewRun" ADD COLUMN IF NOT EXISTS "teamProcessed" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "WeeklyQualityReviewDigest" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
UPDATE "WeeklyQualityReviewDigest" AS d SET "publishedAt" = r."publishedAt"
FROM "WeeklyQualityReviewRun" AS r WHERE d."scheduledDate" = r."scheduledDate" AND d."publishedAt" IS NULL;
ALTER TABLE "WeeklyQualityReviewDigest" ALTER COLUMN "publishedAt" SET NOT NULL,
  ALTER COLUMN "publishedAt" SET DEFAULT CURRENT_TIMESTAMP;
COMMIT;
