import { resolveConfiguredModel } from "../../../lib/eve/resolve-model";
import type { DynamicModelContext } from "eve";
import { wrapLanguageModel } from "ai";
import { accountPolicy } from "./policy";
import { isAccountSession } from "../../../lib/eve/session-identity";
import { findSessionProfile } from "./session-profile";
import { installedToolAvailabilityMiddleware } from "../../../lib/eve/tool-availability";

/** Only account sessions and installed session providers override the agent model. */
export const chatModel = async (
  context: DynamicModelContext,
  model: string
) => {
  if (!isAccountSession(context.session)) {
    const profile = await findSessionProfile(context.session);
    return await profile?.resolveModel?.(context, model);
  }
  const { modelId, metered, storageReady } = await accountPolicy(context);
  let resolved;
  if (metered) {
    // Keep the session ledger out of unmetered agents.
    const { resolveAccountedEveModel } =
      await import("../../../lib/eve/session-model");
    resolved = await resolveAccountedEveModel(modelId, context);
  } else {
    resolved = await resolveConfiguredModel(modelId);
  }
  return {
    ...resolved,
    model: wrapLanguageModel({
      middleware: installedToolAvailabilityMiddleware(
        context.session,
        storageReady
      ),
      model: resolved.model,
    }),
  };
};
