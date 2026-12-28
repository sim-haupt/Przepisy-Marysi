-- Preparation for search with autocomplete and spelling tolerance. Written by hand.
-- Both extensions ship with PostgreSQL, and the owner of a database may install them.
CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA public;

-- "Żurek" and "zurek" become the same text. Removing accents comes first, because lower()
-- handles letters such as "Ż" only in some database locales.
--
-- unaccent() is not marked IMMUTABLE, because its dictionary could be changed. This
-- application never changes it, and an index needs an immutable function.
CREATE FUNCTION public.search_text(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, value)) $$;

CREATE INDEX "recipe_name_search_idx"
  ON "recipe" USING gin (public.search_text("name") public.gin_trgm_ops);
CREATE INDEX "ingredient_text_search_idx"
  ON "ingredient" USING gin (public.search_text("text") public.gin_trgm_ops);
