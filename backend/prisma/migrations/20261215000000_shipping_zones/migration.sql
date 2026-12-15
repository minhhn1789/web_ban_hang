CREATE TABLE "shipping_zones" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(2) NOT NULL,
    "fee" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "shipping_zones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shipping_zones_code_key" UNIQUE ("code"),
    CONSTRAINT "shipping_zones_code_check" CHECK ("code" IN ('FL', 'LC', 'TL')),
    CONSTRAINT "shipping_zones_fee_check" CHECK ("fee" >= 0)
);
