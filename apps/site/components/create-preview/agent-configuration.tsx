"use client";

import { useState } from "react";
import { ConfigurationSection } from "./configuration-section";
import { RadioGroup } from "@/vendor/shadcn-create/styles/base-nova/ui/radio-group";
import { agentConnection } from "../../../../packages/registry/project-configuration";
import { setupTileGrid } from "./setup-tile";
import { ProviderTile, ModelGateway } from "./provider-choices";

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

const AgentConnection = () => {
  const { installation, update } = useInstallation();
  const app = installation?.app;
  if (!installation || (app && app.kind !== "chat")) {
    return null;
  }
  const existing = app?.connectAgent === true;
  return (
    <fieldset className="mb-8 grid gap-3">
      <legend className="mb-3 text-sm font-medium">Agent connection</legend>
      <RadioGroup
        aria-label="Agent connection"
        className={setupTileGrid}
        value={existing ? "existing" : "new"}
        onValueChange={(value) => {
          update({
            ...installation,
            app: agentConnection(app, value === "existing"),
          });
        }}
      >
        <ProviderTile
          id="agent-new"
          value="new"
          title="Create an agent"
          caption="Run EVE with your Chat app."
          icon="cpu"
        />
        <ProviderTile
          id="agent-existing"
          value="existing"
          title="Connect an existing agent"
          caption="Run Chat without starting a worker."
          icon="plug"
        />
      </RadioGroup>
      {existing && (
        <p className="text-muted-foreground text-sm leading-relaxed">
          Use a trusted worker with Chat’s integration and the same database.
          Set <code>EVE_INTERNAL_ORIGIN</code> and{" "}
          <code>EVE_GATEWAY_SECRET</code> on the server. Match the settings
          below to the running worker. Changes here won’t update it.
        </p>
      )}
    </fieldset>
  );
};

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
            beforeTitle={<AgentConnection />}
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
