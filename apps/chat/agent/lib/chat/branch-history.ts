import type { SessionHistoryMessage } from "eve/channels";
import type { EveCopySeed } from "../../../lib/eve/copy-seed";

/** Keep source positions for branch lineage and pass only EVE's history fields. */
export const nativeBranchHistory = (
  capture: EveCopySeed
): SessionHistoryMessage[] =>
  capture.messages.flatMap((message, index): SessionHistoryMessage[] => {
    const id = String(index);
    if (message.parts.length === 0) {
      return [];
    }
    if (message.role === "user") {
      const { metadata: _metadata, ...history } = message;
      return [{ id, ...history }];
    }
    const { modelId: _modelId, ...history } = message;
    return [{ id, ...history }];
  });
