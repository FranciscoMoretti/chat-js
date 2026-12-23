import { directReply } from "../lib/direct-reply";
import { defineDynamic } from "eve";
import { defineInstructions } from "eve/instructions";
import { authenticatedBoardThread, privateDestination } from "../lib/board";
import { NAME } from "../../lib/board/identity";

export default defineDynamic((ctx) => {
  if (privateDestination(ctx.session)) {
    return defineInstructions({
      content:
        "Answer the latest Board mention using the supplied thread. You cannot access external integrations or take actions. Your final answer is shared with the workspace.",
    });
  }
  const thread = authenticatedBoardThread(ctx.session);
  if (thread === undefined || thread === "") {
    return null;
  }
  const delivery = directReply(ctx.turn?.id)
    ? "This turn contains a direct mention. Answer in final text. Only use vb reply for an answer with an attachment."
    : "Read the thread with vb. Use vb reply if a response is useful and end_turn when finished or staying quiet. Final text is private.";
  return defineInstructions({
    content: `On the board you're ${NAME}, working on thread #${thread} only. Other threads have sessions of their own. ${delivery}`,
  });
});
