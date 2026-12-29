-- The name of a recipe begins with a capital letter, by the rule of capitalizeName in
-- packages/shared/src/names.ts. Only the first letter changes. The new version makes devices
-- load the recipe again for the time without a connection. The date of the last edit stays.
-- The collation is named, because the default one may not know Polish letters.
UPDATE "recipe" SET "name" = capitalized."name", "version" = "version" + 1
FROM (
  SELECT "id", start || upper(substr("name", length(start) + 1, 1) COLLATE "pl-x-icu")
    || substr("name", length(start) + 2) AS "name"
  FROM (
    SELECT "id", "name", substring("name" FROM '^[[:space:]„”“"''‚‘’«»(]*') AS start
    FROM "recipe" WHERE "name" IS NOT NULL
  ) parts
) capitalized
WHERE "recipe"."id" = capitalized."id"
  AND "recipe"."name" COLLATE "C" <> capitalized."name" COLLATE "C";
