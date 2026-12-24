CREATE TABLE "BoardAgentBudget" (
	"key" text PRIMARY KEY NOT NULL,
	"window" timestamp with time zone NOT NULL,
	"used" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "BoardGrant" (
	"workspaceId" uuid NOT NULL,
	"email" text NOT NULL,
	"granted" boolean NOT NULL,
	"changedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "BoardGrant_workspaceId_email_pk" PRIMARY KEY("workspaceId","email")
);
--> statement-breakpoint
CREATE TABLE "BoardWorkspace" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ownerId" text NOT NULL,
	"demo" boolean DEFAULT false NOT NULL,
	"initialized" boolean DEFAULT false NOT NULL,
	CONSTRAINT "BoardWorkspace_ownerId_unique" UNIQUE("ownerId")
);
--> statement-breakpoint
ALTER TABLE "BoardGrant" ADD CONSTRAINT "BoardGrant_workspaceId_BoardWorkspace_id_fk" FOREIGN KEY ("workspaceId") REFERENCES "public"."BoardWorkspace"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "BoardWorkspace" ADD CONSTRAINT "BoardWorkspace_ownerId_user_id_fk" FOREIGN KEY ("ownerId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_grant_email" ON "BoardGrant" USING btree ("email");