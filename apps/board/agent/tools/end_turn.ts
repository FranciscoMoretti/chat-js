import { authenticatedBoardThread } from "../lib/board/session";
import { defineDynamic } from "eve";
import { defineTool } from "eve/tools";
import { noReply } from "eve/tools/no_reply";
import { z } from "zod";
import { directReply } from "../../chatjs/shared/board/direct-reply";

const endTurn = defineTool({
  ...noReply,
  description: `End your turn now, without writing a final message. In a background turn, people in the thread see only what you post to Board. So reply with board__reply first, then call this as your last step instead of writing a closing summary: right after the reply that finishes the work, or when a new message isn't for you and you're staying quiet. Call it alone, not alongside other tools in the same step.`,
  inputSchema: z.object({}),
  execute: () => "Turn ended.",
});

export default defineDynamic((ctx) => {
  if (authenticatedBoardThread(ctx.session) === undefined) {
    return null;
  }
  const mode = directReply(ctx.turn?.id);
  return mode && !mode.attached ? null : endTurn;
});
