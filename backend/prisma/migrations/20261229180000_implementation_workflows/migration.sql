ALTER TABLE "TeamsWorkflowOutbox" ALTER COLUMN "movideskId" DROP NOT NULL;
CREATE INDEX IF NOT EXISTS "AzureWorkItem_updatedAt_idx" ON "AzureWorkItem" ("updatedAt");
