CREATE TYPE "public"."fulfillment_method" AS ENUM('PICKUP', 'DELIVERY');--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'OUT_FOR_DELIVERY' BEFORE 'COMPLETED';--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_amounts_nonneg";--> statement-breakpoint
DROP INDEX "uq_orders_active_pickup_code";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "fulfillment_method" "fulfillment_method" DEFAULT 'PICKUP' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_fee_idr" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_address" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_notes" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_lat" double precision;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_lng" double precision;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "courier_name" varchar(100);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "courier_phone" varchar(25);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "courier_vehicle" varchar(60);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "dispatched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_orders_active_pickup_code" ON "orders" USING btree ("merchant_id","pickup_code") WHERE status NOT IN ('COMPLETED', 'CANCELLED', 'EXPIRED');--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_amounts_nonneg" CHECK (
      "orders"."subtotal_original_idr" >= 0 AND "orders"."subtotal_recovery_idr" >= 0 AND
      "orders"."voucher_discount_idr" >= 0 AND "orders"."platform_commission_idr" >= 0 AND
      "orders"."delivery_fee_idr" >= 0 AND
      "orders"."total_customer_paid_idr" >= 0 AND "orders"."net_merchant_payout_idr" >= 0);