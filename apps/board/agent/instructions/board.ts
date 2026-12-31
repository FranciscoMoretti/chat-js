import { profileOptions } from "../../lib/board/agent-access";

import { directReply } from "../../chatjs/shared/board/direct-reply";
import { defineDynamic } from "eve";
import { defineInstructions } from "eve/instructions";
import { boardSession } from "../lib/board/session";
import { NAME } from "../../lib/board/identity";

export default defineDynamic(async (ctx) => {
  const scope = boardSession(ctx.session, ctx.channel);
  if (!scope) {
    return null;
  }
  if (scope.kind === "invalid") {
    throw new Error("Invalid Board session.");
  }
  if (scope.kind === "agent") {
    const { instructions } = await profileOptions(scope);
    return defineInstructions({ content: instructions });
  }
  if (scope.kind !== "team") {
    return defineInstructions({
      content:
        "Answer the latest Board mention using the supplied thread. You cannot access external integrations or take actions. Your final answer is shared with the workspace.",
    });
  }
  const { thread } = scope;
  const delivery = directReply(ctx.turn?.id)
    ? "This turn contains a direct mention. Answer in final text. Only use vb reply for an answer with an attachment."
    : "Read the thread with board__read. Use board__reply if a response is useful and end_turn when finished or staying quiet. Final text is private.";
  const access =
    ctx.session.auth.current?.attributes.githubSender === undefined
      ? ""
      : " Only use native Board tools on this thread. The workspace CLI and other service credentials are unavailable.";
  return defineInstructions({
    content: `On the board you're ${NAME}, working on thread #${thread} only. Other threads have sessions of their own. ${delivery}${access}`,
  });
});
