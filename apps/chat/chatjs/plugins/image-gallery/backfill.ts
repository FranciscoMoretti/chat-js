import { readOwnedSnapshot } from "@/lib/conversations/owned-snapshot";
import { receiptImages } from "./image-receipt";
import { saveImages } from "./queries";

const snapshotTimeoutMs = 30_000;

export const backfillGallery = async (
  ownerId: string,
  branchId: string,
  sessionId: string
) => {
  const binding = { ownerId, branchId, sessionId };
  const snapshot = await readOwnedSnapshot({
    ...binding,
    timeoutMs: snapshotTimeoutMs,
  });
  if (!snapshot) {
    return;
  }
  for (const event of snapshot.events) {
    if (event.type !== "call.progress" && event.type !== "call.settled") {
      continue;
    }
    const images = receiptImages(event.data.output);
    if (images.length > 0) {
      // oxlint-disable-next-line no-await-in-loop -- Commit one bounded receipt at a time in durable event order.
      await saveImages(binding, event.data.callId, images, event.meta.at);
    }
  }
};
