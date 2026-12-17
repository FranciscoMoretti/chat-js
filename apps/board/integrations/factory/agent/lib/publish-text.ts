import { createHash } from "node:crypto";

export type BoardAnswer = { sessionId: string; turnId: string; thread: string; text: string; label?: "Report" };

const boardPartSize = 9_000;
type BoardReply = (thread: string, message: { id: string; text: string }) => Promise<unknown>;

export async function publishBoardText(input: BoardAnswer & { reply: BoardReply }) {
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
      end++;
    }
    const content = input.text.slice(offset, end);
    const text =
      input.text.length > boardPartSize
        ? `**${input.label ?? "Answer"} · part ${part + 1}**\n\n${content}`
        : content;
    const message = { id: `board-answer-${key}-${part}`, text };
    try {
      await input.reply(input.thread, message);
    } catch (error) {
      // A lost HTTP response may follow a successful write. Reuse the exact reply ID and bytes.
      const status =
        error instanceof Error && "status" in error ? error.status : undefined;
      if (
        !(
          error instanceof TypeError ||
          status === 408 ||
          status === 429 ||
          (typeof status === "number" && status >= 500)
        )
      ) {
        throw error;
      }
      await input.reply(input.thread, message);
    }
    offset = end;
    part++;
  }
}

export async function writeAnswer(answer: BoardAnswer) {
  const { factoryClient } = await import("../../lib/board/board-client");
  const { agentBoard } = await import("./vb-tool");
  const board = agentBoard(factoryClient);
  await publishBoardText({ ...answer, reply: (thread, message) => board.reply(thread, message) });
}
