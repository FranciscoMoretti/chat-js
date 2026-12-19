import { defineDynamic } from "eve";
import { defineTool } from "eve/tools";
import { noReply } from "eve/tools/no_reply";
import { z } from "zod";
import { directReply } from "../lib/direct-reply";

const endTurn = defineTool({
  ...noReply,
  description: `End your turn now, without writing a final message. In a background turn, people in the thread see only what you post with the vb tool (vb reply, vb react, vb label). So reply with vb first, then call this as your last step instead of writing a closing summary: right after the vb reply that finishes the work, or when a new message isn't for you and you're staying quiet. Call it alone, not alongside other tools in the same step.`,
  inputSchema: z.object({}),
  execute: () => "Turn ended.",
});

export default defineDynamic((ctx) => {
  const mode = directReply(ctx.turn?.id);
  return mode && !mode.attached ? null : endTurn;
});
