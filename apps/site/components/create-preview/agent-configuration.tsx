"use client";

import { useState } from "react";
import { ConfigurationSection } from "./configuration-section";
import { ModelGateway } from "./provider-choices";

import { EveCatalog } from "./eve-catalog";

import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { InvalidInstallation } from "./installation-panel";
import { useInstallation } from "./installation-provider";
import type { ConfigureSetup } from "./setup-guidance";
import { setupActions } from "./setup-guidance";

import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/vendor/shadcn-create/styles/base-nova/ui/field";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import { AgentCategoryIcon } from "./agent-category-icon";

import {
  agentReasoningLevels,
  defaultAgentConfiguration,
  modelIdIssue,
} from "../../../../packages/registry/agent-configuration";

const reasoningLabels = {
  "provider-default": "Provider default",
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
} satisfies Record<(typeof agentReasoningLevels)[number], string>;

export const AgentConfiguration = ({
  onConfigureSetup,
}: {
  readonly onConfigureSetup: ConfigureSetup;
}) => {
  const { installation, resolution, model, invalidModel, setModel, update } =
    useInstallation();
  const [cleared, setCleared] = useState(false);
  if (!installation || !resolution) {
    return <InvalidInstallation />;
  }
  const agent = installation.agent ?? defaultAgentConfiguration;
  const { web } = resolution.infrastructure;
  const modelHelp = web
    ? "Use a model ID from the selected gateway."
    : "EVE uses Vercel AI Gateway for this standalone worker.";
  return (
    <>
      <h1 className="sr-only">Build your agent</h1>
      <EveCatalog
        modelSection={
          <ConfigurationSection
            id="model"
            prefix="agent"
            title="Model"
            icon={<AgentCategoryIcon category="model" />}
          >
            {web && <ModelGateway />}
            <div className="grid gap-5 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="agent-model-id">Model ID</FieldLabel>
                <Input
                  id="agent-model-id"
                  placeholder="Provider default"
                  value={cleared ? "" : model}
                  onBlur={() => {
                    setCleared(false);
                  }}
                  maxLength={200}
                  aria-invalid={invalidModel !== undefined}
                  aria-describedby="agent-model-id-description"
                  onChange={(event) => {
                    setCleared(event.target.value === "");
                    setModel(event.target.value);
                  }}
                />
                <FieldDescription id="agent-model-id-description">
                  {invalidModel === undefined ? modelHelp : modelIdIssue}
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="agent-reasoning">
                  Reasoning effort
                </FieldLabel>
                <select
                  id="agent-reasoning"
                  className="border-input bg-background focus-visible:outline-ring h-9 w-full rounded-md border px-2.5 text-sm focus-visible:outline-2"
                  value={agent.reasoning}
                  onChange={(event) => {
                    const level = agentReasoningLevels.find(
                      (value) => value === event.target.value
                    );
                    if (level !== undefined) {
                      update({
                        ...installation,
                        agent: { ...agent, reasoning: level },
                      });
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
        <div className="flex flex-wrap gap-2">
          {setupActions(resolution.issues).map((action) => (
            <Button
              key={action.destination}
              variant="outline"
              onClick={() => {
                onConfigureSetup(action.destination);
              }}
            >
              {action.label}
            </Button>
          ))}
        </div>
      </EveCatalog>
    </>
  );
};
