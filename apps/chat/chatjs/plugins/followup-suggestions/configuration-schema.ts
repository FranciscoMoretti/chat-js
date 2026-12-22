import { languageModelSchema, modelRoles } from "@/lib/config-models";
import { z } from "zod";

export default z
  .strictObject({
    default: languageModelSchema.default(modelRoles.fast),
    enabled: z.boolean().default(true),
  })
  .prefault({});
