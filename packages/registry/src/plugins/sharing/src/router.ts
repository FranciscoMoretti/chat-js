import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "@/trpc/init";
import {
  getBranchVisibility,
  setBranchVisibility,
} from "@/lib/db/branch-visibility";

const sharingProcedures = {
  get: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const row = await getBranchVisibility(ctx.user.id, input.id);
      if (row === undefined) {
        throw new TRPCError({ code: "NOT_FOUND" });
      }
      return row;
    }),
  setVisibility: protectedProcedure
    .input(
      z.object({ id: z.uuid(), visibility: z.enum(["private", "public"]) })
    )
    .mutation(async ({ ctx, input }) => {
      const row = await setBranchVisibility(
        ctx.user.id,
        input.id,
        input.visibility
      );
      if (row === undefined) {
        throw new TRPCError({ code: "NOT_FOUND" });
      }
      return row;
    }),
};

export const router = createTRPCRouter({ sharing: sharingProcedures });
