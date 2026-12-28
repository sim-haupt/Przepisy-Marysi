-- Rules that the Prisma schema language cannot express. Written by hand.

-- Text must say something. Drafts leave a line out instead of storing it empty.
ALTER TABLE "recipe"
  ADD CONSTRAINT "recipe_name_not_blank" CHECK ("name" ~ '\S'),
  ADD CONSTRAINT "recipe_published_has_name" CHECK ("status" <> 'PUBLISHED' OR "name" IS NOT NULL),
  ADD CONSTRAINT "recipe_version_positive" CHECK ("version" > 0);
ALTER TABLE "ingredient_group"
  ADD CONSTRAINT "ingredient_group_name_not_blank" CHECK ("name" ~ '\S'),
  ADD CONSTRAINT "ingredient_group_position_valid" CHECK ("position" >= 0);
ALTER TABLE "ingredient"
  ADD CONSTRAINT "ingredient_text_not_blank" CHECK ("text" ~ '\S'),
  ADD CONSTRAINT "ingredient_position_valid" CHECK ("position" >= 0);
ALTER TABLE "preparation_step"
  ADD CONSTRAINT "preparation_step_text_not_blank" CHECK ("text" ~ '\S'),
  ADD CONSTRAINT "preparation_step_position_valid" CHECK ("position" >= 0);
ALTER TABLE "recipe_tip"
  ADD CONSTRAINT "recipe_tip_text_not_blank" CHECK ("text" ~ '\S'),
  ADD CONSTRAINT "recipe_tip_position_valid" CHECK ("position" >= 0);
ALTER TABLE "category"
  ADD CONSTRAINT "category_name_not_blank" CHECK ("name" ~ '\S' AND "normalized_name" ~ '\S'),
  ADD CONSTRAINT "category_position_valid" CHECK ("position" >= 0);
ALTER TABLE "tag"
  ADD CONSTRAINT "tag_name_not_blank" CHECK ("name" ~ '\S' AND "normalized_name" ~ '\S');

-- Photographs
ALTER TABLE "media_asset"
  ADD CONSTRAINT "media_asset_sha256_valid" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "media_asset_file_valid" CHECK (
    "storage_key" <> '' AND "mime_type" LIKE 'image/%'
    AND "byte_size" > 0 AND "width" > 0 AND "height" > 0
  );
ALTER TABLE "media_variant"
  ADD CONSTRAINT "media_variant_file_valid" CHECK (
    "storage_key" <> '' AND "mime_type" LIKE 'image/%'
    AND "byte_size" > 0 AND "width" > 0 AND "height" > 0
  );
-- Together with the unique (recipe_id, role, position), this allows one dish photograph.
ALTER TABLE "recipe_media"
  ADD CONSTRAINT "recipe_media_position_valid" CHECK ("position" >= 0),
  ADD CONSTRAINT "recipe_media_one_dish" CHECK ("role" <> 'DISH' OR "position" = 0);

-- Background work
ALTER TABLE "import_job"
  ADD CONSTRAINT "import_job_attempts_valid" CHECK ("attempts" >= 0),
  ADD CONSTRAINT "import_job_finished_when_done" CHECK (
    ("status" IN ('SUCCEEDED', 'FAILED')) = ("finished_at" IS NOT NULL)
  );
ALTER TABLE "import_job_media"
  ADD CONSTRAINT "import_job_media_position_valid" CHECK ("position" >= 0);
ALTER TABLE "import_draft"
  ADD CONSTRAINT "import_draft_position_valid" CHECK ("position" >= 0),
  ADD CONSTRAINT "import_draft_content_is_object" CHECK (jsonb_typeof("content") = 'object'),
  ADD CONSTRAINT "import_draft_recipe_when_saved" CHECK ("recipe_id" IS NULL OR "status" = 'SAVED');
ALTER TABLE "import_draft_media"
  ADD CONSTRAINT "import_draft_media_position_valid" CHECK ("position" >= 0);
ALTER TABLE "image_generation_job"
  ADD CONSTRAINT "image_generation_job_attempts_valid" CHECK ("attempts" >= 0),
  ADD CONSTRAINT "image_generation_job_finished_when_done" CHECK (
    ("status" IN ('SUCCEEDED', 'FAILED')) = ("finished_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "image_generation_job_asset_when_succeeded" CHECK (
    "asset_id" IS NULL OR "status" = 'SUCCEEDED'
  );

-- Devices. The hash format makes it hard to store a readable token by mistake.
ALTER TABLE "authorized_device"
  ADD CONSTRAINT "authorized_device_name_not_blank" CHECK ("name" ~ '\S');
ALTER TABLE "device_session"
  ADD CONSTRAINT "device_session_token_hash_valid" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "device_session_expires_later" CHECK ("expires_at" > "created_at");
ALTER TABLE "setup_token"
  ADD CONSTRAINT "setup_token_token_hash_valid" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "setup_token_expires_later" CHECK ("expires_at" > "created_at"),
  ADD CONSTRAINT "setup_token_device_when_used" CHECK ("device_id" IS NULL OR "used_at" IS NOT NULL);

-- A published recipe keeps at least one ingredient and one preparation step.
--
-- The check runs when the transaction commits, so a transaction may remove all steps and
-- write new ones. It locks the recipe first: two transactions that each remove one of the
-- last two steps cannot both succeed.
CREATE FUNCTION public.check_published_recipe() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  checked_id uuid;
  is_published boolean;
BEGIN
  IF TG_TABLE_NAME = 'recipe' THEN
    checked_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'ingredient' THEN
    -- No row when the whole group was deleted. The trigger on the group covers that.
    SELECT recipe_id INTO checked_id FROM public.ingredient_group WHERE id = OLD.group_id;
  ELSE
    checked_id := OLD.recipe_id;
  END IF;

  SELECT status = 'PUBLISHED' INTO is_published
  FROM public.recipe WHERE id = checked_id FOR NO KEY UPDATE;
  -- Null when the recipe itself was deleted.
  IF is_published IS NOT TRUE THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.ingredient i
    JOIN public.ingredient_group g ON g.id = i.group_id
    WHERE g.recipe_id = checked_id
  ) THEN
    RAISE EXCEPTION 'Published recipe % has no ingredient', checked_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'recipe_published_has_ingredient';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.preparation_step WHERE recipe_id = checked_id
  ) THEN
    RAISE EXCEPTION 'Published recipe % has no preparation step', checked_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'recipe_published_has_step';
  END IF;

  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "recipe_published_complete"
  AFTER INSERT OR UPDATE OF "status" ON "recipe"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW."status" = 'PUBLISHED')
  EXECUTE FUNCTION public.check_published_recipe();
CREATE CONSTRAINT TRIGGER "ingredient_group_published_complete"
  AFTER DELETE OR UPDATE OF "recipe_id" ON "ingredient_group"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.check_published_recipe();
CREATE CONSTRAINT TRIGGER "ingredient_published_complete"
  AFTER DELETE OR UPDATE OF "group_id" ON "ingredient"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.check_published_recipe();
CREATE CONSTRAINT TRIGGER "preparation_step_published_complete"
  AFTER DELETE OR UPDATE OF "recipe_id" ON "preparation_step"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.check_published_recipe();
