import { TRPCError } from "@trpc/server";
import { createTRPCRouter } from "@/trpc/init";
import { eveMutationProcedure } from "@/trpc/eve-owned-procedure";
import { scheduleCreationEffects } from "@/lib/conversations/creation-effects";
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
      scheduleCreationEffects(ctx.eveOwnerId, input, result.candidates);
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
