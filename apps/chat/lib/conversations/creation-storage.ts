import type { ChatCreationScope } from "@/chatjs/core/chat/contracts";
import { isNonEmptyString } from "@/lib/is-non-empty-string";
import type { StorageAccess } from "./creation-contract";
import { z } from "zod";

export type CreationScope =
  | { branchId: string; context?: never; operationId?: never }
  | { operationId: string; context?: never; branchId?: never }
  | { context: ChatCreationScope; branchId?: never; operationId?: never };

export const creationKey = (
  ownerId: string,
  scope: Readonly<CreationScope>
): string => {
  const prefix = `chatjs.eve.pending:${ownerId}`;
  if (scope.context) {
    return `${prefix}:${scope.context.key}`;
  }
  if (scope.branchId !== undefined) {
    return `${prefix}:fork:${scope.branchId}`;
  }
  return `${prefix}:operation:${scope.operationId}`;
};

export const pendingChatPath = (operationId: string): string =>
  `/chat/pending/${operationId}`;

const savedIdentity = z.object({ operationId: z.uuid() });
export const finishCurrentCreation = (
  storage: StorageAccess,
  ownerId: string,
  operationId: string,
  scope: Readonly<CreationScope>
): void => {
  const key = creationKey(ownerId, scope);
  const stored = storage.getItem(key);
  if (
    isNonEmptyString(stored) &&
    savedIdentity.parse(JSON.parse(stored)).operationId.toLowerCase() ===
      operationId.toLowerCase()
  ) {
    storage.removeItem(key);
  }
};
