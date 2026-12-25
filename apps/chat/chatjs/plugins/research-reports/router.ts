import { z } from "zod";
import { createTRPCRouter } from "@/trpc/init";
import { eveOwnedProcedure } from "@/trpc/eve-owned-procedure";
import { getPublishedReport } from "./report-queries";

export default createTRPCRouter({
  researchReports: {
    get: eveOwnedProcedure
      .input(
        z.object({ branchId: z.uuid(), callId: z.string().min(1).max(512) })
      )
      .query(
        async ({ ctx, input }) =>
          await getPublishedReport(ctx.eveOwnerId, input)
      ),
  },
});
