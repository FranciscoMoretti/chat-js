import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { visibleConversation } from "./owned-chats";
import { chat } from "@/integrations/chat/server";
import { and, desc, eq, ilike, lt, or, sql } from "drizzle-orm";
import { getDb } from "./client";
import { eveChat, eveConversation } from "./schema";
import type { EveHistoryInput } from "@/lib/conversations/history-input";
import type { ChatBranchGroup } from "@/chatjs/core/chat/contracts";

const FIRST_RESULT_INDEX = 0;
const SINGLE_MATCH_LIMIT = 1;
const CHAT_PAGE_SIZE = 50;
const NEXT_PAGE_LOOKAHEAD = 1;
const LAST_RESULT_OFFSET = -1;
type ConversationRow = typeof eveConversation.$inferSelect;
type ChatRow = typeof eveChat.$inferSelect;
type ConversationDetails = ConversationRow &
  Pick<ChatRow, "isPinned" | "title" | "titleStatus" | "updatedAt">;
type ConversationListItem = Pick<
  ChatRow,
  "createdAt" | "id" | "isPinned" | "title" | "titleStatus"
> & {
  branchId: string;
  href: string;
  parentHref: string;
  state: Exclude<ConversationRow["state"], "deleted">;
  updatedAt: string;
};

interface ConversationBranchListing {
  branches: ConversationBranch[];
  promptGroups: readonly ChatBranchGroup[];
  chatId: string;
  rootId: string;
}

type ConversationBranch = { readonly forkPrefixLength?: number | null } & Pick<
  ConversationRow,
  | "createdAt"
  | "firstMessage"
  | "forkKind"
  | "forkMessageId"
  | "forkTurnId"
  | "id"
  | "initialModelId"
  | "operationId"
  | "parentBranchId"
  | "sessionId"
>;

