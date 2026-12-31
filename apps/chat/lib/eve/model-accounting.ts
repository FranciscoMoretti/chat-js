import { eveModelLedger } from "@/lib/db/eve-model-ledger";
import { wrapEveModel } from "./model-ledger";
import type { ModelCallScope } from "./model-ledger";
import { resolveEveModel } from "./model-selection";

const resolveMeteredModel = async (
  modelId: string | undefined,
  scope: ModelCallScope
) => {
  const resolved = await resolveEveModel(modelId);
  return {
    ...resolved,
    model: wrapEveModel(resolved.model, scope, eveModelLedger),
  };
};

// Bind only an authenticated root turn. Ledger authorization still runs
// immediately before each paid attempt, after the caller's durable claim.
export const accountTurn = (
  {
    ownerId,
    sessionId,
    isChild,
  }: {
    readonly ownerId: string;
    readonly sessionId: string;
    readonly isChild: boolean;
  },
  turnId: string
) => {
  if (isChild || !ownerId || !sessionId || !turnId) {
    return null;
  }
  const scope = { ownerId, sessionId, turnId };
  return {
    ...scope,
    resolveModel: async (modelId: string) =>
      await resolveMeteredModel(modelId, scope),
  };
};
