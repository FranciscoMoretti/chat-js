import { and, eq } from "drizzle-orm";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { project, eveChatProject } from "./db/project-schema";

export const assignCreationProject: NonNullable<
  ChatServerIntegration["onCreate"]
> = async ({ tx, chatId, ownerId, projectId }) => {
  if (projectId === undefined) {
    return;
  }
  const [target] = await tx
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.id, projectId), eq(project.userId, ownerId)))
    .for("key share");
  if (target === undefined) {
    throw new CreationRejectedError(
      "Project not found.",
      "project_not_found",
      404
    );
  }
  await tx
    .insert(eveChatProject)
    .values({ chatId, ownerId, projectId })
    .onConflictDoNothing();
};
