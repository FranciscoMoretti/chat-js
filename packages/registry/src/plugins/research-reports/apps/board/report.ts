import {
  publishReport,
  reportKey,
} from "@/chatjs/plugins/research-reports/publication";
import type { ReportCall } from "@/chatjs/plugins/research-reports/publication";
import { authenticatedBoardThread } from "@/agent/lib/board/session";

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

export const publishBoardReport = async (
  input: {
    session: Session;
    destination: NonNullable<ReturnType<typeof reportDestination>>;
  } & ReportCall,
  publish: (answer: {
    sessionId: string;
    turnId: string;
    thread: string;
    text: string;
    label: "Report";
  }) => Promise<void>
) =>
  await publishReport(input, {
    access: () =>
      reportDestination(input.session)?.identity === input.destination.identity
        ? "allowed"
        : "rejected",
    send: async (text) => {
      await publish({
        sessionId: input.session.id,
        turnId: reportKey(input.destination.thread, input.callId),
        thread: input.destination.thread,
        text,
        label: "Report",
      });
    },
  });
