CREATE TABLE "offer_waitlist" (
	"id" text PRIMARY KEY NOT NULL,
	"offer_id" text NOT NULL,
	"account_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notified_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "offer_waitlist" ADD CONSTRAINT "offer_waitlist_offer_id_business_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "business_offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_waitlist" ADD CONSTRAINT "offer_waitlist_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "offer_waitlist_offer_account_idx" ON "offer_waitlist" USING btree ("offer_id","account_id");--> statement-breakpoint
CREATE INDEX "offer_waitlist_account_idx" ON "offer_waitlist" USING btree ("account_id");
