ALTER TABLE "FactoryWakeReceipt" ADD COLUMN "sequence" serial NOT NULL;--> statement-breakpoint
ALTER TABLE "FactoryWakeReceipt" ADD COLUMN "post" text;--> statement-breakpoint
ALTER TABLE "FactoryWakeReceipt" ADD COLUMN "sessionId" text;--> statement-breakpoint
ALTER TABLE "FactoryWakeReceipt" ADD COLUMN "deliveryId" text;--> statement-breakpoint
ALTER TABLE "FactoryWakeReceipt" ADD COLUMN "outcome" text;--> statement-breakpoint
CREATE INDEX "board_thread_run" ON "FactoryWakeReceipt" USING btree ("board","thread","sequence");