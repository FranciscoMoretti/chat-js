import { z } from "zod";
import { projectChannelIds } from "../../../packages/registry/project-channels";
import { agentReasoningLevels } from "../../../packages/registry/agent-configuration";
import {
  eveCompositionIssue,
  eveItemIdSchema,
} from "../../../packages/registry/eve-catalog";
import agentPreset from "../../board/agent-preset.json";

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
  .parse(agentPreset);

export const factoryCapabilities = preset.capabilities;
export const factoryEveVersion = preset.runtime;
export const factoryRequiredCapabilities = preset.bundled;
export const defaultFactoryModel = preset.model;

export const isBundledFactoryItem = (id: string): boolean =>
  factoryRequiredCapabilities.some((item) => item.id === id);

export const factoryCapabilityIssue = (id: string): string | undefined => {
  if (isBundledFactoryItem(id)) {
    return "Included by Factory.";
  }
  return (
    (Object.hasOwn(preset.unavailable, id)
      ? preset.unavailable[id]
      : undefined) ?? eveCompositionIssue(id)
  );
};

const factoryItemSchema = z
  .string()
  .refine((id) => eveItemIdSchema.safeParse(id).success)
  .refine(
    (id) =>
      id.startsWith("@chatjs/") ||
      id.startsWith("@skills/") ||
      (!id.includes(":") && !id.startsWith("@"))
  );

export const supportsFactoryItem = (id: string): boolean =>
  factoryItemSchema.safeParse(id).success &&
  factoryCapabilityIssue(id) === undefined;

const draftSchema = z.object({
  model: z.string().max(200).optional(),
  reasoning: z.enum(agentReasoningLevels),
  capabilities: z
    .array(factoryItemSchema)
    .transform((ids) =>
      [...new Set(ids)].filter(
        (id) =>
          factoryCapabilityIssue(id) === undefined &&
          !projectChannelIds.some((channel) => id === `channel/${channel}`)
      )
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
