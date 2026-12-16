CREATE TABLE "crawler_hits" (
	"day" date NOT NULL,
	"bot" text NOT NULL,
	"path" text NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crawler_hits_day_bot_path_pk" PRIMARY KEY("day","bot","path")
);
--> statement-breakpoint
CREATE TABLE "site_clicks" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "site_clicks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"view_key" text NOT NULL,
	"visitor_hash" text NOT NULL,
	"path" text NOT NULL,
	"target" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "view_key" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "network" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "browser" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "os" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "tag" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "campaign" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "signals" text;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "seconds" integer;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "scroll" integer;--> statement-breakpoint
ALTER TABLE "page_views" ADD COLUMN "interacted" boolean;--> statement-breakpoint
CREATE INDEX "site_clicks_created_idx" ON "site_clicks" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "site_clicks_view_idx" ON "site_clicks" USING btree ("view_key");--> statement-breakpoint
CREATE UNIQUE INDEX "page_views_key_idx" ON "page_views" USING btree ("view_key");