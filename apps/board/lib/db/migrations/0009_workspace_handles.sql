CREATE TABLE "BoardHandle" (
	"workspace" text NOT NULL,
	"userId" text NOT NULL,
	"handle" text NOT NULL,
	CONSTRAINT "BoardHandle_workspace_userId_pk" PRIMARY KEY("workspace","userId")
);
--> statement-breakpoint
ALTER TABLE "BoardHandle" ADD CONSTRAINT "BoardHandle_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_handle_workspace_name" ON "BoardHandle" USING btree ("workspace","handle");