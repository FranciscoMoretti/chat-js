import { z } from "zod";

import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import { retryEveAdmission } from "../eve/admission-retry";
import { conversationBinding } from "./contracts";
import type { createConversationInput } from "./contracts";
import { EveUsageReconciliationBusyError } from "../eve/usage-reconciliation-busy";

import { CreationRejectedError } from "./creation-contract";

const CREATION_TIMEOUT_MS = 30_000;

class CreationNoticeError extends Error {
  override name = "CreationNoticeError";
}

/** A timeout is ambiguous: callers must retain the operation until it is bound.
 * @param {z.infer<typeof createConversationInput>} operation - Immutable creation intent reused for admission and recovery retries.
 * @returns {Promise<z.infer<typeof conversationBinding>>} The conversation and native session identities accepted for this operation.
 */
const requestConversation = async (
  operation: ReadonlyNativeSurface<z.infer<typeof createConversationInput>>
): Promise<z.infer<typeof conversationBinding>> => {
  let retriedSpendingCheck = false;
  const retryUntil = Date.now() + CREATION_TIMEOUT_MS / 2;
  const controller = new AbortController();
  const deadline = setTimeout(() => {
    controller.abort();
  }, CREATION_TIMEOUT_MS);
  try {
    return await retryEveAdmission(async () => {
      const response = await fetch("/api/agent-conversations", {
        body: JSON.stringify(operation),
        headers: { "content-type": "application/json" },
        method: "POST",
        signal: controller.signal,
      });
      if (response.status === 402) {
        throw new CreationNoticeError(
          "You’re out of credits. Add credits to try again."
        );
      }
      if (response.status === 401) {
        throw new CreationNoticeError("Sign in again to send your message.");
      }
      const body: unknown = await response.json();
      if (!response.ok) {
        const failure = z
          .object({
            code: z.string().optional(),
            creationRejected: z.boolean().optional(),
            error: z.string(),
          })
          .parse(body);
        if (
          response.status === 503 &&
          failure.code === "creation_recovery_unavailable"
        ) {
          throw new CreationNoticeError(
            "An earlier message is still pending. Try again in a moment."
          );
        }
        // Reuse the admission delay once for a failed pre-dispatch check.
        // A generic 503 may follow dispatch and must never trigger replay.
        if (
          response.status === 503 &&
          failure.code === "spending_check_unavailable"
        ) {
          // Skip retries after a slow check. An abort
          // during retry would turn a known preflight failure into an unknown send.
          if (retriedSpendingCheck || Date.now() >= retryUntil) {
            throw new CreationNoticeError(
              "We couldn’t check your credits. Try again in a moment."
            );
          }
          retriedSpendingCheck = true;
          throw new EveUsageReconciliationBusyError();
        }
        if (
          response.status === 503 &&
          failure.code === "usage_reconciliation_busy"
        ) {
          throw new EveUsageReconciliationBusyError();
        }
        if (
          (response.status === 400 || response.status === 404) &&
          failure.creationRejected === true
        ) {
          throw new CreationRejectedError(
            failure.error,
            failure.code,
            response.status
          );
        }
        throw new Error(failure.error);
      }
      return conversationBinding.parse(body);
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("The request timed out.", { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(deadline);
  }
};

const creationRetryMessage = (error?: unknown): string =>
  error instanceof CreationNoticeError
    ? error.message
    : "We couldn’t confirm delivery.";

export { requestConversation, creationRetryMessage };
