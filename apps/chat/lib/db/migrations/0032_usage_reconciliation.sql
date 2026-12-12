CREATE TABLE "EveUsageReconciliation" (
	"ownerId" text PRIMARY KEY NOT NULL,
	"reconciledAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "EveUsageReconciliation" ADD CONSTRAINT "EveUsageReconciliation_ownerId_user_id_fk" FOREIGN KEY ("ownerId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO "EveUsageReconciliation" ("ownerId", "reconciledAt")
SELECT "id", "eve_usage_reconciled_at" FROM "user" WHERE "eve_usage_reconciled_at" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "user" DROP COLUMN "eve_usage_reconciled_at";