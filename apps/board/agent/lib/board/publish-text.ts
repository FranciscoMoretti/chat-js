import { workerClient } from "../../../lib/board/board-client";
import { agentBoard } from "./vb-tool";
import { createHash } from "node:crypto";

import type { Destination } from "../../../lib/dispatch-wake";

export interface BoardAnswer {
  destination?: Destination;
  noSync?: boolean;
  sessionId: string;
  turnId: string;
  thread: string;
  text: string;
  label?: "Report";
}

const boardPartSize = 9000;
type BoardReply = (
  thread: string,
  message: { id: string; text: string }
) => Promise<unknown>;

export const publishBoardText = async (
  input: BoardAnswer & { reply: BoardReply }
) => {
  const key = createHash("sha256")
    .update(JSON.stringify([input.sessionId, input.turnId]))
    .digest("hex");
  let offset = 0;
  let part = 0;
  while (offset < input.text.length) {
    let end = Math.min(offset + boardPartSize, input.text.length);
    if (
      end < input.text.length &&
      /[\uD800-\uDBFF]/u.test(input.text.charAt(end - 1))
    ) {
      // Keep a Unicode character together at the part boundary.
      end += 1;
    }
    const content = input.text.slice(offset, end);
    const text =
      input.text.length > boardPartSize
        ? `**${input.label ?? "Answer"} · part ${part + 1}**\n\n${content}`
        : content;
    const message = { id: `board-answer-${key}-${part}`, text };
    try {
      // eslint-disable-next-line no-await-in-loop -- Publish each part in order, including retries.
      await input.reply(input.thread, message);
    } catch (error) {
      // A lost HTTP response may follow a successful write. Reuse the exact reply ID and bytes.
      const status =
        error instanceof Error && "status" in error ? error.status : undefined;
      if (!(
        error instanceof TypeError ||
        status === 408 ||
        status === 429 ||
        (typeof status === "number" && status >= 500)
      )) {
        throw error;
      }
      // eslint-disable-next-line no-await-in-loop -- Publish each part in order, including retries.
      await input.reply(input.thread, message);
    }
    offset = end;
    part += 1;
  }
};

export const writeAnswer = async (answer: BoardAnswer) => {
  const { destination } = answer;
  if (destination) {
    // Private workspace delivery requires a database. Service delivery does not.
    const { workspaceReply } =
      await import("../../../lib/workspace/destination");
    await publishBoardText({ ...answer, reply: workspaceReply(destination) });
    return;
  }
  const board = agentBoard(workerClient);
  await publishBoardText({
    ...answer,
    reply: async (thread, message) =>
      await board.reply(thread, {
        ...message,
        ...(answer.noSync === true && { noSync: true }),
      }),
  });
};
