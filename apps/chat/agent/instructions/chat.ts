import { isAccountSession } from "../../lib/eve/session-identity";
import { findSessionProfile } from "../lib/chat/session-profile";
import { defineDynamic, defineInstructions } from "eve/instructions";
import { accountPolicy } from "../lib/chat/policy";

export default defineDynamic(async (context) => {
  if (isAccountSession(context.session)) {
    const { instructions } = await accountPolicy(context);
    return defineInstructions({ content: instructions });
  }
  const profile = await findSessionProfile(context.session);
  const content = profile?.instructions;
  return content === undefined ? null : defineInstructions({ content });
});
