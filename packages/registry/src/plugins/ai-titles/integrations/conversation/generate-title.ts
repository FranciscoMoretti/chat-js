import { generateTitle } from "@/chatjs/plugins/ai-titles/title-model";

import { resolveAuxiliaryModel } from "@/lib/eve/model-selection";
import { agentConfig } from "@/lib/agent-config";
import {
  isEveRootTitlePending,
  replaceEveRootFallbackTitle,
} from "./title-queries";
import { createModuleLogger } from "@/lib/logger";

import {
  compactTitle,
  eveConversationTitleFallback,
} from "@/lib/eve/conversation-title";
import type { ReadonlyEveMessageInput } from "@/lib/eve/readonly-message-types";

const log = createModuleLogger("eve.ai-titles");
type EveTitleResult =
  | { source: "generated"; title: string }
  | { source: "fallback"; title: string };

/**
 * Auxiliary title generation must never prevent a conversation from starting.
 * @param {ReadonlyEveMessageInput} message First user message supplied to the auxiliary title model.
 * @returns {Promise<EveTitleResult>} A normalized generated title, or its message-derived fallback if generation fails or is empty.
 */
const generateEveConversationTitleResult = async (
  message: ReadonlyEveMessageInput
): Promise<EveTitleResult> => {
  const fallback = eveConversationTitleFallback(message);
  try {
    const title = compactTitle(
      await generateTitle(
        { model: await resolveAuxiliaryModel(agentConfig.workflows.title) },
        JSON.stringify(message)
      )
    );

    if (title) {
      return { source: "generated", title };
    }
    return { source: "fallback", title: fallback };
  } catch {
    return { source: "fallback", title: fallback };
  }
};
const persistGeneratedEveConversationTitle = async ({
  branchId,
  message,
  ownerId,
}: Readonly<{
  branchId: string;
  message: ReadonlyEveMessageInput;
  ownerId: string;
}>): Promise<EveTitleResult | undefined> => {
  const fallbackTitle = eveConversationTitleFallback(message);
  try {
    if (!(await isEveRootTitlePending(ownerId, branchId, fallbackTitle))) {
      return undefined;
    }
  } catch (error) {
    log.warn(
      {
        branchId,
        errorName: error instanceof Error ? error.name : typeof error,
      },
      "Eve title eligibility check failed"
    );
    return undefined;
  }
  const generated = await generateEveConversationTitleResult(message);
  // Chat settles a pending fallback once all afterCreate contributions finish.
  if (generated.source === "fallback") {
    return generated;
  }
  try {
    await replaceEveRootFallbackTitle(
      ownerId,
      branchId,
      fallbackTitle,
      generated.title
    );
  } catch (error) {
    log.warn(
      {
        branchId,
        errorName: error instanceof Error ? error.name : typeof error,
      },
      "Eve title persistence failed"
    );
  }
  return generated;
};
export {
  generateEveConversationTitleResult,
  persistGeneratedEveConversationTitle,
};
