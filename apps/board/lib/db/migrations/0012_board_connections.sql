CREATE TABLE "BoardConnection" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"path" text NOT NULL,
	"digest" text NOT NULL,
	"createdBy" text NOT NULL,
	CONSTRAINT "BoardConnection_name_unique" UNIQUE("name"),
	CONSTRAINT "BoardConnection_digest_unique" UNIQUE("digest")
);
--> statement-breakpoint
ALTER TABLE "BoardConnection" ADD CONSTRAINT "BoardConnection_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;