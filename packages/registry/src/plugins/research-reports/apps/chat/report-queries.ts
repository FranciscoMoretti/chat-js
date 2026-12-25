import { reportKey } from "@/chatjs/plugins/research-reports/publication";
import { getOwnedBranchSession } from "@/lib/db/owned-branches";
import { generatedFileMetadata } from "@/chatjs/shared/chat/generated-files";
import { createFileUrl } from "@/lib/file-url";

export const getPublishedReport = async (
  ownerId: string,
  input: { readonly branchId: string; readonly callId: string }
) => {
  const sessionId = await getOwnedBranchSession(ownerId, input.branchId);
  if (sessionId === null) {
    return null;
  }
  try {
    const file = await generatedFileMetadata(
      ownerId,
      input.branchId,
      reportKey(sessionId, input.callId)
    );
    return {
      ...file,
      mediaType: "text/plain",
      name: "report.md",
      url: createFileUrl(file.fileId),
    };
  } catch {
    return null;
  }
};
