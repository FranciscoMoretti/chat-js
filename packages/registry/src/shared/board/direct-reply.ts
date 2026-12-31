import { defineState } from "eve/context";
import type { SessionAuthContext } from "eve/context";

type Identity = Pick<
  SessionAuthContext,
  "authenticator" | "principalType" | "principalId"
>;
export interface DirectReply {
  turnId: string;
  thread: string;
  deliveryId: string;
  operation: string;
  attached: boolean;
}
interface Delivery {
  turnId: string;
  deliveryId: string;
  history?: readonly { id?: string }[];
}
export const boardReplyState = defineState<DirectReply | null>(
  "board.direct-reply",
  () => null
);

export const directMentionHistoryId = (
  auth: Identity,
  address: string,
  operation: string
) =>
  JSON.stringify([
    "board.direct-mention",
    auth.authenticator,
    auth.principalType,
    auth.principalId,
    address,
    operation,
  ]);

export const replyAfterDelivery = (
  previous: DirectReply | null,
  data: Delivery,
  auth: SessionAuthContext,
  thread: string
) => {
  const { boardAddress: address, boardOperation: operation } = auth.attributes;
  if (
    typeof address !== "string" ||
    typeof operation !== "string" ||
    auth.attributes.boardThread !== thread
  ) {
    return previous;
  }
  const id = directMentionHistoryId(auth, address, operation);
  if (data.history?.some((entry) => entry.id === id) !== true) {
    return previous;
  }
  if (
    previous?.turnId === data.turnId &&
    previous.deliveryId === data.deliveryId
  ) {
    return previous;
  }
  return {
    turnId: data.turnId,
    deliveryId: data.deliveryId,
    thread,
    operation,
    attached: false,
  };
};

export const directReply = (turnId: string | undefined) => {
  const value = boardReplyState.get();
  return value && value.turnId === turnId ? value : null;
};
