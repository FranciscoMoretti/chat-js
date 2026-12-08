import { z } from "zod";
import { boardPartSize, publishBoardText, type BoardReply } from "./publish-text";

// Consume the established v1 output from the optional native registry item.
// Both current and previous v1 producers use the same format and sandbox path.
const reportReceipt = z.object({
  kind: z.literal("chatjs.tool-result"),
  version: z.literal(1),
  status: z.literal("success"),
  output: z.discriminatedUnion("format", [
    z.object({ format: z.literal("report"), path: z.string() }),
    z.object({ format: z.literal("clarifying_questions") }),
    z.object({ format: z.literal("progress") }),
  ]),
});

export async function publishBoardResearch(input: {
  output: unknown;
  sessionId: string;
  callId: string;
  thread: string;
  getSandbox: () => Promise<{
    resolvePath: (path: string) => string;
    readTextFile: (input: { path: string }) => PromiseLike<string | null>;
  }>;
  reply: BoardReply;
}) {
  const { output } = reportReceipt.parse(input.output);
  if (output.format !== "report") {
    return;
  }
  const sandbox = await input.getSandbox();
  const path = sandbox.resolvePath(
    `research/run-${encodeURIComponent(input.callId)}/report.md`
  );
  if (output.path !== path) {
    throw new Error("Unexpected Deep Research report path.");
  }
  const report = await sandbox.readTextFile({ path });
  if (!report?.trim()) {
    throw new Error(
      "The Deep Research report is missing from the session sandbox."
    );
  }
  // Reject oversized reports before posting the first part. Board accepts 10k characters per message.
  if (report.length > 8 * boardPartSize) {
    throw new Error(
      "The report exceeds the Board publication limit of 72,000 characters."
    );
  }
  await publishBoardText({ ...input, id: input.callId, prefix: "deep-research", label: "Research report", text: report });
}
