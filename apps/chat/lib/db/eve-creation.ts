import { creationDispatched } from "./eve-creation-phase";
import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { and, eq, or, sql } from "drizzle-orm";
import type { Database } from "./client";
import { getDb } from "./client";
import { eveChat, eveConversation, eveDispatch } from "./schema";
import type { EveForkInput } from "@/lib/conversations/contracts";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { BoundConversation } from "./eve-session-binding";
import { bindConversationSession } from "./eve-session-binding";
import { lockEveFamilies } from "./eve-family-lock";
import {
  projectCreationInput,
  projectSelectionAvailable,
} from "@/lib/conversations/project-creation";
import {
  CreationConflictError,
  rootChatId,
} from "@/chatjs/core/chat/contracts";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";
import { chat } from "@/integrations/chat/server";
import { reserveConversationWorkspace } from "./eve-workspaces";
import { markEveCreationFailure } from "./eve-creation-failure";
import { dispatchEveOnce, EveDispatchUnknownError } from "./eve-dispatch";
import { initializeEveCurrentCopy } from "./eve-current-copy";
import { referenceEveFiles } from "./eve-files";

const SINGLE_MATCH_LIMIT = 1;
type ConversationRow = typeof eveConversation.$inferSelect;

type CreationTransactionView = Readonly<
  Pick<Database, "select" | "execute" | "insert" | "update">
>;

const assertCreationAvailable = (
  row: Readonly<Pick<ConversationRow, "state" | "recoveryEnabled">>
): void => {
  if (row.state === "deleting" || row.state === "deleted") {
    throw new CreationConflictError(
      "This conversation can no longer be created."
    );
  }
  if (!row.recoveryEnabled) {
    throw new CreationRejectedError(
      "This session was retired during the EVE upgrade. Start a new chat.",
      "conversation_retired",
      409
    );
  }
};

const boundConversation = (
  row: Readonly<Pick<ConversationRow, "id" | "state" | "sessionId">> | undefined
): BoundConversation | undefined => {
  if (row?.state === "bound" && isNonEmptyString(row.sessionId)) {
    return { id: row.id, sessionId: row.sessionId };
  }
  return undefined;
};

const getEveCreation = async (
  ownerId: string,
  operationId: string
): Promise<ConversationRow | undefined> => {
  const [row] = await getDb()
    .select()
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.operationId, operationId)
      )
    );
  return row;
};

const resolveCreationChat = async (
  tx: CreationTransactionView,
  value: ReadonlyNativeSurface<
    Omit<typeof eveConversation.$inferInsert, "chatId" | "workspaceId">
  >,
  creationChatId: string | undefined,
  fork?: EveForkInput
): Promise<{ chatId: string; source: ConversationRow | undefined }> => {
  const [source] = fork
    ? await tx
        .select()
        .from(eveConversation)
        .where(
          and(
            eq(eveConversation.id, fork.branchId),
            eq(eveConversation.ownerId, value.ownerId),
            eq(eveConversation.state, "bound")
          )
        )
    : [];
  if (fork && !isNonEmptyString(source?.sessionId)) {
    throw new CreationRejectedError(
      "The source conversation is not available for editing.",
      "fork_source_unavailable",
      404
    );
  }
  if (source !== undefined) {
    assertCreationAvailable(source);
  }
  const chatId =
    source?.chatId ??
    creationChatId ??
    rootChatId(value.ownerId, value.operationId);
  return { chatId, source };
};

