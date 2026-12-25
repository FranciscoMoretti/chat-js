import type { ResolveToolFile } from "./shared-messages";
import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { readConversationSnapshot } from "./conversation-snapshot";
import {
  prepareEveCopyTranscript,
  EveCopyNotReadyError,
} from "./copy-transcript";
import type { EveMessageDisplayReceipt } from "./message-display";
import { ignoredDeliveryId } from "./workspace-turn-evidence";

/** Caller holds the source admission and document locks through capture. */
export const readCompletedEveCopyTranscript = async (
  ownerId: string,
  sessionId: string,
  dispatches: readonly {
    readonly kind: string;
    readonly sessionId: string | null;
    readonly deliveryId: string | null;
  }[],
  receipts: readonly EveMessageDisplayReceipt[],
  beforeMessageId?: string,
  resolveFile?: ResolveToolFile
): Promise<ReturnType<typeof prepareEveCopyTranscript>> => {
  if (
    dispatches.some(
      (entry) =>
        !isNonEmptyString(entry.sessionId) ||
        !isNonEmptyString(entry.deliveryId)
    )
  ) {
    throw new EveCopyNotReadyError();
  }
  const snapshot = await readConversationSnapshot({
    ownerId,
    sessionId,
    timeoutMs: 15_000,
  });
  const observed = new Set(
    snapshot.events.map((event) =>
      event.type === "delivery.consumed"
        ? event.data.deliveryId
        : ignoredDeliveryId(event)
    )
  );
  if (dispatches.some((entry) => !observed.has(entry.deliveryId ?? ""))) {
    throw new EveCopyNotReadyError();
  }
  return prepareEveCopyTranscript(
    snapshot.events,
    receipts,
    beforeMessageId,
    resolveFile
  );
};
