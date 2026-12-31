import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import {
  maxReportCharacters,
  reportKey,
} from "@/chatjs/plugins/research-reports/publication";
import { z } from "zod";
import { generatedFileUploader, generatedKey } from "@/lib/eve/published-files";
import { isFileStorageConfigured } from "@/lib/file-storage";
import { researchOutput } from "../schemas";

const publication = z.strictObject({
  callId: z.string().min(1),
  markdown: z
    .string()
    .max(maxReportCharacters)
    .refine((text) => text.trim().length > 0)
    .optional(),
});

export default {
  async onAccountActivity(scope, payload, signal) {
    if (scope.isChild) {
      return "rejected";
    }
    const { callId, markdown } = publication.parse(payload);
    if (!isFileStorageConfigured()) {
      return "unconfigured";
    }
    if (markdown === undefined) {
      return "allowed";
    }
    const upload = generatedFileUploader(
      scope,
      signal ?? AbortSignal.timeout(10_000),
      {
        idempotencyKey: reportKey(scope.sessionId, callId),
      }
    );
    await upload("report.md", markdown, "text/plain");
    return "accepted";
  },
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
