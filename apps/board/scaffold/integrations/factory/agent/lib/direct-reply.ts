import { defineState, type SessionAuthContext } from "eve/context";

type Identity = Pick<SessionAuthContext, "authenticator" | "principalType" | "principalId">;
type DirectReply = { turnId: string; thread: string; deliveryId: string; attached: boolean };
type Delivery = { turnId: string; deliveryId: string; history?: readonly { id?: string }[] };
export const boardReplyState = defineState<DirectReply | null>("factory.direct-reply", () => null);

export function directMentionHistoryId(auth: Identity, thread: string) {
  return JSON.stringify(["factory.direct-mention", auth.authenticator, auth.principalType, auth.principalId, thread]);
}

export function replyAfterDelivery(previous: DirectReply | null, data: Delivery, auth: Identity, thread: string) {
  const id = directMentionHistoryId(auth, thread);
  if (!data.history?.some(entry => entry.id === id)) return previous;
  if (previous?.turnId === data.turnId && previous.deliveryId === data.deliveryId) return previous;
  return { turnId: data.turnId, deliveryId: data.deliveryId, thread, attached: false };
}

export function directReply(turnId: string | undefined) {
  const value = boardReplyState.get();
  return value && value.turnId === turnId ? value : null;
}

export function replyAfterAttachment(previous: DirectReply | null, answered: DirectReply) {
  return previous?.turnId === answered.turnId && previous.deliveryId === answered.deliveryId
    ? { ...previous, attached: true }
    : previous;
}
