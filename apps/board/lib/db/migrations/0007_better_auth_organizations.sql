CREATE TABLE "member" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" uuid NOT NULL,
	"userId" text NOT NULL,
	"role" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"organizationId" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text,
	"status" text NOT NULL,
	"inviterId" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "active_organization_id" text;--> statement-breakpoint
ALTER TABLE "BoardWorkspace" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "BoardWorkspace" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "BoardWorkspace" ADD COLUMN "logo" text;--> statement-breakpoint
ALTER TABLE "BoardWorkspace" ADD COLUMN "metadata" text;--> statement-breakpoint
ALTER TABLE "BoardWorkspace" ADD COLUMN "createdAt" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_organizationId_BoardWorkspace_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."BoardWorkspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organizationId_BoardWorkspace_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."BoardWorkspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviterId_user_id_fk" FOREIGN KEY ("inviterId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "member_organization_user" ON "member" USING btree ("organizationId","userId");--> statement-breakpoint
CREATE INDEX "member_user" ON "member" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "invitation_workspace_email" ON "invitation" USING btree ("organizationId","email");--> statement-breakpoint
ALTER TABLE "BoardWorkspace" ADD CONSTRAINT "BoardWorkspace_slug_unique" UNIQUE("slug");
--> statement-breakpoint
-- Preserve UUIDs, storage namespaces, owner bindings and demo initialization.
UPDATE "BoardWorkspace" w SET "slug" = 'board-' || w.id, "name" = u.name || '’s workspace', "logo" = u.image
FROM "user" u WHERE w."ownerId" = u.id;
--> statement-breakpoint
ALTER TABLE "BoardWorkspace" ALTER COLUMN "name" SET NOT NULL, ALTER COLUMN "slug" SET NOT NULL;
--> statement-breakpoint
INSERT INTO "member" (id,"organizationId","userId",role)
SELECT gen_random_uuid()::text,id,"ownerId",'owner' FROM "BoardWorkspace";
--> statement-breakpoint
INSERT INTO "member" (id,"organizationId","userId",role,"createdAt")
SELECT gen_random_uuid()::text,g."workspaceId",u.id,'member',g."changedAt"
FROM "BoardGrant" g JOIN "user" u ON lower(u.email)=g.email AND u.email_verified
WHERE g.granted ON CONFLICT ("organizationId","userId") DO NOTHING;
--> statement-breakpoint
-- Unclaimed grants retain their original indefinite validity. Revoked grants
-- create neither a membership nor an invitation. Legacy BoardInvitation stays intact.
INSERT INTO "invitation" (id,"organizationId",email,role,status,"inviterId","createdAt","expiresAt")
SELECT gen_random_uuid()::text,w.id,g.email,'member','pending',w."ownerId",g."changedAt",'9999-12-31'
FROM "BoardGrant" g JOIN "BoardWorkspace" w ON g."workspaceId"=w.id
WHERE g.granted AND NOT EXISTS (SELECT 1 FROM "user" u WHERE lower(u.email)=g.email AND u.email_verified);
--> statement-breakpoint
DROP TABLE "BoardGrant";
