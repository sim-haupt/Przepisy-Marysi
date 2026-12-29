-- Devices that ask for access and wait for an answer.
CREATE TABLE "access_request" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "device_token_hash" TEXT NOT NULL,
    "approval_token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "granted_at" TIMESTAMPTZ(3),

    CONSTRAINT "access_request_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "access_request_name_not_blank" CHECK ("name" ~ '\S'),
    CONSTRAINT "access_request_token_hashes_valid" CHECK (
      "device_token_hash" ~ '^[0-9a-f]{64}$' AND "approval_token_hash" ~ '^[0-9a-f]{64}$'
    ),
    CONSTRAINT "access_request_expires_later" CHECK ("expires_at" > "created_at")
);

CREATE UNIQUE INDEX "access_request_device_token_hash_key" ON "access_request"("device_token_hash");
CREATE UNIQUE INDEX "access_request_approval_token_hash_key" ON "access_request"("approval_token_hash");
