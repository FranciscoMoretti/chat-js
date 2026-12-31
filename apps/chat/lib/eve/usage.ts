import { billing } from "@/integrations/billing";
import type { SessionEvent as UsageEventReader } from "eve/client";
import { recordEveUsage } from "@/lib/db/eve-billing";
import { registerEveSubagent } from "@/lib/db/eve-subagents";

import { readToolReceipt } from "./tool-receipt";
import {
  reportEveAccountingIssue,
  tryEveAccountingWrite,
} from "./accounting-log";

export const ingestToolUsage = async (
  ownerId: string,
  billingSession: string,
  sessionId: string,
  {
    callId,
    costUsd,
    turnId,
  }: Readonly<{ callId: string; costUsd?: number; turnId?: string }>
): Promise<boolean> => {
  if (turnId === undefined || turnId === "") {
    return false;
  }
  const scope = {
    eventId: `eve-tool:${sessionId}:${callId}`,
    ownerId,
    sessionId: billingSession,
    turnId,
  };
  const priced = await tryEveAccountingWrite(
    scope,
    "tool-receipt",
    async () =>
      await recordEveUsage({
        costUsd,
        ...scope,
      })
  );
  if (priced === false) {
    reportEveAccountingIssue(scope, "missing-cost");
  }
  return priced ?? false;
};

/** Returns whether this event permits the usage cursor to advance. Unpriced completed calls return false. */
export const ingestEveUsage = async (
  ownerId: string,
  sessionId: string,
  event: UsageEventReader,
  attribution?: Readonly<{ sessionId: string; turnId: string }>
): Promise<boolean> => {
  const billingSession = attribution?.sessionId ?? sessionId;
  if (
    event.type === "child.opened" &&
    event.data.stream ===
      `/eve/v1/session/${encodeURIComponent(event.data.sessionId)}/stream`
  ) {
    const turnId = event.scope?.turnId;
    if (turnId === undefined || turnId === "") {
      return false;
    }
    await registerEveSubagent(ownerId, sessionId, event.data.sessionId, turnId);
  }

  // Replay and deletion share this path even when application billing is absent.
  if (billing.debit === undefined) {
    return true;
  }

  if (event.type === "call.settled") {
    const receipt = readToolReceipt(event);
    if (receipt) {
      return await ingestToolUsage(ownerId, billingSession, sessionId, {
        ...receipt,
        turnId: attribution?.turnId ?? receipt.turnId,
      });
    }
  }
  // Model costs come only from durable wrapper intents and receipts.
  return true;
};
