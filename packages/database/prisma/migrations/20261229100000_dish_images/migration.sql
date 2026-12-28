CREATE TYPE "image_decision" AS ENUM ('ACCEPTED', 'DISCARDED');

-- An image can be asked for in the form of a recipe that is not saved yet. The id of the recipe
-- is known then, but its row does not exist.
ALTER TABLE "image_generation_job" DROP CONSTRAINT "image_generation_job_recipe_id_fkey";

-- Nothing could create these jobs until now, so the table is expected to be empty. If it is
-- not, the missing values stop the migration without changing anything.
ALTER TABLE "image_generation_job"
  ADD COLUMN "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "claim_id" UUID,
  ADD COLUMN "claimed_until" TIMESTAMPTZ(3),
  ADD COLUMN "quality" TEXT NOT NULL,
  ADD COLUMN "prompt_version" TEXT NOT NULL,
  ADD COLUMN "decision" "image_decision",
  ADD COLUMN "decided_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "image_generation_job_claimed_while_running" CHECK (
    ("status" = 'RUNNING') = ("claim_id" IS NOT NULL)
    AND ("claim_id" IS NULL) = ("claimed_until" IS NULL)
  ),
  ADD CONSTRAINT "image_generation_job_decided_at" CHECK (
    ("decision" IS NULL) = ("decided_at" IS NULL)
  ),
  ADD CONSTRAINT "image_generation_job_accepted_when_succeeded" CHECK (
    "decision" <> 'ACCEPTED' OR "status" = 'SUCCEEDED'
  );
