CREATE SCHEMA "factory_board";
--> statement-breakpoint
CREATE TABLE "account" (
	"access_token" text,
	"access_token_expires_at" timestamp,
	"account_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"id_token" text,
	"password" text,
	"provider_id" text NOT NULL,
	"refresh_token" text,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"updated_at" timestamp NOT NULL,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "EveWorkflowBackend" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"world" text NOT NULL,
	CONSTRAINT "EveWorkflowBackend_singleton" CHECK ("EveWorkflowBackend"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "session" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"ip_address" text,
	"token" text NOT NULL,
	"updated_at" timestamp NOT NULL,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"image" text,
	"name" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "FactoryBoardAccount" (
	"userId" text PRIMARY KEY NOT NULL,
	"handle" text NOT NULL,
	CONSTRAINT "FactoryBoardAccount_handle_unique" UNIQUE("handle")
);
--> statement-breakpoint
CREATE TABLE "FactoryWakeLease" (
	"board" text NOT NULL,
	"thread" text NOT NULL,
	"owner" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	CONSTRAINT "FactoryWakeLease_board_thread_pk" PRIMARY KEY("board","thread")
);
--> statement-breakpoint
CREATE TABLE "FactoryWakeReceipt" (
	"board" text NOT NULL,
	"thread" text NOT NULL,
	"cursor" text NOT NULL,
	CONSTRAINT "FactoryWakeReceipt_board_thread_cursor_pk" PRIMARY KEY("board","thread","cursor")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "FactoryBoardAccount" ADD CONSTRAINT "FactoryBoardAccount_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;