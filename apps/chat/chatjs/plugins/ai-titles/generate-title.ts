import { generateText } from "ai";
import { resolveAuxiliaryModel } from "@/lib/eve/model-selection";
import { agentConfig } from "@/lib/agent-config";
import type { ChatCreatedContext } from "@/chatjs/core/chat/contracts";

const TITLE_GENERATION_TIMEOUT_MS = 15_000;

export const suggestTitle = async ({
  message,
  title,
}: ChatCreatedContext): Promise<void> => {
  if (!(await title.isPending())) {
    return;
  }
  const { text } = await generateText({
    abortSignal: AbortSignal.timeout(TITLE_GENERATION_TIMEOUT_MS),
    instructions: `Generate a concise title for a chat conversation based on the user's first message.

Rules (strictly follow all):
- Maximum 40 characters — hard limit, never exceed this
- 3-6 words is ideal
- No quotes, colons, or punctuation at the end
- No filler words like "How to" or "Question about"
- Use title case
- Return ONLY the title, nothing else`,
    maxRetries: 0,
    model: await resolveAuxiliaryModel(agentConfig.workflows.title),
    prompt: JSON.stringify(message),
  });
  await title.suggest(text);
};
