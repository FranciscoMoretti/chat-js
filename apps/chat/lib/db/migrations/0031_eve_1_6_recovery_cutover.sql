-- Existing bindings belong to the retired runtime. Keep their data and ledger.
ALTER TABLE "EveConversation" ADD COLUMN "recoveryEnabled" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "EveConversation" ALTER COLUMN "recoveryEnabled" SET DEFAULT true;
