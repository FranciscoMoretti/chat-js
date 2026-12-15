import { TRPCError } from "@trpc/server";
import { createTRPCRouter } from "@/trpc/init";
import { eveMutationProcedure } from "@/trpc/eve-owned-procedure";
import { scheduleRootCreation } from "@/lib/chat-after-create";
import { createEveResponseGroup } from "./response-group";
import { eveResponseGroupInput } from "./response-group-input";
import { eveResponseGroupResult } from "./response-group-contracts";

const submit = eveMutationProcedure
  .input(eveResponseGroupInput)
  .mutation(async ({ ctx, input }) => {
    try {
      const result = eveResponseGroupResult.parse(
        await createEveResponseGroup(ctx.eveOwnerId, input)
      );
      const bound = result.candidates.find(
        (candidate) => candidate.state === "bound"
      );
      if (!input.fork && bound) {
        scheduleRootCreation({
          ownerId: ctx.eveOwnerId,
          branchId: bound.branchId,
          message: input.message,
        });
      }
      return result;
    } catch {
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "Response group is unavailable or unresolved. Retain the original request before retrying.",
      });
    }
  });

export const router = createTRPCRouter({ parallelResponses: { submit } });
