-- A published recipe may have no preparation steps. It still needs a name and an ingredient.
-- Nothing stored changes. The function is the one from the constraints migration without the
-- check of the steps, so deleting a step needs no check any more.
DROP TRIGGER "preparation_step_published_complete" ON "preparation_step";

CREATE OR REPLACE FUNCTION public.check_published_recipe() RETURNS trigger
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

  RETURN NULL;
END;
$$;
