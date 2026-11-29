CREATE TABLE "ImageGalleryEntry" (
	"id" serial PRIMARY KEY NOT NULL,
	"branchId" uuid NOT NULL,
	"callId" text NOT NULL,
	"artifactId" text NOT NULL,
	"name" text NOT NULL,
	"source" jsonb NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ImageGalleryEntry_branchId_callId_artifactId_unique" UNIQUE("branchId","callId","artifactId")
);
--> statement-breakpoint
ALTER TABLE "ImageGalleryEntry" ADD CONSTRAINT "ImageGalleryEntry_branchId_EveConversation_id_fk" FOREIGN KEY ("branchId") REFERENCES "public"."EveConversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ImageGalleryEntry_branchId_index" ON "ImageGalleryEntry" USING btree ("branchId");