CREATE TABLE "datacenters" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"display_name" text,
	"provider" text NOT NULL,
	"provider_type" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"city" text,
	"state" text,
	"country" text DEFAULT 'US' NOT NULL,
	"region" text,
	"opened" integer,
	"capacity_mw" double precision,
	"pue" double precision,
	"renewable" boolean,
	"availability_zones" integer,
	"certifications" jsonb,
	"verified" boolean DEFAULT false NOT NULL,
	"source" text,
	"power_status" text DEFAULT 'none' NOT NULL,
	"water_status" text DEFAULT 'none' NOT NULL,
	"peering_db_id" integer,
	"net_count" integer,
	"ix_count" integer,
	"carrier_count" integer,
	"address1" text,
	"address2" text,
	"zipcode" text,
	"clli" text,
	"url" text,
	"status_dashboard" text,
	"metadata_extra" jsonb,
	"last_updated" timestamp with time zone DEFAULT now(),
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "pricing" (
	"datacenter_id" text PRIMARY KEY NOT NULL,
	"provider" text,
	"region" text,
	"display_name" text,
	"country" text,
	"compute_price_per_hour" double precision,
	"compute_price_per_month" double precision,
	"storage_price_per_gb_month" double precision,
	"storage_baseline_1tb_month" double precision,
	"data_transfer_egress_per_gb" double precision,
	"data_transfer_baseline_10tb_month" double precision,
	"database_price_per_hour" double precision,
	"database_price_per_month" double precision,
	"total_baseline_monthly" double precision,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "providers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"full_name" text,
	"type" text,
	"color" text,
	"text_color" text,
	"website" text,
	"logo_url" text
);
--> statement-breakpoint
ALTER TABLE "pricing" ADD CONSTRAINT "pricing_datacenter_id_datacenters_id_fk" FOREIGN KEY ("datacenter_id") REFERENCES "public"."datacenters"("id") ON DELETE cascade ON UPDATE no action;