ALTER TABLE "users"
  ADD COLUMN "phone" VARCHAR(10),
  ADD COLUMN "default_address" VARCHAR(255),
  ADD COLUMN "default_zone_id" INTEGER;

ALTER TABLE "users"
  ADD CONSTRAINT "users_default_zone_id_fkey"
  FOREIGN KEY ("default_zone_id") REFERENCES "shipping_zones"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "users"
  ADD CONSTRAINT "users_default_address_zone_check"
  CHECK (("default_address" IS NULL) = ("default_zone_id" IS NULL));

ALTER TABLE "users"
  ADD CONSTRAINT "users_phone_format_check"
  CHECK ("phone" IS NULL OR "phone" ~ '^0[0-9]{9}$');
