-- A job that has failed for a reason that may pass
ALTER TYPE "job_status" ADD VALUE 'RETRYABLE' BEFORE 'SUCCEEDED';

-- Nothing could create import jobs until now, so the table is expected to be empty. If it is
-- not, the missing fingerprint stops the migration without changing anything.
ALTER TABLE "import_job"
  ADD COLUMN "source_text" TEXT,
  ADD COLUMN "fingerprint" TEXT NOT NULL,
  ADD COLUMN "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "claim_id" UUID,
  ADD COLUMN "claimed_until" TIMESTAMPTZ(3),
  ADD COLUMN "submission_key" UUID,
  ADD COLUMN "response_id" TEXT,
  ADD COLUMN "submitted_at" TIMESTAMPTZ(3),
  ADD COLUMN "model" TEXT,
  ADD COLUMN "prompt_version" TEXT,
  ADD COLUMN "warnings" TEXT[],
  ADD CONSTRAINT "import_job_source_text_not_blank" CHECK ("source_text" ~ '\S'),
  ADD CONSTRAINT "import_job_fingerprint_valid" CHECK ("fingerprint" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "import_job_claimed_while_running" CHECK (
    ("status" = 'RUNNING') = ("claim_id" IS NOT NULL)
    AND ("claim_id" IS NULL) = ("claimed_until" IS NULL)
  ),
  ADD CONSTRAINT "import_job_response_was_submitted" CHECK (
    "response_id" IS NULL OR ("submission_key" IS NOT NULL AND "submitted_at" IS NOT NULL)
  );
CREATE INDEX "import_job_fingerprint_idx" ON "import_job"("fingerprint");
