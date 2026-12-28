CREATE TABLE "BoardAgent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace" text NOT NULL,
	"createdBy" text,
	"name" text NOT NULL,
	"handle" text NOT NULL,
	"instructions" text NOT NULL,
	"model" text,
	"paused" boolean DEFAULT false NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "BoardAgent" ADD CONSTRAINT "BoardAgent_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_agent_workspace" ON "BoardAgent" USING btree ("workspace");--> statement-breakpoint
CREATE UNIQUE INDEX "board_agent_handle" ON "BoardAgent" USING btree ("workspace","handle");