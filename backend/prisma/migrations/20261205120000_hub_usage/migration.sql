-- CreateTable
CREATE TABLE "HubUsagePresence" (
    "userId" INTEGER NOT NULL,
    "sessionId" INTEGER NOT NULL,
    "trackerId" VARCHAR(36) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "routine" VARCHAR(80),
    "observedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HubUsagePresence_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "HubUsageDaily" (
    "userId" INTEGER NOT NULL,
    "workDay" DATE NOT NULL,
    "routine" VARCHAR(80) NOT NULL,
    "clientType" VARCHAR(16) NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "activeMilliseconds" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "HubUsageDaily_pkey" PRIMARY KEY ("userId","workDay","routine","clientType")
);

-- CreateIndex
CREATE INDEX "HubUsagePresence_observedAt_idx" ON "HubUsagePresence"("observedAt");

-- CreateIndex
CREATE INDEX "HubUsagePresence_sessionId_idx" ON "HubUsagePresence"("sessionId");

-- CreateIndex
CREATE INDEX "HubUsageDaily_workDay_userId_idx" ON "HubUsageDaily"("workDay", "userId");

-- AddForeignKey
ALTER TABLE "HubUsagePresence" ADD CONSTRAINT "HubUsagePresence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubUsagePresence" ADD CONSTRAINT "HubUsagePresence_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "UserSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubUsageDaily" ADD CONSTRAINT "HubUsageDaily_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
