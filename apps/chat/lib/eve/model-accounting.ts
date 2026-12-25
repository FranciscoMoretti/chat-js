import type { AccountSession } from "./session-identity";
import { rootAccountOwner } from "./session-identity";
import { eveModelLedger } from "@/lib/db/eve-model-ledger";
import { wrapEveModel } from "./model-ledger";
import type { ModelCallScope } from "./model-ledger";
import { resolveEveModel } from "./model-selection";

export const resolveMeteredModel = async (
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
export const accountTurn = (session: AccountSession, turnId: string) => {
  const ownerId = rootAccountOwner(session);
  if (ownerId === null || turnId === "") {
    return null;
  }
  const scope = { ownerId, sessionId: session.id, turnId };
  return {
    ...scope,
    resolveModel: async (modelId: string) =>
      await resolveMeteredModel(modelId, scope),
  };
};
