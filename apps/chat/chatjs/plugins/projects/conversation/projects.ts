import type { SQL } from "drizzle-orm";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import type { ProjectSelection, ChatLinks } from "@/chatjs/core/chat/contracts";
import { eveChatProject } from "../database/tables";
import { assignCreationProject } from "../creation";

const projectsChat = {
  onCreate: assignCreationProject,
  historyFilter: ({ projectId }, surface, chat): SQL | undefined => {
    if (projectId === undefined && surface === "all") {
      return undefined;
    }
    const membership = sql`select 1 from ${eveChatProject} where ${eveChatProject.chatId} = ${chat.chatId} and ${eveChatProject.ownerId} = ${chat.ownerId}`;
    return typeof projectId === "string"
      ? sql`exists (${membership} and ${eveChatProject.projectId} = ${projectId})`
      : sql`not exists (${membership})`;
  },
  links: async (
    ownerId: string,
    chatIds: readonly string[]
  ): Promise<ReadonlyMap<string, ChatLinks>> => {
    if (chatIds.length === 0) {
      return new Map();
    }
    const rows = await getDb()
      .select()
      .from(eveChatProject)
      .where(
        and(
          eq(eveChatProject.ownerId, ownerId),
          inArray(eveChatProject.chatId, [...chatIds])
        )
      );
    return new Map(
      rows.map((row) => [
        row.chatId,
        {
          href: `/project/${row.projectId}/chat/${row.chatId}`,
          parentHref: `/project/${row.projectId}`,
        },
      ])
    );
  },
  onDelete: async (tx, chatId) => {
    await tx.delete(eveChatProject).where(eq(eveChatProject.chatId, chatId));
  },
} satisfies ProjectSelection;

export default projectsChat;
