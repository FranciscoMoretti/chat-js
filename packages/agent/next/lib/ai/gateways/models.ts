import type {
  ConfigImageModelId,
  ConfigLanguageModelId,
  ConfigVideoModelId,
} from "./registry";
import {
  gatewayCapabilities,
  gatewayModelDefaults,
} from "@/chatjs/providers/gateway-defaults";
import { isNonEmptyString } from "../../is-non-empty-string";
import { z } from "zod";

const languageModelSchema = z.custom<ConfigLanguageModelId>(isNonEmptyString);
const imageModelSchema = z.custom<ConfigImageModelId>(
  (value) => gatewayCapabilities.image && isNonEmptyString(value)
);
const videoModelSchema = z.custom<ConfigVideoModelId>(
  (value) => gatewayCapabilities.video && isNonEmptyString(value)
);
const modelRoles = z
  .object({
    light: languageModelSchema,
    standard: languageModelSchema.optional(),
    advanced: languageModelSchema.optional(),
    frontier: languageModelSchema.optional(),
    guest: languageModelSchema.optional(),
    image: imageModelSchema.optional(),
    video: videoModelSchema.optional(),
  })
  .parse(gatewayModelDefaults.roles);

export { languageModelSchema, imageModelSchema, videoModelSchema, modelRoles };

export const catalogPolicySchema = z.strictObject({
  curatedDefaults: z
    .array(languageModelSchema)
    .readonly()
    .prefault(gatewayModelDefaults.curatedDefaults),
  disabledModels: z
    .array(languageModelSchema)
    .readonly()
    .prefault(gatewayModelDefaults.disabledModels),
  providerOrder: z
    .array(z.string())
    .readonly()
    .prefault(gatewayModelDefaults.providerOrder),
});
