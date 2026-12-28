-- New kinds of variants
ALTER TYPE "media_variant_kind" ADD VALUE 'CARD';
ALTER TYPE "media_variant_kind" ADD VALUE 'RECOGNITION';

-- An image shows either a dish or an original recipe, and never becomes the other. Until now,
-- nothing could store photographs, so this table is expected to be empty. If it is not, the
-- role follows the links, and an image with links of both kinds stops the migration at the
-- foreign key below, without changing anything.
ALTER TABLE "media_asset"
  ADD COLUMN "role" "recipe_media_role",
  ADD COLUMN "rotation" INTEGER NOT NULL DEFAULT 0;
UPDATE "media_asset" asset SET "role" = CASE
  WHEN EXISTS (
    SELECT FROM "recipe_media" link WHERE link."asset_id" = asset."id" AND link."role" = 'DISH'
  ) OR asset."origin" = 'GENERATED' THEN 'DISH'::"recipe_media_role"
  ELSE 'ORIGINAL'::"recipe_media_role"
END;
ALTER TABLE "media_asset"
  ALTER COLUMN "role" SET NOT NULL,
  ADD CONSTRAINT "media_asset_rotation_valid" CHECK ("rotation" IN (0, 90, 180, 270));

DROP INDEX "media_asset_sha256_key";
CREATE UNIQUE INDEX "media_asset_sha256_role_key" ON "media_asset"("sha256", "role");
CREATE UNIQUE INDEX "media_asset_id_role_key" ON "media_asset"("id", "role");

-- The link carries its role into the foreign key, so the database refuses to mix the two,
-- also when someone changes the role of an image later.
ALTER TABLE "recipe_media" DROP CONSTRAINT "recipe_media_asset_id_fkey";
ALTER TABLE "recipe_media" ADD CONSTRAINT "recipe_media_asset_id_role_fkey"
  FOREIGN KEY ("asset_id", "role") REFERENCES "media_asset"("id", "role")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Files that may be in storage without belonging to an image
CREATE TABLE "loose_file" (
    "storage_key" TEXT NOT NULL,
    "delete_after" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "loose_file_pkey" PRIMARY KEY ("storage_key"),
    CONSTRAINT "loose_file_storage_key_not_empty" CHECK ("storage_key" <> '')
);
CREATE INDEX "loose_file_delete_after_idx" ON "loose_file"("delete_after");
