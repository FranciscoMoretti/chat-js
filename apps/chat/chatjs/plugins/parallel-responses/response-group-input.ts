import { z } from "zod";
import {
  conversationFields,
  modelIdentifier,
  validateConversation,
} from "@/lib/eve/contracts";

export const eveResponseGroupInput = z
  .strictObject({
    operationId: z.uuid(),
    modelIds: z.array(modelIdentifier).min(2),
    ...conversationFields,
    forkKind: z.enum(["edit", "comparison"]).optional(),
  })
  .superRefine(validateConversation)
  .transform((input) => ({
    ...input,
    operationId: input.operationId.toLowerCase(),
  }));
