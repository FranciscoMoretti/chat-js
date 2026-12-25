import { reportKey } from "@/chatjs/plugins/research-reports/publication";
import { z } from "zod";
import { createTRPCRouter } from "@/trpc/init";
import { eveOwnedProcedure } from "@/trpc/eve-owned-procedure";
import { getOwnedBranchSession } from "@/lib/db/owned-branches";
import { generatedFileMetadata } from "@/chatjs/shared/chat/generated-files";
import { createFileUrl } from "@/lib/file-url";

export default createTRPCRouter({
  researchReports: {
    get: eveOwnedProcedure
      .input(
        z.object({ branchId: z.uuid(), callId: z.string().min(1).max(512) })
      )
      .query(async ({ ctx, input }) => {
        const sessionId = await getOwnedBranchSession(
          ctx.eveOwnerId,
          input.branchId
        );
        if (sessionId === null) {
          return null;
        }
        try {
          const file = await generatedFileMetadata(
            ctx.eveOwnerId,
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
      }),
  },
});
