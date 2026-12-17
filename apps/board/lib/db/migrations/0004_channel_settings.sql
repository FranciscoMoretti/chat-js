CREATE TABLE "BoardChannelDetails" (
	"path" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"topic" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "BoardChannelPreferences" (
	"path" text NOT NULL,
	"userId" text NOT NULL,
	"position" text NOT NULL,
	CONSTRAINT "BoardChannelPreferences_userId_path_pk" PRIMARY KEY("userId","path")
);
--> statement-breakpoint
ALTER TABLE "BoardChannelPreferences" ADD CONSTRAINT "BoardChannelPreferences_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;