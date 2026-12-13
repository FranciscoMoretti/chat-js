"use client";

import { ConfigurationSection } from "./configuration-section";
import { ModelGateway } from "./provider-choices";
import { WorkerAgent } from "./worker-workspace";
import { EveCatalog } from "./eve-catalog";
import { BoardAgentConfiguration } from "./board-agent-configuration";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { InvalidInstallation } from "./installation-panel";
import { useInstallation } from "./installation-provider";
import type { ConfigureSetup } from "./setup-guidance";
import { setupActions } from "./setup-guidance";

const ChatAgentConfiguration = ({
  onConfigureSetup,
}: {
  readonly onConfigureSetup: ConfigureSetup;
}) => {
  const { installation, resolution } = useInstallation();
  if (!installation || !resolution) {
    return <InvalidInstallation />;
  }
  return (
    <EveCatalog
      modelSection={
        <ConfigurationSection prefix="agent" id="model" title="Model">
          <ModelGateway />
          <WorkerAgent />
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
  );
};

export const AgentConfiguration = ({
  onConfigureSetup,
}: {
  readonly onConfigureSetup: ConfigureSetup;
}) => {
  const { ui } = useInstallation();
  return (
    <>
      <h1 className="sr-only">Build your agent</h1>
      {ui === "board" ? (
        <BoardAgentConfiguration />
      ) : (
        <ChatAgentConfiguration onConfigureSetup={onConfigureSetup} />
      )}
    </>
  );
};
