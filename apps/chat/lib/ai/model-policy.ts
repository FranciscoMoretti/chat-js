import { z } from "zod";
import { catalogPolicySchema } from "./gateways/models";

// Conversation selections can include new catalog IDs and reasoning variants.
const selectionId = z.string().trim().min(1);
const conversationPolicySchema = catalogPolicySchema.extend({
  model: selectionId.optional(),
  modelIds: z.array(selectionId).optional(),
});

export type ModelSettings = z.input<typeof conversationPolicySchema>;

export const defineModelPolicy = (settings: ModelSettings) =>
  conversationPolicySchema.parse(settings);
