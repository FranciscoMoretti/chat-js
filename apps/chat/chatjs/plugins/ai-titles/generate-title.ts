import type { ChatCreatedContext } from "@/chatjs/core/chat/contracts";
import { generateTitle } from "@/chatjs/plugins/ai-titles/title-model";

export const suggestTitle = async ({
  message,
  title,
}: Pick<ChatCreatedContext, "message" | "title">): Promise<void> => {
  if (!(await title.isPending())) {
    return;
  }
  const text = await generateTitle(
    { model: await title.resolveModel() },
    JSON.stringify(message)
  );
  await title.suggest(text);
};
