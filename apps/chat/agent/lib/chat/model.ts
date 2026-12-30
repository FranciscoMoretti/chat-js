import { billing } from "@/integrations/billing";
import {
  loadDefaultEveWebModelId,
  resolveEveModel,
} from "../../../lib/eve/model-selection";
import type { DynamicModelContext } from "eve";
import { defineState } from "eve/context";
import { wrapLanguageModel } from "ai";
import {
  getConfiguredWebChatModel,
  isWebChatModelAllowed,
} from "@/lib/ai/web-chat-models";
import { isAccountSession } from "../../../lib/eve/session-identity";
import { findSessionProfile } from "./session-profile";
import { installedToolAvailabilityMiddleware } from "../../../lib/eve/tool-availability";

const selectedModel = defineState<{ modelId?: string }>(
  "chatjs.turn-model",
  () => ({})
);

/** Only account sessions and installed session providers override the agent model. */
export const chatModel = async (
  context: DynamicModelContext,
  model: string
) => {
  if (!isAccountSession(context.session)) {
    const profile = await findSessionProfile(context.session);
    return await profile?.resolveModel?.(context, model);
  }
  const requested = context.session.auth.current?.attributes.modelId;
  if (typeof requested === "string") {
    if (!isWebChatModelAllowed(requested)) {
      throw new Error("This model is not enabled for web chat.");
    }
    selectedModel.update(() => ({ modelId: requested }));
  }
  const retainedModel = selectedModel.get().modelId;
  const modelId =
    retainedModel !== undefined && isWebChatModelAllowed(retainedModel)
      ? retainedModel
      : await loadDefaultEveWebModelId(getConfiguredWebChatModel(model));
  let resolved;
  if (billing.debit === undefined) {
    resolved = await resolveEveModel(modelId);
  } else {
    // Keep the database driver and session ledger out of unmetered agents.
    const { resolveAccountedEveModel } = await import("./session-model");
    resolved = await resolveAccountedEveModel(modelId, context);
  }
  return {
    ...resolved,
    model: wrapLanguageModel({
      middleware: installedToolAvailabilityMiddleware(context.session),
      model: resolved.model,
    }),
  };
};
