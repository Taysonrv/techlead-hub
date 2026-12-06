CREATE TABLE IF NOT EXISTS "WeeklyQualityReviewRun" (
    "scheduledDate" DATE NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pendingItems" INTEGER NOT NULL,
    "issues" INTEGER NOT NULL,
    "undeliverable" INTEGER NOT NULL,
    "notifiedUsers" INTEGER NOT NULL,
    CONSTRAINT "WeeklyQualityReviewRun_pkey" PRIMARY KEY ("scheduledDate")
);

CREATE TABLE IF NOT EXISTS "WeeklyQualityReviewDigest" (
    "scheduledDate" DATE NOT NULL,
    "userId" INTEGER NOT NULL,
    "pendingItems" INTEGER NOT NULL,
    "issues" INTEGER NOT NULL,
    CONSTRAINT "WeeklyQualityReviewDigest_pkey" PRIMARY KEY ("scheduledDate", "userId"),
    CONSTRAINT "WeeklyQualityReviewDigest_scheduledDate_fkey" FOREIGN KEY ("scheduledDate")
      REFERENCES "WeeklyQualityReviewRun"("scheduledDate") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WeeklyQualityReviewDigest_userId_fkey" FOREIGN KEY ("userId")
      REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "WeeklyQualityReviewDigest_userId_scheduledDate_idx"
    ON "WeeklyQualityReviewDigest"("userId", "scheduledDate" DESC);
