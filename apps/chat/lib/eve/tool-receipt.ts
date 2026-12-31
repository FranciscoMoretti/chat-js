import type { SessionEvent } from "eve/client";
import { hasEveToolReceipt, toolResultSchema } from "./tool-result";

// Only ChatJS tool results opt in to billing. Keep output and updates off the ledger wire.
const NO_USAGE_COST_USD = 0;
export const readToolReceipt = (
  event: Extract<SessionEvent, { type: "call.settled" }>
) => {
  if (!hasEveToolReceipt(event.data.output)) {
    return null;
  }
  const result = toolResultSchema.safeParse(event.data.output);
  const recordedCost = result.success ? result.data.usage.costUsd : undefined;
  return {
    callId: event.data.callId,
    turnId: event.scope?.turnId,
    costUsd:
      event.data.outcome === "rejected" ? NO_USAGE_COST_USD : recordedCost,
  };
};
