"use client";

import {
  resolveInfrastructure,
  databaseChoices,
} from "../../../../packages/registry/infrastructure";
import { hostingChoices } from "../create-interfaces";
import { IntegrationChecklist } from "./integration-checklist";
import { useState } from "react";
import { Terminal, Play } from "lucide-react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { agentOnlyCommand, agentOnlySelection } from "../create-model";
import { copyToClipboardWithMeta } from "./copy-clipboard";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import { useInstallation } from "@/components/create-preview/installation-provider";
import { InvalidInstallation } from "@/components/create-preview/installation-panel";
import {
  agentReasoningLevels,
  defaultAgentConfiguration,
} from "../../../../packages/registry/agent-configuration";

export const WorkerAgent = () => {
  const { installation, update } = useInstallation();
  if (!installation) {
    return <InvalidInstallation />;
  }
  const agent = installation.agent ?? defaultAgentConfiguration;
  return (
    <section className="builder-worker-settings">
      <label htmlFor="builder-worker-model">Model ID</label>
      <Input
        id="builder-worker-model"
        maxLength={200}
        placeholder="Provider default"
        value={agent.model ?? ""}
        onChange={(event) => {
          update({
            ...installation,
            agent: { ...agent, model: event.target.value.trim() || undefined },
          });
        }}
      />
      <label htmlFor="builder-worker-reasoning">Reasoning effort</label>
      <select
        id="builder-worker-reasoning"
        value={agent.reasoning}
        onChange={(event) => {
          const level = agentReasoningLevels.find(
            (item) => item === event.target.value
          );
          if (level !== undefined) {
            update({ ...installation, agent: { ...agent, reasoning: level } });
          }
        }}
      >
        {agentReasoningLevels.map((level) => (
          <option key={level} value={level}>
            {level === "provider-default" ? "Provider default" : level}
          </option>
        ))}
      </select>
    </section>
  );
};

export const WorkerSetup = () => {
  const { channels, projectHosting } = useInstallation();
  const database = databaseChoices[projectHosting?.database ?? "postgres"];
  return (
    <>
      <section className="grid gap-2 text-sm [&_code]:text-xs">
        <h3 className="font-medium">Local setup</h3>
        <ol className="text-muted-foreground ms-5 grid list-decimal gap-2">
          <li>
            Run the install command, then open <code>my-agent</code>.
          </li>
          <li>
            Copy <code>.env.example</code> to <code>.env</code> and set{" "}
            <code>AI_GATEWAY_API_KEY</code>.
          </li>
          {projectHosting?.workflows === "postgres" && (
            <li>
              <strong className="text-foreground font-medium">
                Database · {database.label}
              </strong>
              <p>{database.note}</p>
              Set <code>WORKFLOW_POSTGRES_URL</code> and run{" "}
              <code>bun run db:migrate</code>.
            </li>
          )}
          {channels.length > 0 && (
            <li>
              Connect {channels.join(", ")} using the webhook and credential
              instructions in <code>CHANNELS.md</code>.
            </li>
          )}
          <li>
            Run <code>bun dev</code> to start your worker.
          </li>
        </ol>
        <IntegrationChecklist />
      </section>
      <section className="mt-6 grid gap-2 text-sm [&_code]:text-xs">
        <h3 className="font-medium">Check discovery</h3>
        <code>bun run agent:info</code>
        <p>Lists the worker’s channels, tools, and compilation diagnostics.</p>
      </section>
    </>
  );
};

export const Worker = () => {
  const [copiedCommand, setCopiedCommand] = useState<string>();
  const { installation, channels, projectHosting } = useInstallation();
  if (!installation) {
    return <InvalidInstallation />;
  }
  const selection = agentOnlySelection(
    { ...installation, hosting: projectHosting },
    [...channels]
  );
  const command = agentOnlyCommand(selection);
  const plan = resolveInfrastructure(selection);
  const summary = [
    hostingChoices[plan.target].label,
    { local: "Local disk", postgres: "PostgreSQL", vercel: "Vercel Workflow" }[
      plan.workflows
    ],
    plan.database && databaseChoices[plan.database].label,
    plan.redis && "Redis",
  ]
    .filter(Boolean)
    .join(" · ");
  const copy = async () => {
    const success = await copyToClipboardWithMeta(command, {
      name: "copy_chatjs_create",
    });
    setCopiedCommand(success ? command : undefined);
  };
  return (
    <div className="builder-worker">
      <section>
        <Terminal size={28} />
        <h2>Run your EVE worker</h2>
        <p>{summary}</p>
        <pre className="max-h-[35dvh] overflow-auto">
          <code data-testid="agent-command">{command}</code>
        </pre>
        <Button
          size="sm"
          onClick={() => {
            void copy();
          }}
        >
          {copiedCommand === command ? "Copied" : "Copy command"}
        </Button>
        <IntegrationChecklist />
      </section>
    </div>
  );
};

export const WorkerPreview = ({
  channels,
  model,
}: {
  readonly channels: string[];
  readonly model: string;
}) => {
  const [eventCount, setEventCount] = useState(0);
  const [channel = "Local API"] = channels;
  return (
    <div className="worker-preview">
      <div className="worker-terminal">
        <div className="worker-terminal-header">
          <Terminal size={16} />
          Worker console<span>Local simulation</span>
        </div>
        <div className="worker-terminal-body">
          <h2>EVE worker</h2>
          <p>
            {channels.length === 0
              ? "Listening for API requests."
              : `Listening on ${channels.join(", ")}.`}
          </p>
          <div
            className="worker-console-lines"
            role="log"
            aria-label="Sample worker events"
          >
            <div>
              <b>boot</b>
              <span>Worker ready</span>
            </div>
            <div>
              <b>model</b>
              <span>{model || "Provider default"}</span>
            </div>
            <div>
              <b>listen</b>
              <span>{channel}</span>
            </div>
            {Array.from({ length: eventCount }, (_, index) => (
              <div key={index}>
                <b>reply</b>
                <span>{`Sample ${index + 1} · ${channel} → EVE → ${channel}`}</span>
              </div>
            ))}
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setEventCount((count) => count + 1);
            }}
          >
            <Play size={14} />
            Run sample message
          </Button>
        </div>
      </div>
    </div>
  );
};
