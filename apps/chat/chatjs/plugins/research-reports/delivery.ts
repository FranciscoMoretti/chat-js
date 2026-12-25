import { currentAccountOwner } from "@/lib/eve/session-identity";
import type { HookContext } from "eve/hooks";
import {
  publishReport,
  reportKey,
} from "@/chatjs/plugins/research-reports/publication";
import type { ReportCall } from "@/chatjs/plugins/research-reports/publication";
import { isFileStorageConfigured } from "@/lib/file-storage";
import { eveGeneratedFileUploader } from "@/chatjs/shared/chat/generated-files";

type Session = Pick<HookContext["session"], "auth" | "id" | "parent">;
export const publishResearchReport = async (
  input: {
    session: Session;
    ownerId: string;
    sessionId: string;
  } & ReportCall
) =>
  await publishReport(input, {
    access: () => {
      if (
        !input.ownerId ||
        currentAccountOwner(input.session) !== input.ownerId ||
        input.session.id !== input.sessionId
      ) {
        return "rejected";
      }
      return isFileStorageConfigured() ? "allowed" : "unconfigured";
    },
    send: async (markdown) => {
      const upload = eveGeneratedFileUploader(
        { session: input.session, abortSignal: AbortSignal.timeout(10_000) },
        { idempotencyKey: reportKey(input.sessionId, input.callId) }
      );
      await upload("report.md", markdown, "text/plain");
    },
  });
