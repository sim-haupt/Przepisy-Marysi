-- A draft that the user has merged with another one or split
ALTER TYPE "import_draft_status" ADD VALUE 'REPLACED';

ALTER TABLE "import_job" ADD COLUMN "closed_at" TIMESTAMPTZ(3);

-- Nothing could save a draft until now, so no row breaks the second rule.
ALTER TABLE "import_draft"
  ADD COLUMN "review" JSONB,
  ADD CONSTRAINT "import_draft_review_is_object" CHECK (jsonb_typeof("review") = 'object'),
  ADD CONSTRAINT "import_draft_saved_after_review" CHECK ("status" <> 'SAVED' OR "review" IS NOT NULL);

-- Uncertainties get ids of their own. The id of their line was called "id" before.
UPDATE "import_draft" SET "content" = jsonb_set("content", '{uncertainties}', coalesce((
  SELECT jsonb_agg(
    doubt || jsonb_build_object(
      'id', gen_random_uuid(), 'lineId', doubt -> 'id', 'photoId', NULL
    ) ORDER BY position)
  FROM jsonb_array_elements("content" -> 'uncertainties')
    WITH ORDINALITY AS list(doubt, position)
), '[]'))
WHERE jsonb_typeof("content" -> 'uncertainties') = 'array';
