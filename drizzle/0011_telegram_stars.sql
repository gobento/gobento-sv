ALTER TABLE "payments" ADD COLUMN "telegram_charge_id" text;--> statement-breakpoint
ALTER TABLE "monthly_settlements" ADD COLUMN "telegram_total_amount" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "monthly_settlements" ADD COLUMN "telegram_payment_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "monthly_settlements" ADD COLUMN "telegram_currency" text;
