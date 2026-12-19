import { z } from "zod";
import { authenticatedBoardThread } from "./board";

type Session = Parameters<typeof authenticatedBoardThread>[0] & { id: string };
export const reportDestination = (
  session: Session
): { thread: string; identity: string } | undefined => {
  const thread = authenticatedBoardThread(session);
  const auth = session.auth.current;
  if (thread === undefined || thread === "" || !auth) {
    return undefined;
  }
  return {
    thread,
    identity: JSON.stringify([
      session.id,
      auth.authenticator,
      auth.principalType,
      auth.principalId,
      thread,
    ]),
  };
};

const report = z.object({
  kind: z.literal("chatjs.tool-result"),
  version: z.literal(1),
  status: z.literal("success"),
  output: z.object({
    format: z.literal("report"),
    mediaType: z.literal("text/markdown"),
    title: z.string(),
    callId: z.string().min(1),
    path: z.string(),
  }),
});

export const boardReport = async (input: {
  session: Session;
  destination: NonNullable<ReturnType<typeof reportDestination>>;
  callId: string;
  outcome: string;
  output: unknown;
  getSandbox: () => PromiseLike<{
    resolvePath: (path: string) => string;
    readTextFile: (input: { path: string }) => PromiseLike<string | null>;
  }>;
}): Promise<
  | {
      sessionId: string;
      turnId: string;
      thread: string;
      text: string;
      label: "Report";
    }
  | undefined
> => {
  if (
    input.outcome !== "completed" ||
    reportDestination(input.session)?.identity !== input.destination.identity
  ) {
    return undefined;
  }
  const result = report.safeParse(input.output);
  if (!result.success) {
    return undefined;
  }
  const { output } = result.data;
  if (output.callId !== input.callId) {
    throw new Error("Report call mismatch.");
  }
  const sandbox = await input.getSandbox();
  const path = sandbox.resolvePath(
    `reports/run-${encodeURIComponent(input.callId)}/report.md`
  );
  if (path !== output.path) {
    throw new Error("Report outside the call workspace.");
  }
  const text = await sandbox.readTextFile({ path });
  if (text === null || !text.trim()) {
    throw new Error("Missing report in the session sandbox.");
  }
  if (text.length > 72_000) {
    throw new Error("Report exceeds the Board limit of 72,000 characters.");
  }
  return {
    sessionId: input.session.id,
    turnId: JSON.stringify(["report", input.destination.thread, input.callId]),
    thread: input.destination.thread,
    text,
    label: "Report" as const,
  };
};
