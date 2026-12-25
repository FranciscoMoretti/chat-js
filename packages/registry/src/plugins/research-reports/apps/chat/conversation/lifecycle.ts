import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { reportKey } from "@/chatjs/plugins/research-reports/publication";
import { generatedKey } from "@/chatjs/shared/chat/generated-key";
import { researchOutput } from "../schemas";

export default {
  publishedToolFile({
    branchId,
    sessionId,
    name,
    callId,
    output,
  }): string | undefined {
    if (name !== "deepResearch") {
      return undefined;
    }
    const result = researchOutput.safeParse(output);
    if (!result.success || result.data.format !== "report") {
      return undefined;
    }
    // Native imports assign new call IDs. Chat rechecks the copied key.
    return (
      result.data.publishedFile?.fileId ??
      (result.data.callId === callId
        ? generatedKey(branchId, reportKey(sessionId, callId))
        : undefined)
    );
  },
} satisfies ChatServerIntegration;
