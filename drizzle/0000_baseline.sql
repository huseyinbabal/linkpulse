-- Hand-edited baseline (SPEC-drizzle.md §3): IF NOT EXISTS so a V1 dev database, whose links
-- table was created by the old db/schema.sql, adopts this migration without changes or data loss.
-- Columns are exactly as generated. Do not hand-edit any later migration.
CREATE TABLE IF NOT EXISTS "links" (
	"code" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
