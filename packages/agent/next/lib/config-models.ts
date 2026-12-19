import type {
  GatewayImageModelIdMap,
  GatewayModelIdMap,
  GatewayType,
  GatewayVideoModelIdMap,
} from "./ai/gateways/registry";
import {
  gatewayCapabilities,
  gatewayModelDefaults,
} from "@/chatjs/providers/gateway-defaults";
import { isNonEmptyString } from "./is-non-empty-string";
import { z } from "zod";

const languageModelSchema =
  z.custom<GatewayModelIdMap[GatewayType]>(isNonEmptyString);
const imageModelSchema = z.custom<GatewayImageModelIdMap[GatewayType]>(
  (value) => gatewayCapabilities.image && isNonEmptyString(value)
);
const videoModelSchema = z.custom<GatewayVideoModelIdMap[GatewayType]>(
  (value) => gatewayCapabilities.video && isNonEmptyString(value)
);
const { roles } = gatewayModelDefaults;
const fast = languageModelSchema.parse(roles.fast);
const modelRoles = {
  guest: "guest" in roles ? languageModelSchema.parse(roles.guest) : fast,
  fast,
  balanced: languageModelSchema.parse(roles.balanced),
  smart: languageModelSchema.parse(roles.smart),
  image: "image" in roles ? imageModelSchema.parse(roles.image) : undefined,
  video: "video" in roles ? videoModelSchema.parse(roles.video) : undefined,
};
export { languageModelSchema, imageModelSchema, videoModelSchema, modelRoles };
