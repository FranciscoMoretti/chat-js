import { createHash } from "node:crypto";
import { defineState } from "eve/context";
import type { SessionAuthContext } from "eve/context";

type Identity = Pick<
  SessionAuthContext,
  "authenticator" | "principalType" | "principalId"
>;
interface DirectReply {
  turnId: string;
  thread: string;
  deliveryId: string;
  attached: boolean;
}
interface Delivery {
  turnId: string;
  deliveryId: string;
  history?: readonly { id?: string }[];
}
export const boardReplyState = defineState<DirectReply | null>(
  "factory.direct-reply",
  () => null
);

export const directMentionHistoryId = (auth: Identity, thread: string) =>
  JSON.stringify([
    "factory.direct-mention",
    auth.authenticator,
    auth.principalType,
    auth.principalId,
    thread,
  ]);

export const replyAfterDelivery = (
  previous: DirectReply | null,
  data: Delivery,
  auth: Identity,
  thread: string
) => {
  const id = directMentionHistoryId(auth, thread);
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
    attached: false,
  };
};

export const directReply = (turnId: string | undefined) => {
  const value = boardReplyState.get();
  return value && value.turnId === turnId ? value : null;
};

export const replyAfterAttachment = (
  previous: DirectReply | null,
  answered: DirectReply
) =>
  previous?.turnId === answered.turnId &&
  previous.deliveryId === answered.deliveryId
    ? { ...previous, attached: true }
    : previous;

// EVE can issue more than one vb call in a model step. Queue only attachment answers for
// the same delivery. The Board's writer-scoped key also protects retries on other instances.
const pendingAttachments = new Map<string, Promise<string>>();

export const sendDirectAttachment = async (input: {
  sessionId: string;
  delivery: DirectReply;
  posted: (key: string) => Promise<unknown>;
  send: (key: string) => Promise<{ ok: boolean; text: string }>;
  record: () => void;
}): Promise<string> => {
  const { turnId, deliveryId, thread } = input.delivery;
  const digest = createHash("sha256")
    .update(JSON.stringify([input.sessionId, turnId, deliveryId, thread]))
    .digest("hex");
  const key = `factory-attachment-${digest}`;
  const alreadySent =
    "An attachment answer has already been posted for this delivery.";
  const posted = async () => {
    try {
      await input.posted(key);
      return true;
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "post_not_found"
      ) {
        return false;
      }
      throw error;
    }
  };
  const send = async () => {
    if (await posted()) {
      input.record();
      return alreadySent;
    }
    const result = await input
      .send(key)
      .catch((error: unknown) => ({ ok: false as const, error }));
    // A dropped response or a duplicate-key conflict may follow a committed reply.
    if (result.ok || (await posted())) {
      input.record();
      return result.ok ? result.text : alreadySent;
    }
    if ("error" in result) {
      throw result.error;
    }
    return result.text;
  };

  const previous = pendingAttachments.get(key);
  const current = (async () => {
    try {
      await previous;
    } catch {
      // A failed earlier sender must not block this delivery.
    }
    return await send();
  })();
  pendingAttachments.set(key, current);
  try {
    return await current;
  } finally {
    if (pendingAttachments.get(key) === current) {
      pendingAttachments.delete(key);
    }
  }
};
