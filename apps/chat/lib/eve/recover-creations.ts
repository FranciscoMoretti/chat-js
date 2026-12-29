import { getEveCreation, listPendingEveCreations } from "@/lib/db/eve-creation";
import { EveCreationRecoveryError } from "./creation-recovery-error";
import { setTimeout as delay } from "node:timers/promises";

const MAX_CONCURRENT_BINDING_POLLS = 8;
const CONCURRENT_BINDING_POLL_DELAY_MS = 250;
const POLL_INCREMENT = 1;
/**
 * Wait for an identified lock contender without dispatching the command again.
 * @param {string} ownerId - Owner whose durable creation state is polled.
 * @param {string} operationId - Exact operation held by the concurrent request.
 * @returns {Promise<boolean>} Whether the operation binds with a session before the bounded wait ends; absent or retiring rows stop the wait.
 */
const waitForConcurrentBinding = async (
  ownerId: string,
  operationId: string
): Promise<boolean> => {
  for (
    let attempt = 0;
    attempt < MAX_CONCURRENT_BINDING_POLLS;
    attempt += POLL_INCREMENT
  ) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Recover admitted commands in order and poll only after the previous 250ms delay/read; stop on ambiguous conflict so accounting cannot admit new work.
    await delay(CONCURRENT_BINDING_POLL_DELAY_MS);
    // oxlint-disable-next-line eslint/no-await-in-loop -- Recover admitted commands in order and poll only after the previous 250ms delay/read; stop on ambiguous conflict so accounting cannot admit new work.
    const current = await getEveCreation(ownerId, operationId);
    if (current?.state === "bound" && current.sessionId !== "") {
      return true;
    }
    if (
      typeof current !== "object" ||
      current.state === "deleted" ||
      current.state === "deleting"
    ) {
      return false;
    }
  }
  return false;
};

/**
 * Only EVE receipts can resolve a claimed creation. Admission must never start
 * a different conversation's saved request as a side effect of checking usage.
 * @param {string} ownerId - Owner of the dispatch claims to check.
 * @returns {Promise<void>} Resolves when every claimed creation is bound.
 */
export const recoverEveCreations = async (ownerId: string): Promise<void> => {
  const pending = await listPendingEveCreations(ownerId);
  for (const row of pending) {
    if (
      row.state === "uncertain" ||
      // oxlint-disable-next-line eslint/no-await-in-loop -- Stop at the first unresolved dispatch.
      !(await waitForConcurrentBinding(ownerId, row.operationId))
    ) {
      throw new EveCreationRecoveryError();
    }
  }
};
