import type { ChatCreationScope } from "@/chatjs/core/chat/contracts";
import { projectCreationScope } from "./project-creation";
import { creationKey } from "./creation-storage";
import type { CreationScope } from "./creation-storage";

import type { EveForkInput, EveForkKind } from "./contracts";
import type { ReadonlyEveMessageInput } from "../eve/readonly-message-types";
import type { UiToolName } from "@/lib/ai/types";
import { createConversationInput } from "./contracts";
import { creationHandler } from "@/chatjs/generated/installed-creation";
import type { SelectedCreation, StorageAccess } from "./creation-contract";
import type { z } from "zod";

type SelectedCreationScope = CreationScope & {
  fork?: Readonly<EveForkInput>;
  forkKind?: EveForkKind;
};

const readCreationFollowUp = (
  storage: StorageAccess,
  ownerId: string,
  scope: Readonly<CreationScope>
): string => storage.getItem(`${creationKey(ownerId, scope)}:follow-up`) ?? "";

const saveCreationFollowUp = (
  storage: StorageAccess,
  ownerId: string,
  text: string,
  scope: Readonly<CreationScope>
): void => {
  const key = `${creationKey(ownerId, scope)}:follow-up`;
  if (text) {
    storage.setItem(key, text);
  } else {
    storage.removeItem(key);
  }
};

const hasPendingCreation = (
  storage: StorageAccess,
  ownerId: string,
  scope: Readonly<CreationScope>
): boolean => {
  const stored = storage.getItem(creationKey(ownerId, scope));
  return stored !== null && stored !== "";
};

const readCreationRequest = (
  storage: StorageAccess,
  ownerId: string,
  scope: Readonly<CreationScope>
): SelectedCreation | undefined => {
  const stored = storage.getItem(creationKey(ownerId, scope));

  if (stored !== null && stored !== "") {
    const saved = creationHandler.parse(JSON.parse(stored));
    if (
      scope.operationId !== undefined &&
      saved.operationId !== scope.operationId
    ) {
      return undefined;
    }
    if (saved.fork?.branchId !== scope.branchId) {
      throw new Error("Saved request belongs to another branch.");
    }
    return saved;
  }
  return undefined;
};

const readCreation = (
  storage: StorageAccess,
  ownerId: string,
  scope: Readonly<CreationScope>
): z.output<typeof createConversationInput> | undefined => {
  const request = readCreationRequest(storage, ownerId, scope);
  if (!request) {
    return undefined;
  }
  const single = createConversationInput.safeParse(request);
  if (!single.success) {
    throw new Error(
      "Recover the saved request before starting another conversation."
    );
  }
  return single.data;
};

const freshScope = (): SelectedCreationScope => ({
  operationId: crypto.randomUUID(),
});

const prepareCreation = (
  storage: StorageAccess,
  ownerId: string,
  draft: ReadonlyEveMessageInput,
  modelId?: string,
  context: Readonly<
    CreationScope & {
      fork?: Readonly<EveForkInput>;
      forkKind?: EveForkKind;
    }
  > = freshScope(),
  selectedTool?: UiToolName,
  creationInput: Readonly<{ projectId?: string }> = {}
): z.output<typeof createConversationInput> => {
  const key = creationKey(ownerId, context);
  const stored = readCreation(storage, ownerId, context);
  if (stored) {
    return stored;
  }
  const pending = createConversationInput.safeParse({
    fork: context.fork,
    forkKind: context.forkKind,
    message: draft,
    modelId,
    operationId: context.operationId ?? crypto.randomUUID(),
    projectId: creationInput.projectId,
    selectedTool,
  });
  if (!pending.success) {
    throw new Error("Enter a message between 1 and 16,000 characters.");
  }
  storage.setItem(key, JSON.stringify(pending.data));
  return pending.data;
};

const prepareSelectedCreation = (
  storage: StorageAccess,
  ownerId: string,
  draft: ReadonlyEveMessageInput,
  modelIds: readonly string[],
  scope: Readonly<SelectedCreationScope> = freshScope(),
  selectedTool?: UiToolName,
  creationInput: Readonly<{ projectId?: string }> = {}
): SelectedCreation => {
  const saved = readCreationRequest(storage, ownerId, scope);
  if (saved && !scope.fork) {
    return saved;
  }
  const request = creationHandler.prepare(
    {
      operationId:
        saved?.operationId ?? scope.operationId ?? crypto.randomUUID(),
      message: draft,
      fork: scope.fork,
      forkKind: scope.forkKind,
      projectId: creationInput.projectId,
      selectedTool,
    },
    modelIds,
    saved
  );
  if (!saved) {
    storage.setItem(creationKey(ownerId, scope), JSON.stringify(request));
  }
  return request;
};

const finishCreation = (
  storage: StorageAccess,
  ownerId: string,
  scope: Readonly<CreationScope>
): void => {
  storage.removeItem(creationKey(ownerId, scope));
};

/**
 * Moves a definitively rejected project request to a dedicated recovery URL under a fresh operation.
 * @param {StorageAccess} storage - Browser storage holding the original project draft and its follow-up.
 * @param {string} ownerId - Owner whose pending draft namespace must be preserved.
 * @param {string} context - Original plugin scope containing the rejected request.
 * @param {string} operationId - Original operation checked before moving or deleting its stored draft.
 * @returns {SelectedCreation} A fresh request with the original message/model selection; changed or conflicting drafts throw.
 */
const moveRejectedContextCreation = (
  storage: StorageAccess,
  ownerId: string,
  context: ChatCreationScope,
  operationId: string
): SelectedCreation => {
  const scope = { context };
  const pending = readCreationRequest(storage, ownerId, scope);
  if (
    pending?.operationId !== operationId ||
    projectCreationScope(pending)?.key !== context.key
  ) {
    throw new Error("The saved request changed. Reload before continuing.");
  }
  const next = creationHandler.parse({
    ...pending,
    projectId: undefined,
    operationId: crypto.randomUUID(),
  });
  const destination = { operationId: next.operationId };
  storage.setItem(creationKey(ownerId, destination), JSON.stringify(next));
  const followUp = readCreationFollowUp(storage, ownerId, scope);
  if (followUp) {
    saveCreationFollowUp(storage, ownerId, followUp, destination);
    saveCreationFollowUp(storage, ownerId, "", scope);
  }
  finishCreation(storage, ownerId, scope);
  return next;
};
export {
  hasPendingCreation,
  finishCreation,
  moveRejectedContextCreation,
  prepareCreation,
  prepareSelectedCreation,
  readCreation,
  readCreationRequest,
  readCreationFollowUp,
  saveCreationFollowUp,
};
export type { CreationScope } from "./creation-storage";
