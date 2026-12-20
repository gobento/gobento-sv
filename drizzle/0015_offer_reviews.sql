CREATE TABLE "offer_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"reservation_id" text NOT NULL,
	"offer_id" text NOT NULL,
	"business_account_id" text NOT NULL,
	"user_account_id" text NOT NULL,
	"author_name" text NOT NULL,
	"rating" integer NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offer_reviews_reservation_id_unique" UNIQUE("reservation_id")
);
--> statement-breakpoint
ALTER TABLE "offer_reviews" ADD CONSTRAINT "offer_reviews_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_reviews" ADD CONSTRAINT "offer_reviews_offer_id_business_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "business_offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_reviews" ADD CONSTRAINT "offer_reviews_business_account_id_accounts_id_fk" FOREIGN KEY ("business_account_id") REFERENCES "accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_reviews" ADD CONSTRAINT "offer_reviews_user_account_id_accounts_id_fk" FOREIGN KEY ("user_account_id") REFERENCES "accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offer_reviews_offer_idx" ON "offer_reviews" USING btree ("offer_id");--> statement-breakpoint
CREATE INDEX "offer_reviews_business_idx" ON "offer_reviews" USING btree ("business_account_id");--> statement-breakpoint
CREATE INDEX "offer_reviews_user_idx" ON "offer_reviews" USING btree ("user_account_id");
