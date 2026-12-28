-- Search that understands Polish: without accents, for all forms of a word. Written by hand.
--
-- Both functions repeat the rules of packages/shared/src/search.ts, and a test compares them.
-- The indexes hold their results. A later migration that changes a function therefore has to
-- build its indexes again.

-- "Żurek, 2 l" becomes " zurek 2 l ". The spaces mark where words begin and end, so that
-- "% ser%" finds a beginning and "% ser %" a whole word. normalize() joins an accent that is
-- stored separately, as Apple devices sometimes do, with its letter.
CREATE FUNCTION public.search_words(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
  SELECT ' ' || btrim(regexp_replace(
    public.search_text(normalize(value, NFC)), '[^a-z0-9]+', ' ', 'g')) || ' '
$$;

-- The same words without their endings: "mąki" and "mąka" both become " mak ". The rules run
-- from the inside out, in the order of STEM_RULES.
CREATE FUNCTION public.search_stems(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
  SELECT regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(public.search_words(value),
    ' babc(i|ia|ie|iu|io|iom|iami|iach)?(?= )', ' babcin', 'g'),
    '([a-z]{3})cie(?= )', '\1t', 'g'),
    '([a-z]{3})i?(ego|emu|ymi|imi|ami|ych|ich|ach|ej|ym|im|em|om|ow|a|e|i|o|u|y)(?= )', '\1', 'g'),
    '([a-z][bcdfghjklmnpqrstvwxz])i?e([cklnrtw])(?= )', '\1\2', 'g'),
    'iest(?= )', 'iast', 'g'),
    '([a-z]{2})sc(?= )', '\1st', 'g'),
    '([a-z]{2})c(?= )', '\1k', 'g'),
    '([a-z]{2})dz(?= )', '\1d', 'g'),
    '([a-z]{2})rz(?= )', '\1r', 'g'),
    ' jaj(?= )', ' jajk', 'g')
$$;

CREATE INDEX "recipe_name_words_idx"
  ON "recipe" USING gin (public.search_words("name") public.gin_trgm_ops);
CREATE INDEX "recipe_name_stems_idx"
  ON "recipe" USING gin (public.search_stems("name") public.gin_trgm_ops);
CREATE INDEX "ingredient_text_words_idx"
  ON "ingredient" USING gin (public.search_words("text") public.gin_trgm_ops);
CREATE INDEX "ingredient_text_stems_idx"
  ON "ingredient" USING gin (public.search_stems("text") public.gin_trgm_ops);

-- Replaced by the indexes above. Tags are too few to need one.
DROP INDEX "recipe_name_search_idx";
DROP INDEX "ingredient_text_search_idx";
