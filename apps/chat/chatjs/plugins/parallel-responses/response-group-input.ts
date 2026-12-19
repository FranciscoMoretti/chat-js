import { z } from "zod";
import { multiModelCreationInput } from "@/lib/conversations/contracts";

// Comparisons support editing and branching. Normalize the group identity
// before persisting its ordered candidate list and recovery hash.
export const eveResponseGroupInput = multiModelCreationInput
  .safeExtend({ forkKind: z.enum(["edit", "comparison"]).optional() })
  .transform((input) => ({
    ...input,
    operationId: input.operationId.toLowerCase(),
  }));
