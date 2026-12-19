import { resolveAuxiliaryModel } from "@/lib/eve/model-selection";
import { agentConfig } from "@/lib/agent-config";
import type { ChatCreatedContext } from "@/chatjs/core/chat/contracts";
import { generateTitle } from "@/chatjs/plugins/ai-titles/title-model";

export const suggestTitle = async ({
  message,
  title,
}: ChatCreatedContext): Promise<void> => {
  if (!(await title.isPending())) {
    return;
  }
  const text = await generateTitle(
    { model: await resolveAuxiliaryModel(agentConfig.workflows.title) },
    JSON.stringify(message)
  );
  await title.suggest(text);
};
