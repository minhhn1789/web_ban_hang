CREATE TYPE "order_status" AS ENUM ('PENDING', 'PROCESSING', 'SHIPPING', 'COMPLETED', 'CANCELLED', 'DELIVERY_FAILED', 'CLOSED_FAILED');
CREATE TABLE "orders" (
 "id" SERIAL PRIMARY KEY, "user_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
 "zone_id" INTEGER NOT NULL REFERENCES "shipping_zones"("id") ON DELETE RESTRICT,
 "zone_code" VARCHAR(2) NOT NULL, "buyer_name" VARCHAR(100) NOT NULL, "buyer_phone" VARCHAR(10) NOT NULL,
 "recipient_name" VARCHAR(100) NOT NULL, "recipient_phone" VARCHAR(10) NOT NULL, "address" VARCHAR(255) NOT NULL,
 "delivery_date" DATE NOT NULL, "card_message" VARCHAR(500), "shop_note" VARCHAR(500),
 "payment_method" VARCHAR(10) NOT NULL DEFAULT 'COD', "subtotal" INTEGER NOT NULL CHECK ("subtotal" >= 0),
 "shipping_fee" INTEGER NOT NULL CHECK ("shipping_fee" >= 0), "total" INTEGER NOT NULL CHECK ("total" = "subtotal" + "shipping_fee"),
 "status" "order_status" NOT NULL DEFAULT 'PENDING', "idempotency_key" VARCHAR(100) NOT NULL,
 "request_hash" CHAR(64) NOT NULL, "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updated_at" TIMESTAMPTZ(6) NOT NULL,
 CONSTRAINT "orders_user_id_idempotency_key_key" UNIQUE ("user_id", "idempotency_key")
);
CREATE INDEX "orders_user_id_created_at_idx" ON "orders"("user_id", "created_at");
CREATE INDEX "orders_status_delivery_date_idx" ON "orders"("status", "delivery_date");
CREATE INDEX "orders_created_at_idx" ON "orders"("created_at");
ALTER TABLE "orders" ADD COLUMN "paid_at" TIMESTAMPTZ(6);
CREATE TABLE "order_items" (
 "id" SERIAL PRIMARY KEY, "order_id" INTEGER NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
 "product_id" INTEGER NOT NULL REFERENCES "products"("id") ON DELETE RESTRICT,
 "product_code" VARCHAR(20) NOT NULL, "product_name" VARCHAR(150) NOT NULL,
 "unit_price" INTEGER NOT NULL CHECK ("unit_price" > 0), "quantity" INTEGER NOT NULL CHECK ("quantity" > 0),
 "line_total" INTEGER NOT NULL CHECK ("line_total" = "unit_price" * "quantity"),
 CONSTRAINT "order_items_order_id_product_id_key" UNIQUE ("order_id", "product_id")
);
CREATE TABLE "order_status_history" (
 "id" SERIAL PRIMARY KEY, "order_id" INTEGER NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
 "actor_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
 "from_status" "order_status", "to_status" "order_status" NOT NULL,
 "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "order_status_history_order_id_created_at_id_idx" ON "order_status_history"("order_id", "created_at", "id");
ALTER TABLE "order_status_history" ADD COLUMN "reason" VARCHAR(500), ADD COLUMN "internal_note" VARCHAR(500), ADD COLUMN "restocked" BOOLEAN;
