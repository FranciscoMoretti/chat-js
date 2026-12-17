import { defineTool } from "eve/tools";
import { factoryClient } from "../../lib/board/board-client.ts";
import { boardReplyState, directReply, replyAfterAttachment, sendDirectAttachment } from "../lib/direct-reply";
import { authenticatedBoardThread } from "../lib/board";
import { agentBoard, directTurnRefusals, inputSchema, runVb } from "../lib/vb-tool.ts";

// The agent's vb tool: vb's board commands, from the function on the factory's own board handle,
// in one request each. There's no `vb` in the sandbox.

export default defineTool({
  description: `vb, the board's CLI, without the sandbox: runs one vb command (read, reply, react, label, typing, download, schedule, …) against the board and returns what vb prints. args are vb's arguments; ["help"] lists them all. --attach reads and download writes the sandbox's files.`,
  inputSchema,
  execute: async (input, ctx) => {
    const thread = authenticatedBoardThread(ctx.session);
    if (!thread) return "Board access requires an authenticated Board thread.";
    const turn = ctx.session.turn.id;
    const mode = directReply(turn);
    const args = input.args;
    // For an explicitly attached answer, accept the documented command form only.
    const attachment = mode && !mode.attached && args.length >= 5 && args.length % 2 === 1 && args[0] === "reply" && args[1] === mode.thread &&
      !!args[2] && !args[2].startsWith("-") && args.slice(3).every((arg, index) => index % 2 === 0 ? arg === "--attach" : !!arg && !arg.startsWith("-"));
    const board = agentBoard(factoryClient);
    const run = (argv: string[], refuse?: string[]) =>
      runVb(board, argv, () => ctx.getSandbox(), thread, refuse);
    if (attachment) {
      return await sendDirectAttachment({
        sessionId: ctx.session.id,
        delivery: mode,
        posted: key => board.posted(key),
        send: key => run([...args, "--idempotency-key", key]),
        record: () => boardReplyState.update(previous => replyAfterAttachment(previous, mode)),
      });
    }
    return (await run(args, mode ? directTurnRefusals(args) : undefined)).text;
  },
});
