CREATE TABLE "BoardNativeMatch" (
	"id" text PRIMARY KEY NOT NULL,
	"deployment" text NOT NULL,
	"event" jsonb,
	"lease" text,
	"expires" timestamp with time zone NOT NULL
);
