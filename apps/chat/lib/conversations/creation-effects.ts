import type { SingleCreation } from "./creation-contract";
import { after } from "next/server";
import { chat } from "@/integrations/chat/server";
import {
  compactTitle,
  eveConversationTitleFallback,
} from "../eve/conversation-title";
import { createModuleLogger } from "../logger";
import type { ChatCreatedContext } from "@/chatjs/core/chat/contracts";

const surroundingQuotes = /^[\s"'“”‘’]+|[\s"'“”‘’]+$/gu;
const log = createModuleLogger("chat.after-create");

export const runChatAfterCreate = async (
  context: Omit<ChatCreatedContext, "title">
): Promise<void> => {
  const { ownerId, branchId, message } = context;
  const fallback = eveConversationTitleFallback(message);
  try {
    await chat.afterCreate({
      ...context,
      title: {
        resolveModel: async () => {
          const { resolveAuxiliaryModel } =
            await import("../eve/model-selection");
          const { agentConfig } = await import("../agent-config");
          return await resolveAuxiliaryModel(agentConfig.workflows.title);
        },
        isPending: async () => {
          const { isEveRootTitlePending } = await import("../db/eve-title");
          return await isEveRootTitlePending(ownerId, branchId, fallback);
        },
        suggest: async (value) => {
          const normalized = compactTitle(
            value.replaceAll(surroundingQuotes, "")
          );
          if (!normalized) {
            return false;
          }
          const { replaceEveRootFallbackTitle } =
            await import("../db/eve-title");
          return await replaceEveRootFallbackTitle(
            ownerId,
            branchId,
            fallback,
            normalized
          );
        },
      },
    });
  } catch (error) {
    log.warn(
      { errorName: error instanceof Error ? error.name : typeof error },
      "Chat afterCreate failed"
    );
  }
  try {
    const { settleEveRootFallbackTitle } = await import("../db/eve-title");
    await settleEveRootFallbackTitle(ownerId, branchId, fallback);
  } catch (error) {
    log.warn(
      { errorName: error instanceof Error ? error.name : typeof error },
      "Chat fallback title settlement failed"
    );
  }
};

// Root enrichment runs once per request. Every successful fork has its own
// durable session, so each gets its own branch callback, including comparisons.
export const scheduleCreationEffects = (
  ownerId: string,
  input: Readonly<Pick<SingleCreation, "fork" | "message">>,
  outcomes: readonly (
    | {
        readonly state: "bound";
        readonly sessionId: string;
        readonly branchId: string;
      }
    | { readonly state: "waiting" | "unresolved" | "rejected" }
  )[]
): void => {
  for (const outcome of outcomes) {
    if (outcome.state !== "bound") {
      continue;
    }
    const { branchId, sessionId } = outcome;
    if (!input.fork) {
      after(async () => {
        await runChatAfterCreate({ ownerId, branchId, message: input.message });
      });
      return;
    }
    after(async () => {
      await chat.afterBranch({ ownerId, branchId, sessionId });
    });
  }
};
