import { z } from "zod";
import { agentReasoningLevels } from "../../../packages/registry/agent-configuration";
import {
  eveCompositionIssue,
  eveItemIdSchema,
} from "../../../packages/registry/eve-catalog";
import registryItem from "../public/create/factory/factory-agent.json";

const capabilitySchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  default: z.boolean(),
});

const preset = z
  .object({
    model: z.string(),
    runtime: z.string(),
    capabilities: z.array(capabilitySchema),
    bundled: z.array(capabilitySchema.omit({ default: true })),
    unavailable: z.record(z.string(), z.string()),
  })
  .parse(JSON.parse(registryItem.files[0].content));

export const factoryCapabilities = preset.capabilities;
export const factoryEveVersion = preset.runtime;
export const factoryRequiredCapabilities = preset.bundled;
export const defaultFactoryModel = preset.model;

export const factoryCapabilityIssue = (id: string): string | undefined => {
  if (factoryRequiredCapabilities.some((item) => item.id === id)) {
    return "Included by Factory.";
  }
  return (
    (Object.hasOwn(preset.unavailable, id)
      ? preset.unavailable[id]
      : undefined) ?? eveCompositionIssue(id)
  );
};

const draftSchema = z.object({
  model: z.string().max(200).optional(),
  reasoning: z.enum(agentReasoningLevels),
  capabilities: z
    .array(
      z.string().refine((id) => {
        const fromCatalog =
          id.startsWith("@chatjs/") ||
          id.startsWith("@skills/") ||
          (!id.includes(":") && !id.startsWith("@"));
        return fromCatalog && eveItemIdSchema.safeParse(id).success;
      })
    )
    .transform((ids) =>
      [...new Set(ids)].filter((id) => factoryCapabilityIssue(id) === undefined)
    ),
});

export type FactoryAgentDraft = z.infer<typeof draftSchema>;

export const defaultFactoryAgent: FactoryAgentDraft = {
  reasoning: "provider-default",
  capabilities: factoryCapabilities
    .filter((capability) => capability.default)
    .map(({ id }) => id),
};

export const readFactoryAgent = (query: string | null): FactoryAgentDraft => {
  if (query === null) {
    return defaultFactoryAgent;
  }
  try {
    return draftSchema.parse(JSON.parse(query));
  } catch {
    return defaultFactoryAgent;
  }
};

export const validFactoryModel = (model: string): boolean =>
  /^[^\s\p{Cc}]{1,200}$/u.test(model.trim());

export const encodeFactoryAgent = (
  agent: Readonly<FactoryAgentDraft>
): string | null => {
  const value = JSON.stringify(draftSchema.parse(agent));
  return value === JSON.stringify(defaultFactoryAgent) ? null : value;
};