const reserveEveConversation = async (
  value: ReadonlyNativeSurface<
    Omit<typeof eveConversation.$inferInsert, "chatId" | "workspaceId">
  >,
  initialTitle: string,
  fork?: EveForkInput
): Promise<ConversationRow[]> =>
  await getDb().transaction(async (tx: CreationTransactionView) => {
    // Shared with deletion: a new fork cannot appear behind its family fence.
    await lockEveFamilies(tx, [value.ownerId]);
    const creationChatId = await chat.resolveCreationChatId(
      tx,
      value.ownerId,
      value.operationId
    );
    const [existingReservation] = await tx
      .select({ id: eveConversation.id })
      .from(eveConversation)
      .where(
        and(
          eq(eveConversation.ownerId, value.ownerId),
          eq(eveConversation.operationId, value.operationId)
        )
      )
      .limit(SINGLE_MATCH_LIMIT);
    if (existingReservation !== undefined) {
      return [];
    }
    const { chatId, source } = await resolveCreationChat(
      tx,
      value,
      creationChatId,
      fork
    );
    const workspaceId = await reserveConversationWorkspace(
      tx,
      value.ownerId,
      source?.id
    );
    const [createdChat] = await tx
      .insert(eveChat)
      .values({ id: chatId, ownerId: value.ownerId, title: initialTitle })
      .onConflictDoNothing()
      .returning({ id: eveChat.id });
    if (createdChat === undefined) {
      const [existingChat] = await tx
        .select({ id: eveChat.id })
        .from(eveChat)
        .where(and(eq(eveChat.id, chatId), eq(eveChat.ownerId, value.ownerId)));
      if (existingChat === undefined) {
        throw new CreationConflictError(
          "Conversation identity is unavailable."
        );
      }
    }
    const rows = await tx
      .insert(eveConversation)
      .values({
        ...value,
        chatId,
        workspaceId,
        forkKind: value.forkKind,
        parentBranchId: fork?.branchId,
        forkMessageId: fork?.beforeMessageId,
        rootBranchId:
          source === undefined ? undefined : (source.rootBranchId ?? source.id),
      })
      .onConflictDoNothing()
      .returning();
    if (createdChat !== undefined) {
      const { projectId } = projectCreationInput.parse(
        value.initialRequest ?? {}
      );
      if (!projectSelectionAvailable(projectId)) {
        throw new CreationRejectedError(
          "Project selection is unavailable.",
          "projects_unavailable"
        );
      }
      await chat.onCreate({
        tx,
        chatId,
        ownerId: value.ownerId,
        projectId,
      });
    }
    return rows;
  });

const matchesEveFork = (
  existing: Pick<
    typeof eveConversation.$inferSelect,
    | "parentBranchId"
    | "forkTurnId"
    | "forkMessageId"
    | "forkCheckpointId"
    | "forkKind"
  >,
  fork: EveForkInput | undefined,
  forkKind: typeof eveConversation.$inferSelect.forkKind
): boolean =>
  existing.parentBranchId === (fork?.branchId ?? null) &&
  existing.forkKind === forkKind &&
  existing.forkMessageId === (fork?.beforeMessageId ?? null);
const assertMatchingMessageCreation = (
  existing: ConversationRow | undefined,
  message: string,
  initialModelId: string | undefined,
  initialContentHash: string | undefined,
  fork: ReadonlyNativeSurface<EveForkInput> | undefined,
  forkKind: typeof eveConversation.$inferInsert.forkKind
): ConversationRow => {
  if (
    existing === undefined ||
    existing.creationKind !== "message" ||
    existing.firstMessage !== message ||
    existing.initialModelId !== (initialModelId ?? null) ||
    existing.initialContentHash !== (initialContentHash ?? null) ||
    !matchesEveFork(existing, fork, forkKind ?? null)
  ) {
    throw new CreationConflictError(
      "This operation already has a different message, attachments, model, tool selection, or source conversation."
    );
  }
  return existing;
};

/**
 * Reserves a conversation under the owner’s operation ID and binds it to a native session.
 * The reserved conversation ID is passed to the native creator as its idempotency key.
 * @param {string} ownerId - Owner creating the conversation.
 * @param {string} operationId - Stable owner-scoped operation ID used to find or reuse the conversation reservation.
 * @param {string} message - First user message and default conversation title.
 * @param {(id: string) => Promise<{ sessionId: string; deliveryId?: string }>} create - Native-session creator called with the reserved conversation ID as native idempotency key; its result is awaited before binding.
 * @param {string} [initialModelId] - Initial model to use for the conversation.
 * @param {unknown} [initialRequest] - Initial request metadata persisted with the conversation.
 * @param {string} [initialContentHash] - Hash used to identify the initial content.
 * @param {string} [initialTitle] - Initial title; defaults to the first message.
 * @param {EveForkInput} [fork] - Current completed source conversation to copy.
 * @param {typeof eveConversation.$inferInsert.forkKind} [forkKind] - Fork type for the new conversation.
 * @param {string[]} [fileKeys] - File keys attached to the initial message.
 * @returns {Promise<BoundConversation>} The bound conversation after native session creation succeeds.
 */
