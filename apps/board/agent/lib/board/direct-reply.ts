import { createHash } from "node:crypto";
import type { DirectReply } from "../../../chatjs/shared/board/direct-reply";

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
  const key = `board-attachment-${digest}`;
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
