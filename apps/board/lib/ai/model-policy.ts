import type { z } from "zod";
import { catalogPolicySchema } from "./gateways/models";

export type ModelSettings = z.input<typeof catalogPolicySchema>;

export const defineModelPolicy = (settings: ModelSettings) =>
  catalogPolicySchema.parse(settings);
