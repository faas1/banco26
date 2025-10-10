CREATE TABLE "pluggy_items" (
	"id" text PRIMARY KEY NOT NULL,
	"connector_id" integer NOT NULL,
	"connector_name" text NOT NULL,
	"status" text NOT NULL,
	"execution_status" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
