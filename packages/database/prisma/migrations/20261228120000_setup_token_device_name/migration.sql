-- The administrator names the device when creating the link. No earlier version of the
-- application could create setup tokens, so the table is empty and needs no default.
ALTER TABLE "setup_token" ADD COLUMN "device_name" TEXT NOT NULL;
ALTER TABLE "setup_token"
  ADD CONSTRAINT "setup_token_device_name_not_blank" CHECK ("device_name" ~ '\S');
