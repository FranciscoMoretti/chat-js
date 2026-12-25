import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "./client";
import { getDb } from "./client";
import { eveConversation, eveDispatch } from "./schema";
import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { z } from "zod";
import { frontendToolsSchema } from "@/lib/ai/types";
import { parseEveCopySeed } from "@/lib/eve/copy-seed";
import { eveMessageTool } from "@/lib/eve/message-tool-selection";
import type { EveMessageDisplayReceipt } from "@/lib/eve/message-display";

/** Display-only fields from known message bindings; unknown and foreign bindings are omitted. */
export const getEveMessageDisplayReceipts = async (
  ownerId: string,
  sessionId: string,
  database: Pick<Database, "select"> = getDb()
): Promise<EveMessageDisplayReceipt[]> => {
  const rows = await database
    .select({
      deliveryId: eveDispatch.deliveryId,
      intent: eveDispatch.intent,
      history: sql<unknown>`case when ${eveDispatch.kind} = 'create' then ${eveConversation.initialSeed} end`,
    })
    .from(eveDispatch)
    .innerJoin(
      eveConversation,
      and(
        eq(eveDispatch.branchId, eveConversation.id),
        eq(eveDispatch.ownerId, eveConversation.ownerId)
      )
    )
    .where(
      and(
        eq(eveDispatch.ownerId, ownerId),
        eq(eveDispatch.sessionId, sessionId),
        inArray(eveDispatch.kind, ["create", "send"]),
        eq(eveConversation.sessionId, sessionId),
        eq(eveConversation.state, "bound")
      )
    );
  return rows.flatMap((row): EveMessageDisplayReceipt[] => {
    const intent = z
      .object({ selectedTool: frontendToolsSchema.nullish() })
      .safeParse(row.intent);
    if (!intent.success) {
      return [];
    }
    const selectedTool = intent.data.selectedTool ?? null;
    return isNonEmptyString(row.deliveryId)
      ? [
          {
            kind: "send",
            deliveryId: row.deliveryId,
            selectedTool,
            ...(row.history !== null && row.history !== undefined
              ? {
                  history: parseEveCopySeed(row.history).messages.map(
                    (message) => ({
                      role: message.role,
                      ...(message.role === "assistant"
                        ? { modelId: message.modelId }
                        : {
                            selectedTool: eveMessageTool({
                              metadata: { custom: message.metadata },
                            }),
                          }),
                    })
                  ),
                }
              : {}),
          },
        ]
      : [];
  });
};
