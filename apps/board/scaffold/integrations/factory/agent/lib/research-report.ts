import { createHash } from "node:crypto";
import { z } from "zod";

type Identity = {
  attributes: Readonly<Record<string, string | readonly string[]>>;
  authenticator: string;
  principalId: string;
  principalType: string;
};

export function researchThread(session: {
  parent?: unknown;
  auth: { current: Identity | null; initiator: Identity | null };
}): string | undefined {
  const { current, initiator } = session.auth;
  if (
    session.parent ||
    !current ||
    !initiator ||
    current.principalId !== initiator.principalId ||
    current.authenticator !== initiator.authenticator ||
    current.principalType !== initiator.principalType
  ) {
    return;
  }
  const local =
    current.authenticator === "factory-board" &&
    current.principalType === "service";
  const hosted =
    current.authenticator === "oidc" && current.principalType === "runtime";
  const thread = current.attributes.boardThread;
  if (
    (local || hosted) &&
    typeof thread === "string" &&
    thread &&
    (initiator.attributes.boardThread === undefined ||
      initiator.attributes.boardThread === thread)
  ) {
    return thread;
  }
}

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

const partSize = 9_000;

export async function publishBoardResearch(input: {
  output: unknown;
  sessionId: string;
  callId: string;
  thread: string;
  getSandbox: () => Promise<{
    resolvePath: (path: string) => string;
    readTextFile: (input: { path: string }) => PromiseLike<string | null>;
  }>;
  reply: (
    thread: string,
    message: { id: string; text: string }
  ) => Promise<unknown>;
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
  if (report.length > 8 * partSize) {
    throw new Error(
      "The report exceeds the Board publication limit of 72,000 characters."
    );
  }
  const key = createHash("sha256")
    .update(JSON.stringify([input.sessionId, input.callId]))
    .digest("hex");
  let offset = 0;
  let part = 0;
  while (offset < report.length) {
    let end = Math.min(offset + partSize, report.length);
    if (
      end < report.length &&
      /[\uD800-\uDBFF]/u.test(report.charAt(end - 1))
    ) {
      // Keep the surrogate pair together and fit even a 72k report into eight replies.
      end++;
    }
    const content = report.slice(offset, end);
    const text =
      report.length > partSize
        ? `**Research report · part ${part + 1}**\n\n${content}`
        : content;
    const message = { id: `deep-research-${key}-${part}`, text };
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
