ALTER TABLE "telemetry_events" ADD COLUMN "account_id" text;--> statement-breakpoint
CREATE INDEX "telemetry_events_account_created_idx" ON "telemetry_events" USING btree ("account_id","created_at");
