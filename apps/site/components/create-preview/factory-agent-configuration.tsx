"use client";

import { agentReasoningLevels } from "../../../../packages/registry/agent-configuration";
import {
  factoryEveVersion,
  validFactoryModel,
} from "@/components/create-factory-agent";
import type { ReactNode } from "react";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/vendor/shadcn-create/styles/base-nova/ui/field";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import { AgentCategoryIcon } from "./agent-category-icon";
import { EveCatalog } from "./eve-catalog";
import { ConfigurationSection } from "./configuration-section";
import { useInstallation } from "./installation-provider";
import { factoryModelIssue } from "./setup-guidance";

const reasoningLabels = {
  "provider-default": "Provider default",
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
} satisfies Record<(typeof agentReasoningLevels)[number], string>;

export const FactoryAgentConfiguration = ({
  children,
}: {
  readonly children: ReactNode;
}) => {
  const { factoryAgent, factoryModel, factoryGateway, updateFactoryAgent } =
    useInstallation();
  const modelValid = validFactoryModel(factoryModel);

  return (
    <EveCatalog
      factoryModel={
        <ConfigurationSection
          id="model"
          prefix="agent"
          title="Model"
          icon={<AgentCategoryIcon category="model" />}
        >
          <div className="grid gap-5 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="factory-model">Model ID</FieldLabel>
              <Input
                id="factory-model"
                value={factoryModel}
                maxLength={200}
                aria-invalid={!modelValid}
                aria-describedby="factory-model-description"
                onChange={(event) => {
                  updateFactoryAgent({ model: event.target.value });
                }}
              />
              <FieldDescription id="factory-model-description">
                {modelValid
                  ? `Use a model ID from ${factoryGateway.title}. Factory runs on Eve ${factoryEveVersion} and accepts FACTORY_MODEL at deployment.`
                  : factoryModelIssue}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="factory-reasoning">
                Reasoning effort
              </FieldLabel>
              <select
                id="factory-reasoning"
                className="border-input bg-background focus-visible:outline-ring h-9 w-full rounded-md border px-2.5 text-sm focus-visible:outline-2"
                value={factoryAgent.reasoning}
                onChange={(event) => {
                  const level = agentReasoningLevels.find(
                    (value) => value === event.target.value
                  );
                  if (level !== undefined) {
                    updateFactoryAgent({ reasoning: level });
                  }
                }}
              >
                {agentReasoningLevels.map((level) => (
                  <option key={level} value={level}>
                    {reasoningLabels[level]}
                  </option>
                ))}
              </select>
              <FieldDescription>
                Use a level supported by your selected model.
              </FieldDescription>
            </Field>
          </div>
        </ConfigurationSection>
      }
    >
      {children}
    </EveCatalog>
  );
};
