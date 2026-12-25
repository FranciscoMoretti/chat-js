import { isAccountSession } from "../../lib/eve/session-identity";
import { findSessionProfile } from "../../lib/eve/session-profile";
import { defineDynamic, defineInstructions } from "eve/instructions";
import { systemPrompt } from "../../lib/ai/prompts";

export default defineDynamic(async (context) => {
  if (isAccountSession(context.session)) {
    return defineInstructions({ content: systemPrompt() });
  }
  const profile = await findSessionProfile(context.session);
  const content = profile?.instructions;
  return content === undefined ? null : defineInstructions({ content });
});
