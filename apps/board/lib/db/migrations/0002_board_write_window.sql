CREATE TABLE "BoardWriteWindow" (
	"userId" text NOT NULL,
	"action" text NOT NULL,
	"minute" timestamp with time zone NOT NULL,
	"used" integer NOT NULL,
	CONSTRAINT "BoardWriteWindow_userId_action_pk" PRIMARY KEY("userId","action")
);
--> statement-breakpoint
ALTER TABLE "BoardWriteWindow" ADD CONSTRAINT "BoardWriteWindow_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;