import { z } from "zod";
import { recordEveConversationActivity } from "../../db/owned-chats";
import { chat } from "@/integrations/chat/server";
import { confirmChatBinding } from "./binding";
import { EveSessionMappingError } from "../session-mapping-error";

const activity = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("conversation"),
    ownerId: z.string().min(1),
    sessionId: z.string().min(1),
    at: z.iso.datetime(),
  }),
  z.strictObject({
    kind: z.literal("plugin"),
    pluginId: z.string().min(1),
    ownerId: z.string().min(1),
    sessionId: z.string().min(1),
    reservationId: z.uuid().optional(),
    isChild: z.boolean(),
    payload: z.unknown(),
  }),
]);

export const chatActivity = async (
  input: unknown,
  signal?: AbortSignal
): Promise<unknown> => {
  signal?.throwIfAborted();
  const request = activity.parse(input);
  const { ownerId, sessionId } = request;
  if (request.kind === "conversation") {
    // The update checks live ownership and only advances the timestamp.
    await recordEveConversationActivity(
      ownerId,
      sessionId,
      new Date(request.at)
    );
    return null;
  }
  // A hook may observe an existing root binding, never create one.
  const { pluginId, isChild, reservationId, payload } = request;
  if (isChild && reservationId !== undefined) {
    throw new EveSessionMappingError("binding_conflict");
  }
  const binding = await confirmChatBinding(
    { ownerId, sessionId, reservationId },
    signal
  );
  if ("code" in binding) {
    throw new EveSessionMappingError(binding.code);
  }
  signal?.throwIfAborted();
  return (
    (await chat.onAccountActivity(
      { ...binding, isChild, pluginId },
      payload,
      signal
    )) ?? null
  );
};
