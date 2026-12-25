import { CreationConflictError } from "@/chatjs/core/chat/contracts";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";
import { EveWorkspaceBusyError } from "../db/eve-workspace-turns";
import { EveForkBoundaryError } from "./fork-boundary-error";

import { createEveConversation, getEveCreation } from "@/lib/db/eve-creation";
import {
  EveCreationTransportError,
  requestEveCreation,
} from "./creation-transport";
import type { createConversationInput } from "../conversations/contracts";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { UserContent } from "ai";
import { createModuleLogger } from "@/lib/logger";
import { eveConversationTitleFallback } from "./conversation-title";
import { eveCreationContentHash } from "./creation-content-hash";
import { eveMessageFileKeys } from "./file-references";
import { eveMessageTitle } from "./message-input";
import { loadEveModelDefinition } from "./model-selection";
import { prepareEveMessage } from "./prepare-message";
import type { z } from "zod";
import { workerDispatch } from "./worker-dispatch";

type PreparedContentPart<Part> = {
  readonly [Field in keyof Part]: Field extends "type" ? Part[Field] : unknown;
};

const logger = createModuleLogger("eve/creation");
const SESSION_DISPATCH_TIMEOUT_MS = 30_000;
const creationFailure = (cause: unknown): Response => {
  if (cause instanceof EveWorkspaceBusyError) {
    return Response.json(
      { code: "workspace_busy", error: cause.message },
      { status: 409 }
    );
  }
  if (cause instanceof EveForkBoundaryError) {
    return Response.json(
      { creationRejected: true, error: cause.message },
      { status: 400 }
    );
  }
  if (cause instanceof CreationRejectedError) {
    return Response.json(
      {
        code: cause.code,
        creationRejected: true,
        error: cause.message,
      },
      { status: cause.status }
    );
  }
  return Response.json(
    {
      ...(cause instanceof CreationConflictError ? { code: cause.code } : {}),
      error:
        cause instanceof CreationConflictError
          ? cause.message
          : "Creation is unresolved. Retain this operation for reconciliation before retrying.",
    },
    { status: 409 }
  );
};

/**
 * Executes an admitted creation command while retaining its journaled operation identity.
 * @param {string} ownerId - Owner used to resolve source conversations and reserve the creation.
 * @param {z.infer<typeof createConversationInput>} input - Immutable original creation request retained when dispatch is unresolved.
 * @param {Awaited<ReturnType<typeof prepareEveMessage>> | undefined} initialPreparedMessage - Optional prepared message reused without preparing it again.
 * @returns {Promise<Response>} The bound conversation, or an error response that leaves unresolved creation recoverable.
 */
export const executeEveConversationCreation = async (
  ownerId: string,
  input: ReadonlyNativeSurface<z.infer<typeof createConversationInput>>,
  initialPreparedMessage?:
    | string
    | readonly PreparedContentPart<UserContent[number]>[]
): Promise<Response> => {
  let preparedMessage = initialPreparedMessage;
  try {
    const existing = await getEveCreation(ownerId, input.operationId);
    if (existing?.state !== "bound" && preparedMessage === undefined) {
      await loadEveModelDefinition(input.modelId);
      preparedMessage = await prepareEveMessage(input.message, input.modelId);
    }
    const binding = await createEveConversation(
      ownerId,
      input.operationId,
      eveMessageTitle(input.message),
      async (operationId) => {
        const worker = workerDispatch(
          async (path, init) =>
            await requestEveCreation(
              ownerId,
              path,
              init,
              input.modelId,
              input.selectedTool
            )
        );
        const result = await worker.open(
          operationId,
          AbortSignal.timeout(SESSION_DISPATCH_TIMEOUT_MS),
          preparedMessage
        );
        if (!result.ok) {
          throw new EveCreationTransportError(result.status);
        }
        const { sessionId, deliveryId } = result;
        if (deliveryId === undefined) {
          throw new EveCreationTransportError();
        }
        return { sessionId, deliveryId };
      },
      {
        fileKeys: eveMessageFileKeys(input.message),
        fork: input.fork,
        forkKind: input.forkKind,
        initialContentHash: eveCreationContentHash(
          input.message,
          input.selectedTool
        ),
        initialModelId: input.modelId,
        initialRequest: input,
        initialTitle: eveConversationTitleFallback(input.message),
      }
    );
    return Response.json(binding);
  } catch (error) {
    logger.error(
      {
        errorType: error instanceof Error ? error.name : "unknown",
        operationId: input.operationId,
        ...(error instanceof EveCreationTransportError
          ? { stage: "dispatch", status: error.status }
          : {}),
      },
      "Conversation creation remains unresolved"
    );
    return creationFailure(error);
  }
};
