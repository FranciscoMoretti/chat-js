import type { PgSelectBase, PgSelectWithout } from "drizzle-orm/pg-core";
import type { GetSelectTableName } from "drizzle-orm/query-builders/select.types";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { updateOwnedChat } from "@/lib/db/update-owned-chat";
import { ownedChatForRoute } from "@/lib/db/owned-chats";
import { project, eveChatProject } from "./tables";

const hasQueryRow: (row: unknown) => boolean = Boolean;
const createProject = ({
  id,
  userId,
  name,
  instructions = "",
  icon,
  iconColor,
}: {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly instructions?: string;
  readonly icon?: string;
  readonly iconColor?: string;
}) =>
  getDb()
    .insert(project)
    .values({
      createdAt: new Date(),
      ...(typeof icon === "string" && icon !== "" && { icon }),
      ...(typeof iconColor === "string" && iconColor !== "" && { iconColor }),
      id,
      instructions,
      name,
      updatedAt: new Date(),
      userId,
    });

const getProjectsByUserId = ({
  userId,
}: {
  readonly userId: string;
}): PgSelectWithout<
  PgSelectBase<
    GetSelectTableName<typeof project>,
    (typeof project)["_"]["columns"],
    "single",
    Record<GetSelectTableName<typeof project>, "not-null">
  >,
  false,
  "where" | "orderBy"
> =>
  getDb()
    .select()
    .from(project)
    .where(eq(project.userId, userId))
    .orderBy(desc(project.updatedAt));

const getProjectById = async ({
  id,
}: {
  readonly id: string;
}): Promise<typeof project.$inferSelect> => {
  const [selectedProject] = await getDb()
    .select()
    .from(project)
    .where(eq(project.id, id));
  return selectedProject;
};

const updateProject = ({
  id,
  updates,
}: {
  readonly id: string;
  readonly updates: Partial<{
    readonly name: string;
    readonly instructions: string;
    readonly icon: string;
    readonly iconColor: string;
  }>;
}) =>
  getDb()
    .update(project)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(project.id, id));

const deleteProject = ({ id }: { readonly id: string }) =>
  getDb().delete(project).where(eq(project.id, id));

const assignEveConversationProject = async (
  ownerId: string,
  routeId: string,
  projectId: string | null
): Promise<{ id: string; projectId: string | null } | null> =>
  await updateOwnedChat(
    { ownerId, chatId: routeId },
    async ({ tx, chatId }) => {
      if (projectId === null) {
        await tx
          .delete(eveChatProject)
          .where(eq(eveChatProject.chatId, chatId));
      } else {
        const [target] = await tx
          .select({ id: project.id })
          .from(project)
          .where(and(eq(project.id, projectId), eq(project.userId, ownerId)))
          .for("key share");
        if (!hasQueryRow(target)) {
          return null;
        }
        await tx
          .insert(eveChatProject)
          .values({ chatId, ownerId, projectId })
          .onConflictDoUpdate({
            set: { projectId },
            target: eveChatProject.chatId,
          });
      }
      return { id: routeId, projectId };
    }
  );
const getEveConversationProject = async (
  ownerId: string,
  routeId: string
): Promise<Pick<
  typeof project.$inferSelect,
  "id" | "instructions" | "name" | "icon" | "iconColor"
> | null> => {
  const chat = ownedChatForRoute(ownerId, routeId, "membership");
  const [assigned] = await getDb()
    .select({
      id: project.id,
      icon: project.icon,
      iconColor: project.iconColor,
      instructions: project.instructions,
      name: project.name,
    })
    .from(chat)
    .innerJoin(
      eveChatProject,
      and(
        eq(eveChatProject.chatId, chat.chatId),
        eq(eveChatProject.ownerId, ownerId)
      )
    )
    .innerJoin(
      project,
      and(eq(project.id, eveChatProject.projectId), eq(project.userId, ownerId))
    );
  return assigned ?? null;
};
export {
  createProject,
  deleteProject,
  getProjectById,
  getProjectsByUserId,
  updateProject,
  assignEveConversationProject,
  getEveConversationProject,
};
