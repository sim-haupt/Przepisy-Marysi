-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "recipe_status" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "media_origin" AS ENUM ('UPLOADED', 'GENERATED');

-- CreateEnum
CREATE TYPE "media_variant_kind" AS ENUM ('THUMBNAIL', 'DISPLAY');

-- CreateEnum
CREATE TYPE "recipe_media_role" AS ENUM ('DISH', 'ORIGINAL');

-- CreateEnum
CREATE TYPE "job_status" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "import_draft_status" AS ENUM ('PENDING_REVIEW', 'SAVED', 'DISCARDED');

-- CreateTable
CREATE TABLE "recipe" (
    "id" UUID NOT NULL,
    "status" "recipe_status" NOT NULL DEFAULT 'DRAFT',
    "name" TEXT,
    "personal_notes" TEXT,
    "is_favourite" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingredient_group" (
    "id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT,

    CONSTRAINT "ingredient_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingredient" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "ingredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preparation_step" (
    "id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "preparation_step_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_tip" (
    "id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "recipe_tip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_category" (
    "recipe_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "recipe_category_pkey" PRIMARY KEY ("recipe_id","category_id")
);

-- CreateTable
CREATE TABLE "tag" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_tag" (
    "recipe_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,

    CONSTRAINT "recipe_tag_pkey" PRIMARY KEY ("recipe_id","tag_id")
);

-- CreateTable
CREATE TABLE "media_asset" (
    "id" UUID NOT NULL,
    "origin" "media_origin" NOT NULL,
    "storage_key" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_variant" (
    "id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "kind" "media_variant_kind" NOT NULL,
    "storage_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,

    CONSTRAINT "media_variant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_media" (
    "recipe_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "role" "recipe_media_role" NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "recipe_media_pkey" PRIMARY KEY ("recipe_id","role","asset_id")
);

-- CreateTable
CREATE TABLE "import_job" (
    "id" UUID NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "import_job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_job_media" (
    "job_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "import_job_media_pkey" PRIMARY KEY ("job_id","asset_id")
);

-- CreateTable
CREATE TABLE "import_draft" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "import_draft_status" NOT NULL DEFAULT 'PENDING_REVIEW',
    "content" JSONB NOT NULL,
    "recipe_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "import_draft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_draft_media" (
    "draft_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "import_draft_media_pkey" PRIMARY KEY ("draft_id","asset_id")
);

-- CreateTable
CREATE TABLE "image_generation_job" (
    "id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error_code" TEXT,
    "model" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "asset_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "image_generation_job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authorized_device" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "authorized_device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_session" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "device_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "setup_token" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "device_id" UUID,

    CONSTRAINT "setup_token_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recipe_status_updated_at_idx" ON "recipe"("status", "updated_at");

-- CreateIndex
CREATE INDEX "recipe_deleted_at_idx" ON "recipe"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "ingredient_group_recipe_id_position_key" ON "ingredient_group"("recipe_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ingredient_group_id_position_key" ON "ingredient"("group_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "preparation_step_recipe_id_position_key" ON "preparation_step"("recipe_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_tip_recipe_id_position_key" ON "recipe_tip"("recipe_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "category_normalized_name_key" ON "category"("normalized_name");

-- CreateIndex
CREATE INDEX "recipe_category_category_id_idx" ON "recipe_category"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "tag_normalized_name_key" ON "tag"("normalized_name");

-- CreateIndex
CREATE INDEX "recipe_tag_tag_id_idx" ON "recipe_tag"("tag_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_asset_storage_key_key" ON "media_asset"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "media_asset_sha256_key" ON "media_asset"("sha256");

-- CreateIndex
CREATE INDEX "media_asset_expires_at_idx" ON "media_asset"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "media_variant_storage_key_key" ON "media_variant"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "media_variant_asset_id_kind_key" ON "media_variant"("asset_id", "kind");

-- CreateIndex
CREATE INDEX "recipe_media_asset_id_idx" ON "recipe_media"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_media_recipe_id_role_position_key" ON "recipe_media"("recipe_id", "role", "position");

-- CreateIndex
CREATE INDEX "import_job_status_created_at_idx" ON "import_job"("status", "created_at");

-- CreateIndex
CREATE INDEX "import_job_media_asset_id_idx" ON "import_job_media"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_job_media_job_id_position_key" ON "import_job_media"("job_id", "position");

-- CreateIndex
CREATE INDEX "import_draft_status_created_at_idx" ON "import_draft"("status", "created_at");

-- CreateIndex
CREATE INDEX "import_draft_recipe_id_idx" ON "import_draft"("recipe_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_draft_job_id_position_key" ON "import_draft"("job_id", "position");

-- CreateIndex
CREATE INDEX "import_draft_media_asset_id_idx" ON "import_draft_media"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_draft_media_draft_id_position_key" ON "import_draft_media"("draft_id", "position");

-- CreateIndex
CREATE INDEX "image_generation_job_recipe_id_idx" ON "image_generation_job"("recipe_id");

-- CreateIndex
CREATE INDEX "image_generation_job_asset_id_idx" ON "image_generation_job"("asset_id");

-- CreateIndex
CREATE INDEX "image_generation_job_status_created_at_idx" ON "image_generation_job"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "device_session_token_hash_key" ON "device_session"("token_hash");

-- CreateIndex
CREATE INDEX "device_session_device_id_idx" ON "device_session"("device_id");

-- CreateIndex
CREATE INDEX "device_session_expires_at_idx" ON "device_session"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "setup_token_token_hash_key" ON "setup_token"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "setup_token_device_id_key" ON "setup_token"("device_id");

-- AddForeignKey
ALTER TABLE "ingredient_group" ADD CONSTRAINT "ingredient_group_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient" ADD CONSTRAINT "ingredient_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "ingredient_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preparation_step" ADD CONSTRAINT "preparation_step_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_tip" ADD CONSTRAINT "recipe_tip_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_category" ADD CONSTRAINT "recipe_category_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_category" ADD CONSTRAINT "recipe_category_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_tag" ADD CONSTRAINT "recipe_tag_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_tag" ADD CONSTRAINT "recipe_tag_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_variant" ADD CONSTRAINT "media_variant_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_media" ADD CONSTRAINT "recipe_media_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_media" ADD CONSTRAINT "recipe_media_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_job_media" ADD CONSTRAINT "import_job_media_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "import_job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_job_media" ADD CONSTRAINT "import_job_media_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_draft" ADD CONSTRAINT "import_draft_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "import_job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_draft" ADD CONSTRAINT "import_draft_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_draft_media" ADD CONSTRAINT "import_draft_media_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "import_draft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_draft_media" ADD CONSTRAINT "import_draft_media_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "image_generation_job" ADD CONSTRAINT "image_generation_job_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "image_generation_job" ADD CONSTRAINT "image_generation_job_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_session" ADD CONSTRAINT "device_session_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "authorized_device"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "setup_token" ADD CONSTRAINT "setup_token_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "authorized_device"("id") ON DELETE SET NULL ON UPDATE CASCADE;

