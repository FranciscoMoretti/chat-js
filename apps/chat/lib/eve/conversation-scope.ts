import { z } from "zod";
import { isNonEmptyString } from "@/lib/is-non-empty-string";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { callChatApp } from "./call-chat-app";
import {
  EveSessionMappingError,
  sessionMappingErrorCode,
} from "./session-mapping-error";

const bindingResult = z.union([
  z.strictObject({
    branchId: z.uuid(),
    ownerId: z.string(),
    sessionId: z.string(),
  }),
  z.strictObject({ code: sessionMappingErrorCode }),
]);

/**
 * Auth attributes locate a reservation; only trusted native delivery evidence authorizes early binding.
 * @param {string | undefined} ownerId - Authenticated owner; absence raises an authentication error.
 * @param {string} sessionId - Native session identity that must match the durable binding or receipt.
 * @param {ReadonlyNativeSurface<AbortSignal>} abortSignal - Cancellation checked before lookup.
 * @param {unknown | undefined} reservationId - Optional creation UUID from auth attributes, validated before lookup.
 * @param {string | undefined} deliveryId - Positive evidence from the authored initial turn hook.
 * @returns {Promise<{ branchId: string; ownerId: string }>} Durable conversation identity and the authenticated owner after receipt reconciliation.
 */
export const resolveEveConversationScope = async (
  ownerId: string | undefined,
  sessionId: string,
  abortSignal: ReadonlyNativeSurface<AbortSignal>,
  reservationId?: unknown,
  deliveryId?: string
): Promise<{ branchId: string; ownerId: string }> => {
  abortSignal.throwIfAborted();
  if (!isNonEmptyString(ownerId)) {
    throw new EveSessionMappingError("unauthenticated");
  }
  const identity = z.uuid().optional().safeParse(reservationId);
  if (!identity.success) {
    throw new EveSessionMappingError("binding_conflict");
  }
  const result = bindingResult.parse(
    await callChatApp(
      "binding",
      {
        ownerId,
        sessionId,
        reservationId: identity.data,
        deliveryId: isNonEmptyString(deliveryId) ? deliveryId : undefined,
      },
      abortSignal
    )
  );
  abortSignal.throwIfAborted();
  if ("code" in result) {
    throw new EveSessionMappingError(result.code);
  }
  if (
    result.ownerId !== ownerId ||
    result.sessionId !== sessionId ||
    (identity.data !== undefined && result.branchId !== identity.data)
  ) {
    throw new EveSessionMappingError("binding_conflict");
  }
  return { branchId: result.branchId, ownerId };
};
