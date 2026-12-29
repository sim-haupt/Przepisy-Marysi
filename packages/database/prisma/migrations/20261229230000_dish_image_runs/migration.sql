-- One order of the user for photographs of all recipes that have none. Its images go into their
-- recipes without a further decision.
ALTER TABLE "image_generation_job" ADD COLUMN "run_id" UUID;

CREATE INDEX "image_generation_job_run_id_idx" ON "image_generation_job"("run_id");
