CREATE SCHEMA IF NOT EXISTS "app";
--> statement-breakpoint
CREATE TABLE "app"."clinics" (
	"clinic_id" text PRIMARY KEY NOT NULL,
	"clinic_name" text NOT NULL,
	"city" text,
	"state" text,
	"region" text,
	"lat" double precision,
	"lng" double precision
);
--> statement-breakpoint
CREATE TABLE "app"."conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_email" text NOT NULL,
	"title" text NOT NULL,
	"kind" text DEFAULT 'default' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."drug_demand" (
	"clinic_id" text NOT NULL,
	"ndc" text NOT NULL,
	"avg_weekly_usage" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."drugs" (
	"ndc" text PRIMARY KEY NOT NULL,
	"drug_name" text NOT NULL,
	"generic_name" text,
	"drug_form" text,
	"package_description" text,
	"unit_cost_usd" double precision NOT NULL,
	"primary_supplier_id" text,
	"therapeutic_class" text,
	"audit_trail" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"user_email" text NOT NULL,
	"value" text NOT NULL,
	"rationale" text,
	"trace_id" text,
	"mlflow_assessment_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."inventory_lots" (
	"lot_record_id" text PRIMARY KEY NOT NULL,
	"clinic_id" text NOT NULL,
	"ndc" text NOT NULL,
	"lot_number" text,
	"expiration_date" date NOT NULL,
	"quantity_on_hand" integer NOT NULL,
	"unit_cost_usd" double precision NOT NULL,
	"supplier_id" text,
	"avg_weekly_usage" double precision,
	"surplus_units" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"position" integer NOT NULL,
	"trace_id" text,
	"thinking" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"canceled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."refund_claims" (
	"claim_id" text PRIMARY KEY NOT NULL,
	"wastage_id" text,
	"supplier_id" text NOT NULL,
	"clinic_id" text NOT NULL,
	"ndc" text NOT NULL,
	"claim_amount_usd" double precision NOT NULL,
	"credited_amount_usd" double precision DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"created_date" date,
	"submitted_date" date,
	"approved_date" date,
	"credited_date" date,
	"denied_date" date,
	"denial_reason" text,
	"policy_id" text,
	"created_by" text,
	"batch_id" text,
	"audit_trail" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"supplier_emails" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."refund_policies" (
	"policy_id" text PRIMARY KEY NOT NULL,
	"supplier_id" text NOT NULL,
	"revision" integer,
	"effective_date" date,
	"end_date" date,
	"filing_window_days" integer NOT NULL,
	"credit_pct_unopened_expired" integer,
	"partial_vial_creditable" boolean,
	"partial_vial_credit_pct" integer,
	"damaged_creditable" boolean,
	"recall_credit_pct" integer,
	"policy_document" text,
	"is_current" boolean,
	"audit_trail" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."suppliers" (
	"supplier_id" text PRIMARY KEY NOT NULL,
	"supplier_name" text NOT NULL,
	"supplier_type" text,
	"claims_contact" text
);
--> statement-breakpoint
CREATE TABLE "app"."transfer_candidates" (
	"priority_rank" integer PRIMARY KEY NOT NULL,
	"lot_record_id" text NOT NULL,
	"ndc" text NOT NULL,
	"drug_name" text,
	"lot_number" text,
	"expiration_date" date,
	"from_clinic_id" text NOT NULL,
	"to_clinic_id" text NOT NULL,
	"to_clinic_avg_weekly_usage" double precision,
	"surplus_units" integer,
	"transfer_units" integer NOT NULL,
	"unit_cost_usd" double precision,
	"transfer_value_usd" double precision NOT NULL,
	"transfer_id" text
);
--> statement-breakpoint
CREATE TABLE "app"."transfer_requests" (
	"transfer_id" text PRIMARY KEY NOT NULL,
	"from_clinic_id" text NOT NULL,
	"to_clinic_id" text NOT NULL,
	"ndc" text NOT NULL,
	"lot_number" text,
	"lot_record_id" text,
	"quantity" integer NOT NULL,
	"value_usd" double precision NOT NULL,
	"requested_by" text,
	"requested_date" date,
	"status" text DEFAULT 'requested' NOT NULL,
	"received_date" date,
	"cold_chain" boolean DEFAULT false NOT NULL,
	"audit_trail" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."wastage_logs" (
	"wastage_id" text PRIMARY KEY NOT NULL,
	"clinic_id" text NOT NULL,
	"ndc" text NOT NULL,
	"supplier_id" text,
	"lot_number" text,
	"expiration_date" date,
	"quantity" double precision NOT NULL,
	"unit_cost_usd" double precision,
	"wastage_cost_usd" double precision NOT NULL,
	"reason" text NOT NULL,
	"wastage_date" date,
	"discovered_date" date,
	"logged_date" date,
	"logged_by" text,
	"logged_by_role" text,
	"notes" text,
	"photo_filename" text,
	"photo_attached" boolean DEFAULT false NOT NULL,
	"log_status" text DEFAULT 'pending_review' NOT NULL,
	"approved_by" text,
	"approved_date" date,
	"source_system" text,
	"policy_id" text,
	"filing_window_days" integer,
	"filing_deadline" date,
	"is_claimable" boolean DEFAULT false NOT NULL,
	"claimable_amount_usd" double precision DEFAULT 0 NOT NULL,
	"claim_id" text,
	"claim_status" text DEFAULT 'No claim' NOT NULL,
	"audit_trail" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."feedback" ADD CONSTRAINT "feedback_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "app"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "app"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversations_user_idx" ON "app"."conversations" USING btree ("user_email","updated_at");--> statement-breakpoint
CREATE INDEX "conversations_kind_idx" ON "app"."conversations" USING btree ("user_email","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "drug_demand_pk" ON "app"."drug_demand" USING btree ("clinic_id","ndc");--> statement-breakpoint
CREATE INDEX "feedback_message_idx" ON "app"."feedback" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "inventory_lots_clinic_idx" ON "app"."inventory_lots" USING btree ("clinic_id","expiration_date");--> statement-breakpoint
CREATE INDEX "inventory_lots_ndc_idx" ON "app"."inventory_lots" USING btree ("ndc");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_convo_pos_uq" ON "app"."messages" USING btree ("conversation_id","position");--> statement-breakpoint
CREATE INDEX "refund_claims_status_idx" ON "app"."refund_claims" USING btree ("status");--> statement-breakpoint
CREATE INDEX "refund_claims_supplier_idx" ON "app"."refund_claims" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "refund_claims_wastage_idx" ON "app"."refund_claims" USING btree ("wastage_id");--> statement-breakpoint
CREATE INDEX "refund_policies_supplier_idx" ON "app"."refund_policies" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "transfer_requests_status_idx" ON "app"."transfer_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "wastage_logs_status_idx" ON "app"."wastage_logs" USING btree ("log_status");--> statement-breakpoint
CREATE INDEX "wastage_logs_clinic_idx" ON "app"."wastage_logs" USING btree ("clinic_id","logged_date");--> statement-breakpoint
CREATE INDEX "wastage_logs_deadline_idx" ON "app"."wastage_logs" USING btree ("filing_deadline");