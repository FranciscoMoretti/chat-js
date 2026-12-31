import { currentAccountOwner } from "@/lib/eve/session-identity";
import type { HookContext } from "eve/hooks";
import { publishReport } from "@/chatjs/plugins/research-reports/publication";
import type { ReportCall } from "@/chatjs/plugins/research-reports/publication";
import { sendAccountActivity } from "@/lib/eve/activity";

type Session = Pick<HookContext["session"], "auth" | "id" | "parent">;
export const publishResearchReport = async (
  input: {
    session: Session;
    ownerId: string;
    sessionId: string;
  } & ReportCall
) =>
  await publishReport(input, {
    access: async () => {
      if (
        !input.ownerId ||
        currentAccountOwner(input.session) !== input.ownerId ||
        input.session.id !== input.sessionId
      ) {
        return "rejected";
      }
      const result = await sendAccountActivity(
        input.session,
        "research-reports",
        { callId: input.callId },
        AbortSignal.timeout(10_000)
      );
      if (result === "allowed" || result === "unconfigured") {
        return result;
      }
      return "rejected";
    },
    send: async (markdown) => {
      const result = await sendAccountActivity(
        input.session,
        "research-reports",
        { callId: input.callId, markdown },
        AbortSignal.timeout(10_000)
      );
      if (result !== "accepted") {
        throw new Error("Report publication unavailable.");
      }
    },
  });
