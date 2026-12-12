import { toolConfig } from "@/integrations/tools/configuration";
import type {
  GatewayModelIdMap,
  GatewayType,
} from "@/lib/ai/gateways/registry";

import {
  gatewayModelDefaults,
  gatewayType,
} from "@/chatjs/providers/gateway-defaults";
import { isNonEmptyString } from "./is-non-empty-string";

import { z } from "zod";

// =====================================================
// AI config — discriminated union keyed on gateway
// =====================================================

const gatewayModelId = <Gateway extends GatewayType>(): z.ZodCustom<
  GatewayModelIdMap[Gateway],
  GatewayModelIdMap[Gateway]
> => z.custom<GatewayModelIdMap[Gateway]>(isNonEmptyString);

const aiToolsSchema = z.strictObject(toolConfig).prefault({});

type AiSchema<Gateway extends GatewayType> = z.ZodObject<{
  curatedDefaults: z.ZodArray<
    z.ZodCustom<GatewayModelIdMap[Gateway], GatewayModelIdMap[Gateway]>
  >;
  disabledModels: z.ZodArray<
    z.ZodCustom<GatewayModelIdMap[Gateway], GatewayModelIdMap[Gateway]>
  >;
  gateway: z.ZodLiteral<Gateway>;
  providerOrder: z.ZodArray<z.ZodString>;
  tools: typeof aiToolsSchema;
  workflows: z.ZodObject<{
    chat: z.ZodCustom<GatewayModelIdMap[Gateway], GatewayModelIdMap[Gateway]>;
    chatImageCompatible: z.ZodCustom<
      GatewayModelIdMap[Gateway],
      GatewayModelIdMap[Gateway]
    >;
    pdf: z.ZodCustom<GatewayModelIdMap[Gateway], GatewayModelIdMap[Gateway]>;
    title: z.ZodCustom<GatewayModelIdMap[Gateway], GatewayModelIdMap[Gateway]>;
  }>;
}>;

const createAiSchema = <Gateway extends GatewayType>(
  gateway: Gateway
): AiSchema<Gateway> =>
  z.object({
    curatedDefaults: z
      .array(gatewayModelId<Gateway>())
      .describe("Recommended models shown first in the chat catalog"),
    disabledModels: z
      .array(gatewayModelId<Gateway>())
      .describe("Models to hide from all users"),
    gateway: z.literal(gateway),
    providerOrder: z
      .array(z.string())
      .describe("Provider sort order in model selector"),
    tools: aiToolsSchema,
    workflows: z
      .object({
        chat: gatewayModelId<Gateway>(),
        chatImageCompatible: gatewayModelId<Gateway>(),
        pdf: gatewayModelId<Gateway>(),
        title: gatewayModelId<Gateway>(),
      })
      .describe("Default model for shared app workflows"),
  });

const installedGatewaySchema = createAiSchema(gatewayType);

const aiConfigSchema = installedGatewaySchema.prefault({
  gateway: gatewayType,
  ...gatewayModelDefaults,
});

// Model IDs come from the installed gateway.
type AiShape = z.input<typeof installedGatewaySchema>;
type AiToolsInput = z.input<typeof aiToolsSchema>;

// Only gateway is required; everything else is an override on top of GATEWAY_MODEL_DEFAULTS
interface AiInputFor<Gateway extends GatewayType> {
  gateway: Gateway;
  providerOrder?: AiShape["providerOrder"];
  disabledModels?: GatewayModelIdMap[Gateway][];
  curatedDefaults?: GatewayModelIdMap[Gateway][];
  workflows?: Partial<{
    [Workflow in keyof AiShape["workflows"]]: GatewayModelIdMap[Gateway];
  }>;
  tools?: AiToolsInput;
}

// Configuration readers consume data, including readonly nested arrays. Open
// SDK string intersections accept every string; keep curated literal unions
// narrow while reading those open fields as strings. defineConfig retains the
// original provider types and autocomplete contract.
type ReadonlyConfigData<Value> = Value extends string
  ? string extends Value
    ? string
    : Value
  : Value extends readonly (infer Item)[]
    ? readonly ReadonlyConfigData<Item>[]
    : Value extends object
      ? { readonly [Key in keyof Value]: ReadonlyConfigData<Value[Key]> }
      : Value;

// The agent reads only the AI section. Web settings are validated by the app.
type AiInput = AiInputFor<GatewayType>;
const withModelDefaults = (ai: ReadonlyConfigData<AiInput> | undefined) => ({
  ...gatewayModelDefaults,
  ...ai,
  gateway: ai?.gateway ?? gatewayType,
  workflows: { ...gatewayModelDefaults.workflows, ...ai?.workflows },
});
export const applyDefaults = (input: {
  readonly ai?: ReadonlyConfigData<AiInput>;
}) => ({
  ai: aiConfigSchema.parse(withModelDefaults(input.ai)),
});
export { aiConfigSchema };
export type { AiInput, AiToolsInput };
