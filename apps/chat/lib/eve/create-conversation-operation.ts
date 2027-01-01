import { creationPhase } from "../db/eve-creation-phase";
import type { z } from "zod";

import { admissionErrorDetails } from "./admission-diagnostics";
import { canStartPaidTurn } from "@/lib/eve/spending-admission";
import { assertEveFilesOwned } from "@/lib/db/eve-files";
import { getEveCreation } from "@/lib/db/eve-creation";
import { createModuleLogger } from "@/lib/logger";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import type { createConversationInput } from "../conversations/contracts";
import { EveCreationRecoveryError } from "./creation-recovery-error";
import { executeEveConversationCreation } from "./execute-conversation-creation";
import { eveMessageFileKeys } from "./file-references";
import { loadEveModelDefinition } from "./model-selection";
import { prepareEveMessage } from "./prepare-message";
import { assertAgentConfigured } from "./readiness";
import {
  EveUsageReconciliationBusyError,
  eveUsageBusyResponse,
} from "./usage-reconciliation-busy";

const logger = createModuleLogger("eve/admission");

export const createEveConversationOperation = async (
  ownerId: string,
  input: ReadonlyNativeSurface<z.infer<typeof createConversationInput>>
): Promise<Response> => {
  try {
    assertAgentConfigured();
  } catch {
    return Response.json(
      { error: "The agent worker is not configured." },
      { status: 503 }
    );
  }
  let preparedMessage:
    | Awaited<ReturnType<typeof prepareEveMessage>>
    | undefined;
  let checkingSpending = false;
  try {
    const existing = await getEveCreation(ownerId, input.operationId);
    if (existing?.state === "deleting" || existing?.state === "deleted") {
      return Response.json(
        {
          code: "conversation_deleted",
          creationRejected: true,
          error: "This conversation has been deleted.",
        },
        { status: 404 }
      );
    }
    if (
      existing === undefined ||
      (existing.state !== "bound" &&
        (await creationPhase(ownerId, existing.id)) === "preparing")
    ) {
      try {
        await loadEveModelDefinition(input.modelId);
        await assertEveFilesOwned(ownerId, eveMessageFileKeys(input.message));
        preparedMessage = await prepareEveMessage(input.message, input.modelId);
      } catch {
        // A concurrent request may have dispatched while preparation awaited storage.
        // Keep the retry identity until a receipt or an atomic rejection resolves it.
        if (existing !== undefined) {
          return Response.json(
            { error: "We couldn’t confirm this message. Try again." },
            { status: 409 }
          );
        }
        return Response.json(
          {
            creationRejected: true,
            error: "This model or attachment is not available for chat.",
          },
          { status: 400 }
        );
      }
      checkingSpending = true;
      if (!(await canStartPaidTurn(ownerId, undefined, input.fork?.branchId))) {
        return Response.json(
          { error: "Insufficient credits" },
          { status: 402 }
        );
      }
    }
  } catch (error) {
    if (error instanceof EveUsageReconciliationBusyError) {
      return eveUsageBusyResponse(error);
    }
    logger.error(
      {
        ...admissionErrorDetails(
          error,
          checkingSpending ? "reconcile" : "lookup"
        ),
        operationId: input.operationId,
      },
      "Conversation admission failed"
    );
    if (error instanceof EveCreationRecoveryError) {
      return Response.json(
        { code: "creation_recovery_unavailable", error: error.message },
        { status: 503 }
      );
    }
    return Response.json(
      {
        ...(checkingSpending && { code: "spending_check_unavailable" }),
        error: "We couldn’t start this chat. Please try again.",
      },
      { status: 503 }
    );
  }
  return await executeEveConversationCreation(ownerId, input, preparedMessage);
};
