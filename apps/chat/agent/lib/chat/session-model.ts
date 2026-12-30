import type { DynamicModelContext } from "eve";
import { turn } from "eve/events";
import { registerEveSubagent } from "@/lib/db/eve-subagents";
import { resolveEveConversationScope } from "../../../lib/eve/conversation-scope";
import { resolveMeteredModel } from "../../../lib/eve/model-accounting";
import type { resolveEveModel } from "../../../lib/eve/model-selection";

const BINDING_TIMEOUT_MS = 10_000;

export const resolveAccountedEveModel = async (
  requestedId: string | undefined,
  context: Pick<DynamicModelContext, "session" | "turn" | "view">
): Promise<Awaited<ReturnType<typeof resolveEveModel>>> => {
  const { parent } = context.session;
  const ownerId = context.session.auth.initiator?.principalId;
  if (typeof ownerId !== "string" || ownerId === "") {
    throw new Error("Model accounting lifecycle binding is unavailable.");
  }
  // The initial root delivery hook can bind before the HTTP response arrives.
  // Children use their trusted lineage instead of an inherited reservation.
  await (parent
    ? registerEveSubagent(
        ownerId,
        parent.sessionId,
        context.session.id,
        parent.turn.id
      )
    : resolveEveConversationScope(
        ownerId,
        context.session.id,
        AbortSignal.timeout(BINDING_TIMEOUT_MS),
        context.session.auth.initiator?.attributes.chatjsReservationId
      ));
  return await resolveMeteredModel(requestedId, {
    ownerId,
    sessionId: context.session.id,
    ...(context.turn?.status === "running" &&
    turn(context.view, context.turn.id)?.status === "running"
      ? { turnId: context.turn.id }
      : {}),
  });
};
