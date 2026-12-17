"use client";

import { agentReasoningLevels } from "../../../../packages/registry/agent-configuration";
import {
  boardEveVersion,
  validBoardModel,
} from "@/components/create-board-agent";

import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/vendor/shadcn-create/styles/base-nova/ui/field";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import { AgentCategoryIcon } from "./agent-category-icon";
import { ModelGateway } from "./provider-choices";
import { EveCatalog } from "./eve-catalog";
import { ConfigurationSection } from "./configuration-section";
import { useInstallation } from "./installation-provider";
import { boardModelIssue } from "./setup-guidance";

const reasoningLabels = {
  "provider-default": "Provider default",
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
} satisfies Record<(typeof agentReasoningLevels)[number], string>;

export const BoardAgentConfiguration = () => {
  const { boardAgent, boardModel, boardGateway, updateBoardAgent } =
    useInstallation();
  const modelValid = validBoardModel(boardModel);

  return (
    <EveCatalog
      modelSection={
        <ConfigurationSection
          id="model"
          prefix="agent"
          title="Model"
          icon={<AgentCategoryIcon category="model" />}
        >
          <ModelGateway />
          <div className="grid gap-5 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="board-model">Model ID</FieldLabel>
              <Input
                id="board-model"
                value={boardModel}
                maxLength={200}
                aria-invalid={!modelValid}
                aria-describedby="board-model-description"
                onChange={(event) => {
                  updateBoardAgent({ model: event.target.value });
                }}
              />
              <FieldDescription id="board-model-description">
                {modelValid
                  ? `Use a model ID from ${boardGateway.title}. Board runs on EVE ${boardEveVersion} and accepts BOARD_MODEL at deployment.`
                  : boardModelIssue}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="board-reasoning">
                Reasoning effort
              </FieldLabel>
              <select
                id="board-reasoning"
                className="border-input bg-background focus-visible:outline-ring h-9 w-full rounded-md border px-2.5 text-sm focus-visible:outline-2"
                value={boardAgent.reasoning}
                onChange={(event) => {
                  const level = agentReasoningLevels.find(
                    (value) => value === event.target.value
                  );
                  if (level !== undefined) {
                    updateBoardAgent({ reasoning: level });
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
    />
  );
};
