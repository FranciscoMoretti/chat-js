import { rootChatId } from "@/chatjs/core/chat/contracts";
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

export const creationPath = (
  ownerId: string,
  operationId: string
): `/chat/${string}` => `/chat/${rootChatId(ownerId, operationId)}`;

// Only a pre-reservation reload needs this lookup. Keep a single saved request
// per operation so there is no second storage index to lose or clean up.
export const addressedOperation = (
  storage: Storage,
  ownerId: string,
  pathname: string
): string | undefined => {
  const prefix = creationKey(ownerId, { operationId: "" });
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(prefix)) {
      continue;
    }
    const parsed = z.uuid().safeParse(key.slice(prefix.length));
    if (parsed.success && creationPath(ownerId, parsed.data) === pathname) {
      return parsed.data;
    }
  }
  return undefined;
};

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