const listEveConversations = async (
  ownerId: string,
  input?: EveHistoryInput
): Promise<{
  items: ConversationListItem[];
  nextCursor: Pick<
    ConversationListItem,
    "id" | "isPinned" | "updatedAt"
  > | null;
}> => {
  const { search = "", cursor, surface = "all" } = input ?? {};
  const { title } = eveChat;
  // Preserve PostgreSQL's microseconds: converting the cursor to Date can skip
  // conversations sharing the same millisecond at a page boundary.
  const updatedAt = sql<string>`to_char(${eveChat.updatedAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
  // Qualify correlated references explicitly: Drizzle strips column qualifiers
  // from selected SQL expressions when the outer query has only one table.
  const routeBranchId = sql<string>`coalesce((
    select active."id" from "EveConversation" active
    where active."id" = ${eveChat}."activeBranchId"
      and active."chatId" = ${eveChat}."id"
      and active."ownerId" = ${ownerId}
      and active."state" in ('creating', 'bound', 'uncertain', 'deleting')
  ), (
    select member."id" from "EveConversation" member
    where member."chatId" = ${eveChat}."id"
      and member."ownerId" = ${ownerId}
      and member."state" in ('creating', 'bound', 'uncertain', 'deleting')
    order by (member."state" = 'bound') desc, member."createdAt", member."id"
    limit 1
  ))`;
  const chatState = sql<"creating" | "bound" | "uncertain" | "deleting">`(
    select case
      when bool_and(member."state" = 'deleting') then 'deleting'
      when bool_or(member."state" = 'bound') then 'bound'
      when bool_or(member."state" = 'uncertain') then 'uncertain'
      else 'creating'
    end
    from "EveConversation" member
    where member."chatId" = ${eveChat}."id"
      and member."ownerId" = ${ownerId}
      and member."state" in ('creating', 'bound', 'uncertain', 'deleting')
  )`;
  const beforeCursor = cursor
    ? or(
        cursor.isPinned ? eq(eveChat.isPinned, false) : undefined,
        and(
          eq(eveChat.isPinned, cursor.isPinned),
          or(
            sql`${eveChat.updatedAt} < ${cursor.updatedAt}::timestamp`,
            and(
              sql`${eveChat.updatedAt} = ${cursor.updatedAt}::timestamp`,
              lt(eveChat.id, cursor.id)
            )
          )
        )
      )
    : undefined;
  const escapedSearch = search.replaceAll(/[\\%_]/gu, String.raw`\$&`);
  const rows = await getDb()
    .select({
      branchId: routeBranchId,
      createdAt: eveChat.createdAt,
      id: eveChat.id,
      isPinned: eveChat.isPinned,
      state: chatState,
      title,
      titleStatus: eveChat.titleStatus,
      updatedAt,
    })
    .from(eveChat)
    .where(
      and(
        eq(eveChat.ownerId, ownerId),
        sql`exists (
          select 1 from "EveConversation" member
          where member."chatId" = ${eveChat.id}
            and member."ownerId" = ${ownerId}
            and member."state" in ('creating', 'bound', 'uncertain', 'deleting')
        )`,
        chat.historyFilter(input ?? {}, surface, {
          chatId: sql<string>`${eveChat.id}`,
          ownerId: sql<string>`${eveChat.ownerId}`,
        }),
        search ? ilike(title, `%${escapedSearch}%`) : undefined,
        beforeCursor
      )
    )
    .orderBy(desc(eveChat.isPinned), desc(eveChat.updatedAt), desc(eveChat.id))
    .limit(CHAT_PAGE_SIZE + NEXT_PAGE_LOOKAHEAD);
  const links = await chat.links(
    ownerId,
    rows.map((row) => row.id)
  );
  const page = rows.slice(FIRST_RESULT_INDEX, CHAT_PAGE_SIZE).map((row) => ({
    ...row,
    ...(links.get(row.id) ?? {
      href: `/chat/${row.id}` as const,
      parentHref: "/" as const,
    }),
  }));
  const last = page.at(LAST_RESULT_OFFSET);
  return {
    items: page,
    nextCursor:
      rows.length > CHAT_PAGE_SIZE && last
        ? { id: last.id, isPinned: last.isPinned, updatedAt: last.updatedAt }
        : null,
  };
};

const getEveConversation = async (
  ownerId: string,
  id: string
): Promise<ConversationDetails | null> => {
  const [row] = await getDb()
    .select({
      chat: {
        id: eveChat.id,
        isPinned: eveChat.isPinned,
        title: eveChat.title,
        titleStatus: eveChat.titleStatus,
        updatedAt: eveChat.updatedAt,
      },
      conversation: eveConversation,
    })
    .from(eveConversation)
    .innerJoin(
      eveChat,
      and(
        eq(eveChat.id, eveConversation.chatId),
        eq(eveChat.ownerId, eveConversation.ownerId)
      )
    )
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.id, id),
        visibleConversation
      )
    )
    .limit(SINGLE_MATCH_LIMIT);
  if (row === undefined) {
    return null;
  }
  return {
    ...row.conversation,
    chatId: row.chat.id,
    id: row.conversation.id,
    isPinned: row.chat.isPinned,
    title: row.chat.title,
    titleStatus: row.chat.titleStatus,
    updatedAt: row.chat.updatedAt,
  };
};

/**
 * Resolve either a logical chat route or an exact private session route.
 * @param {string} ownerId - Owner used to scope both exact and logical route lookups.
 * @param {string} routeId - Exact conversation or logical chat route to resolve.
 * @returns {ReturnType<typeof getEveConversation>} The visible owned conversation, preferring the logical active member, or no result.
 */
const getEveChatPageConversation = async (
  ownerId: string,
  routeId: string
): ReturnType<typeof getEveConversation> => {
  const exact = await getEveConversation(ownerId, routeId);
  if (exact) {
    return exact;
  }
  const [logical] = await getDb()
    .select({ activeBranchId: eveChat.activeBranchId })
    .from(eveChat)
    .where(and(eq(eveChat.id, routeId), eq(eveChat.ownerId, ownerId)))
    .limit(SINGLE_MATCH_LIMIT);
  if (logical === undefined) {
    return null;
  }
  if (isNonEmptyString(logical.activeBranchId)) {
    const active = await getEveConversation(ownerId, logical.activeBranchId);
    if (active?.chatId === routeId) {
      return active;
    }
  }
  const [member] = await getDb()
    .select({ id: eveConversation.id })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.chatId, routeId),
        eq(eveConversation.ownerId, ownerId),
        visibleConversation
      )
    )
    .orderBy(
      desc(sql`${eveConversation.state} = 'bound'`),
      eveConversation.createdAt,
      eveConversation.id
    )
    .limit(SINGLE_MATCH_LIMIT);
  if (member !== undefined) {
    return await getEveConversation(ownerId, member.id);
  }
  return null;
};

const getEveChatIdentity = async (
  ownerId: string,
  routeId: string
): Promise<
  | (Pick<ChatRow, "isPinned" | "title" | "titleStatus"> & {
      chatId: ChatRow["id"];
      href: string;
      parentHref: string;
      visibility: ConversationRow["visibility"] | null;
    })
  | undefined
> => {
  const [identity] = await getDb()
    .select({
      chatId: eveChat.id,
      isPinned: eveChat.isPinned,
      title: eveChat.title,
      titleStatus: eveChat.titleStatus,
      visibility: eveConversation.visibility,
    })
    .from(eveChat)
    .leftJoin(
      eveConversation,
      and(
        eq(eveConversation.chatId, eveChat.id),
        eq(eveConversation.ownerId, eveChat.ownerId),
        eq(eveConversation.id, routeId)
      )
    )
    .where(
      and(
        eq(eveChat.ownerId, ownerId),
        or(eq(eveChat.id, routeId), eq(eveConversation.id, routeId))
      )
    )
    .limit(SINGLE_MATCH_LIMIT);
  if (identity === undefined) {
    return undefined;
  }
  const links = await chat.links(ownerId, [identity.chatId]);
  return {
    ...identity,
    ...(links.get(identity.chatId) ?? {
      href: `/chat/${identity.chatId}`,
      parentHref: "/",
    }),
  };
};

const updateEveConversationMetadata = async (
  ownerId: string,
  id: string,
  updates: Readonly<{
    title?: string;
    isPinned?: boolean;
  }>
): Promise<Pick<ConversationRow, "id"> | undefined> => {
  let titleStatus: "manual" | undefined;
  if (isNonEmptyString(updates.title)) {
    titleStatus = "manual";
  }
  const [row] = await getDb()
    .update(eveChat)
    .set({
      isPinned: updates.isPinned,
      title: updates.title,
      titleStatus,
    })
    .where(
      and(
        eq(eveChat.id, id),
        eq(eveChat.ownerId, ownerId),
        sql`exists (
          select 1 from "EveConversation" member
          where member."chatId" = ${eveChat.id}
            and member."ownerId" = ${ownerId}
            and member."state" in ('creating', 'bound', 'uncertain')
        )`
      )
    )
    .returning({ id: eveChat.id });
  return row;
};

const listEveConversationBranches = async (
  ownerId: string,
  branchId: string
): Promise<ConversationBranchListing | undefined> => {
  const conversation = await getEveChatPageConversation(ownerId, branchId);
  if (!conversation) {
    return undefined;
  }
  const rootId = conversation.rootBranchId ?? conversation.id;
  const branches = await getDb()
    .select({
      createdAt: eveConversation.createdAt,
      firstMessage: eveConversation.firstMessage,
      forkKind: eveConversation.forkKind,
      forkMessageId: eveConversation.forkMessageId,
      // Return topology only. Never serialize the copied transcript for sibling discovery.
      forkPrefixLength: sql<
        number | null
      >`case when jsonb_typeof(${eveConversation.initialSeed}->'messages')='array' then jsonb_array_length(${eveConversation.initialSeed}->'messages') end`,
      forkTurnId: eveConversation.forkTurnId,
      id: eveConversation.id,
      initialModelId: eveConversation.initialModelId,
      operationId: eveConversation.operationId,
      parentBranchId: eveConversation.parentBranchId,
      sessionId: eveConversation.sessionId,
    })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.state, "bound"),
        eq(eveConversation.chatId, conversation.chatId)
      )
    )
    .orderBy(eveConversation.createdAt, eveConversation.id);
  const groups = await chat.branchGroups(
    ownerId,
    branches.map((branch) => branch.operationId)
  );
  return {
    branches,
    promptGroups: groups,
    chatId: conversation.chatId,
    rootId,
  };
};

export {
  getEveChatIdentity,
  getEveChatPageConversation,
  getEveConversation,
  listEveConversationBranches,
  listEveConversations,
  updateEveConversationMetadata,
};
