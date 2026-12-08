import { createHash } from "node:crypto";

export const boardPartSize = 9_000;
export type BoardReply = (thread: string, message: { id: string; text: string }) => Promise<unknown>;

export async function publishBoardText(input: {
  sessionId: string;
  id: string;
  prefix: string;
  label: string;
  thread: string;
  text: string;
  reply: BoardReply;
}) {
  const key = createHash("sha256")
    .update(JSON.stringify([input.sessionId, input.id]))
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
        ? `**${input.label} · part ${part + 1}**\n\n${content}`
        : content;
    const message = { id: `${input.prefix}-${key}-${part}`, text };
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
