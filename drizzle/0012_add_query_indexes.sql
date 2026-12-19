CREATE INDEX "business_locations_business_idx" ON "business_locations" USING btree ("business_account_id");--> statement-breakpoint
CREATE INDEX "business_offers_business_idx" ON "business_offers" USING btree ("business_account_id");--> statement-breakpoint
CREATE INDEX "business_offers_location_idx" ON "business_offers" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "business_offers_active_idx" ON "business_offers" USING btree ("created_at") WHERE "business_offers"."is_active";--> statement-breakpoint
CREATE INDEX "business_profiles_verification_idx" ON "business_profiles" USING btree ("verification_status");--> statement-breakpoint
CREATE INDEX "charity_profiles_verification_idx" ON "charity_profiles" USING btree ("verification_status");--> statement-breakpoint
CREATE INDEX "complaints_business_idx" ON "complaints" USING btree ("business_account_id");--> statement-breakpoint
CREATE INDEX "employees_employer_idx" ON "employees" USING btree ("employer_account_id");--> statement-breakpoint
CREATE INDEX "favorite_locations_location_idx" ON "favorite_locations" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "monthly_settlements_business_idx" ON "monthly_settlements" USING btree ("business_account_id");--> statement-breakpoint
CREATE INDEX "payments_reservation_idx" ON "payments" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "payments_status_idx" ON "payments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "payments_tether_tx_hash_idx" ON "payments" USING btree ("tether_tx_hash");--> statement-breakpoint
CREATE INDEX "pickup_requests_business_idx" ON "pickup_requests" USING btree ("business_account_id");--> statement-breakpoint
CREATE INDEX "pickup_requests_charity_idx" ON "pickup_requests" USING btree ("charity_account_id");--> statement-breakpoint
CREATE INDEX "pickup_requests_status_idx" ON "pickup_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "push_subscriptions_account_idx" ON "push_subscriptions" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "recurring_gifts_business_idx" ON "recurring_gifts" USING btree ("business_account_id");--> statement-breakpoint
CREATE INDEX "recurring_gifts_charity_idx" ON "recurring_gifts" USING btree ("charity_account_id");--> statement-breakpoint
CREATE INDEX "recurring_gifts_due_idx" ON "recurring_gifts" USING btree ("status","next_occurrence_at");--> statement-breakpoint
CREATE INDEX "reservation_invites_reservation_idx" ON "reservation_invites" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "reservations_user_account_idx" ON "reservations" USING btree ("user_account_id");--> statement-breakpoint
CREATE INDEX "reservations_offer_status_idx" ON "reservations" USING btree ("offer_id","status");--> statement-breakpoint
CREATE INDEX "reservations_active_offer_idx" ON "reservations" USING btree ("offer_id") WHERE "reservations"."status" = 'active';--> statement-breakpoint
CREATE INDEX "reservations_reserved_at_idx" ON "reservations" USING btree ("reserved_at");--> statement-breakpoint
CREATE INDEX "sessions_account_idx" ON "sessions" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "settlement_payments_settlement_idx" ON "settlement_payments" USING btree ("settlement_id");
