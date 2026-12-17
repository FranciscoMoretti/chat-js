CREATE TABLE "BoardInvitation" (
	"email" text PRIMARY KEY NOT NULL,
	"granted" boolean NOT NULL,
	"changedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"changedBy" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "BoardPreferences" (
	"userId" text PRIMARY KEY NOT NULL,
	"mentions" boolean DEFAULT true NOT NULL,
	"replies" boolean DEFAULT true NOT NULL,
	"tasks" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "BoardInvitation" ADD CONSTRAINT "BoardInvitation_changedBy_user_id_fk" FOREIGN KEY ("changedBy") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "BoardPreferences" ADD CONSTRAINT "BoardPreferences_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;