import { agentBoard } from "../../lib/board/agent-profile";
import { defineDynamic } from "eve";
import { defineTool } from "eve/tools";
import { workerClient } from "../../lib/board/board-client.ts";
import {
  boardReplyState,
  directReply,
} from "../../chatjs/shared/board/direct-reply";
import {
  replyAfterAttachment,
  sendDirectAttachment,
} from "../lib/board/direct-reply";
import { authenticatedBoardThread } from "../lib/board/session";
import {
  directTurnRefusals,
  inputSchema,
  runVb,
} from "../lib/board/vb-tool.ts";

// Run each command through the authenticated Board client outside the sandbox.
const vb = defineTool({
  description: `vb, the board's CLI, without the sandbox: runs one vb command (read, reply, react, label, typing, download, schedule, …) against the board and returns what vb prints. args are vb's arguments; ["help"] lists them all. --attach reads and download writes the sandbox's files.`,
  inputSchema,
  execute: async (input, ctx) => {
    const thread = authenticatedBoardThread(ctx.session);
    if (thread === undefined) {
      return "Board access requires an authenticated Board thread.";
    }
    if (ctx.session.auth.current?.attributes.githubSender !== undefined) {
      return "Use the native Board tools for this GitHub thread.";
    }
    const turn = ctx.session.turn.id;
    const mode = directReply(turn);
    const { args } = input;
    // For an explicitly attached answer, accept the documented command form only.
    const attachment =
      mode &&
      !mode.attached &&
      args.length >= 5 &&
      args.length % 2 === 1 &&
      args[0] === "reply" &&
      args[1] === mode.thread &&
      !!args[2] &&
      !args[2].startsWith("-") &&
      args
        .slice(3)
        .every((arg, index) =>
          index % 2 === 0 ? arg === "--attach" : !!arg && !arg.startsWith("-")
        );
    const board = agentBoard(workerClient);
    const run = async (argv: string[], refuse?: string[]) =>
      await runVb(
        board,
        argv,
        async () => await ctx.getSandbox(),
        thread,
        refuse
      );
    if (attachment === true) {
      return await sendDirectAttachment({
        sessionId: ctx.session.id,
        delivery: mode,
        posted: async (key) => await board.posted(key),
        send: async (key) => await run([...args, "--idempotency-key", key]),
        record: () => {
          boardReplyState.update((previous) =>
            replyAfterAttachment(previous, mode)
          );
        },
      });
    }
    const result = await run(args, mode ? directTurnRefusals(args) : undefined);
    return result.text;
  },
});

export default defineDynamic((ctx) =>
  authenticatedBoardThread(ctx.session) === undefined ||
  ctx.session.auth.current?.attributes.githubSender !== undefined
    ? null
    : vb
);
