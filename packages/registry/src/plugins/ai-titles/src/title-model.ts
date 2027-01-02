import { generateText } from "ai";
import { modelRoles } from "@/lib/ai/gateways/models";
import type { SessionModel } from "@/chatjs/core/session/contracts";

export const titleModel = modelRoles.light;

const TITLE_GENERATION_TIMEOUT_MS = 15_000;
const surroundingQuotes = /^[\s"'“”‘’]+|[\s"'“”‘’]+$/gu;

export const generateTitle = async (
  {
    model,
    modelOptions,
  }: Pick<SessionModel, "model"> & Partial<Pick<SessionModel, "modelOptions">>,
  prompt: string
) => {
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
    model,
    ...modelOptions,
    prompt,
  });
  return text.replaceAll(surroundingQuotes, "").replaceAll(/\s+/gu, " ").trim();
};
