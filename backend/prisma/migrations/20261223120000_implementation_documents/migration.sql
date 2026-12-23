CREATE TABLE "ImplementationDocument" (
    "id" TEXT NOT NULL,
    "client" TEXT NOT NULL,
    "phase" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "filename" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedBy" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ImplementationDocument_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ImplementationDocument_client_phase_title_version_key"
    ON "ImplementationDocument"("client","phase","title","version");
CREATE INDEX "ImplementationDocument_client_createdAt_idx"
    ON "ImplementationDocument"("client","createdAt");
