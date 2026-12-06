-- Desktop databases may already contain the payload column created at startup.
ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "rawData" JSONB;