const createEveConversation = async (
  ownerId: string,
  operationId: string,
  message: string,
  create: (id: string) => Promise<{ sessionId: string; deliveryId?: string }>,
  {
    initialModelId,
    initialRequest,
    initialContentHash,
    initialTitle = message,
    fork,
    forkKind,
    fileKeys = [],
  }: ReadonlyNativeSurface<{
    initialRequest?: unknown;
    initialModelId?: string;
    initialContentHash?: string;
    initialTitle?: string;
    fork?: EveForkInput;
    forkKind?: typeof eveConversation.$inferInsert.forkKind;
    fileKeys?: string[];
  }> = {}
): Promise<BoundConversation> => {
  if (forkKind && !fork) {
    throw new CreationConflictError(
      "Fork intent requires a source conversation."
    );
  }
  let [reservation] = await reserveEveConversation(
    {
      firstMessage: message,
      creationKind: "message",
      forkKind,
      initialContentHash,
      initialModelId,
      initialRequest,
      operationId,
      ownerId,
    },
    initialTitle,
    fork
  );
  if (reservation === undefined) {
    const [existing] = await getDb()
      .select()
      .from(eveConversation)
      .where(
        and(
          eq(eveConversation.ownerId, ownerId),
          eq(eveConversation.operationId, operationId)
        )
      );
    if (existing !== undefined) {
      assertCreationAvailable(existing);
    }
    const matching = assertMatchingMessageCreation(
      existing,
      message,
      initialModelId,
      initialContentHash,
      fork,
      forkKind
    );
    const binding = boundConversation(matching);
    if (binding) {
      const [receipt] = await getDb()
        .select({ sessionId: eveDispatch.sessionId })
        .from(eveDispatch)
        .where(
          and(
            eq(eveDispatch.ownerId, ownerId),
            eq(eveDispatch.operationId, matching.id),
            eq(eveDispatch.branchId, matching.id),
            eq(eveDispatch.sessionId, binding.sessionId),
            eq(eveDispatch.kind, "create")
          )
        );
      if (receipt === undefined) {
        throw new EveDispatchUnknownError();
      }
      return binding;
    }
    reservation = matching;
  }
  try {
    // This idempotent initialization commits before dispatch and acquires its own
    // document lock. Do not nest its connection inside the creation transaction.
    if (fork) {
      await initializeEveCurrentCopy(ownerId, reservation.id);
    }
    await referenceEveFiles(ownerId, reservation.id, fileKeys);
    const dispatched = await dispatchEveOnce(
      {
        ownerId,
        operationId: reservation.id,
        branchId: reservation.id,
        kind: "create",
        intent: reservation.initialRequest ?? {
          message,
          initialModelId,
          initialContentHash,
          fork,
          forkKind,
        },
      },
      async (saveReceipt) =>
        await getDb().transaction(async (tx: CreationTransactionView) => {
          // The reservation is already committed so native hooks can find it.
          // Transaction locks release on worker death; creating rows need no manual repair.
          const [lock] = await tx
            .select({
              locked: sql<boolean>`pg_try_advisory_xact_lock(hashtextextended(${`eve-create:${reservation.id}`}, 0))`,
            })
            .from(eveConversation)
            .where(eq(eveConversation.id, reservation.id));
          if (!lock?.locked) {
            throw new CreationConflictError(
              "Creation is still in progress. Retry the same operation shortly.",
              { code: "creation_in_progress" }
            );
          }
          const [current] = await tx
            .select()
            .from(eveConversation)
            .where(eq(eveConversation.id, reservation.id));
          const binding = boundConversation(current);
          if (binding) {
            throw new EveDispatchUnknownError();
          }
          if (!(
            current !== undefined &&
            current.creationKind === "message" &&
            (current.state === "creating" || current.state === "uncertain")
          )) {
            throw new CreationConflictError(
              "This conversation can no longer be created."
            );
          }
          const accepted = await create(reservation.id);
          const bound = await bindConversationSession(
            tx,
            ownerId,
            reservation.id,
            accepted.sessionId
          );
          const receipt = {
            sessionId: bound.sessionId,
            deliveryId: accepted.deliveryId,
          };
          await saveReceipt(tx, receipt);
          return receipt;
        })
    );
    return { id: reservation.id, sessionId: dispatched.sessionId };
  } catch (error) {
    if (error instanceof CreationConflictError) {
      throw error;
    }
    await markEveCreationFailure(reservation.id, error);
    throw error;
  }
};

/**
 * Only claimed creates can incur usage. Unsent preparations stay available for explicit retry.
 * @param {string} ownerId - Owner whose creating and uncertain message commands need recovery.
 * @returns {Promise<Pick<ConversationRow, "operationId" | "state">[]>} Dispatched creations awaiting a binding.
 */
const listPendingEveCreations = async (
  ownerId: string
): Promise<Pick<ConversationRow, "operationId" | "state">[]> =>
  await getDb()
    .select({
      operationId: eveConversation.operationId,
      state: eveConversation.state,
    })
    .from(eveConversation)
    .where(
      and(
        eq(eveConversation.ownerId, ownerId),
        eq(eveConversation.creationKind, "message"),
        eq(eveConversation.recoveryEnabled, true),
        creationDispatched(),
        or(
          eq(eveConversation.state, "creating"),
          eq(eveConversation.state, "uncertain")
        )
      )
    );
export { createEveConversation, getEveCreation, listPendingEveCreations };
