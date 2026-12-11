"use client";

import {
  ArrowLeft,
  Bot,
  LayoutGrid,
  Monitor,
  Network,
  Palette,
  Puzzle,
  Server,
} from "lucide-react";
import { useEffect, useState } from "react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Brand } from "@/components/brand";
import { CreateSurface, PreviewTools } from "./create-surface";
import { interfaceLabels } from "@/components/create-interfaces";
import { supportsFactoryItem } from "@/components/create-factory-agent";
import type { AppInterface } from "@/components/create-interfaces";
import { EveCatalog } from "@/components/create-preview/eve-catalog";
import { InterfacePicker } from "@/components/create-preview/interface-options";
import { InstallationRequirements } from "@/components/create-preview/installation-panel";
import { useInstallation } from "@/components/create-preview/installation-provider";
import { AgentConfiguration } from "@/components/create-preview/agent-configuration";
import {
  SetupConfiguration,
  SetupSummary,
} from "@/components/create-preview/setup-configuration";
import { ProjectForm } from "@/components/create-preview/project-form";
import type {
  ConfigureSetup,
  SetupDestination,
} from "@/components/create-preview/setup-guidance";
import { ModeSwitcher } from "@/vendor/shadcn-create/components/mode-switcher";
import { PresetHandler } from "@/vendor/shadcn-create/components/preset-handler";
import { PreviewOverrideProvider } from "@/vendor/shadcn-create/components/preview-override";
import { ShareButton } from "@/vendor/shadcn-create/components/share-button";
import {
  Worker,
  WorkerAgent,
  WorkerSetup,
  WorkerPreview,
} from "./worker-workspace";
import { Channels, SelectedChannels } from "./channels";
import { Customizer } from "@/vendor/shadcn-create/components/customizer";
import { uiBases } from "../../../../packages/registry/ui-bases";
import { previewScenes } from "./preview-capabilities";
import { InstallationPanel, InvalidInstallation } from "./installation-panel";
import { Tabs } from "@base-ui/react/tabs";
import "@/components/carbon.css";
import "./create-workspace.css";

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/vendor/shadcn-create/styles/base-nova/ui/dialog";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";

const WorkerCode = () => (
  <Dialog>
    <DialogTrigger render={<Button />}>Get Code</DialogTrigger>
    <DialogContent>
      <DialogTitle className="sr-only">Install the worker</DialogTitle>
      <Worker />
    </DialogContent>
  </Dialog>
);
const LiveWorker = () => {
  const { installation, channels } = useInstallation();
  const names = [
    ...new Set([
      ...channels,
      ...(installation?.eve ?? [])
        .filter((id) => id.startsWith("channel/"))
        .map((id) => id.slice("channel/".length)),
    ]),
  ];
  return (
    <WorkerPreview
      key={names.join(",")}
      channels={names}
      model={installation?.agent?.model ?? ""}
    />
  );
};
const sections = [
  { id: "app", label: "App", Icon: LayoutGrid },
  { id: "agent", label: "Agent", Icon: Bot },
  { id: "setup", label: "Setup", Icon: Server },
] as const;
const views = [
  "app",
  "appearance",
  "plugins",
  "agent",
  "channels",
  "setup",
] as const;
type View = (typeof views)[number];
const parser = parseAsStringLiteral(views)
  .withDefault("app")
  .withOptions({ history: "push", clearOnDefault: false });
const appSections = [
  { id: "app", label: "Interface", Icon: LayoutGrid },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "plugins", label: "Plugins", Icon: Puzzle },
] as const;
const sharedAdapter = (id: string) =>
  id.startsWith("channel/") && supportsFactoryItem(id);

const AppOverview = ({ open, configure, view }: WorkspaceProps) => {
  const {
    ui,
    setUi,
    channels,
    installation,
    update,
    factoryAgent,
    updateFactoryAgent,
  } = useInstallation();
  const appCapabilities =
    ui === "board" ? factoryAgent.capabilities : (installation?.eve ?? []);
  const selectedChannels = new Set([
    ...channels.map((channel) => `channel/${channel}`),
    ...appCapabilities.filter((id) => id.startsWith("channel/")),
  ]);
  const select = (next: AppInterface) => {
    if (next === ui) {
      return;
    }
    if (ui !== "none" && next !== "none" && installation) {
      const chat = installation.eve ?? [];
      const board = factoryAgent.capabilities;
      const source = ui === "board" ? board : chat;
      const target = next === "board" ? board : chat;
      const adapters = source.filter(sharedAdapter);
      const previous = target.filter(sharedAdapter);
      if (
        previous.length !== adapters.length ||
        adapters.some((id) => !previous.includes(id))
      ) {
        const capabilities = [
          ...target.filter((id) => !sharedAdapter(id)),
          ...adapters,
        ];
        if (next === "board") {
          updateFactoryAgent({ capabilities });
        } else {
          update({ ...installation, eve: capabilities });
        }
      }
    }
    setUi(next);
  };
  const manageChannels = () => {
    open("channels");
  };
  if (view === "appearance" && ui !== "none") {
    const scenes = previewScenes[ui].map((scene) => ({
      ...scene,
      type: "registry:block" as const,
    }));
    return (
      <Customizer
        itemsByBase={Object.fromEntries(uiBases.map((base) => [base, scenes]))}
      />
    );
  }
  if (view === "plugins") {
    return <InstallationPanel onConfigureSetup={configure} />;
  }
  return (
    <>
      <section className="flex flex-col gap-3 p-4">
        <InterfacePicker ui={ui} setUi={select} />
      </section>
      <SelectedChannels ids={selectedChannels} onEdit={manageChannels} />
    </>
  );
};

interface WorkspaceProps {
  readonly view: View;
  readonly open: (next: View) => void;
  readonly configure: ConfigureSetup;
}

const SettingsWorkspace = ({ view, open, configure }: WorkspaceProps) => {
  const { ui } = useInstallation();
  const channelAction = (
    <Button
      variant="outline"
      onClick={() => {
        open("channels");
      }}
    >
      <Network size={16} />
      Channels
    </Button>
  );
  if (view === "channels") {
    return (
      <div className="create-settings-page create-channels-page">
        <button
          type="button"
          className="create-back"
          onClick={() => {
            open("agent");
          }}
        >
          <ArrowLeft size={15} />
          Back to Agent
        </button>
        <Channels />
      </div>
    );
  }
  if (view === "setup") {
    return ui === "none" ? (
      <div className="create-settings-page">
        <h1>Set up your worker</h1>
        <WorkerSetup />
      </div>
    ) : (
      <SetupConfiguration />
    );
  }
  return ui === "none" ? (
    <div data-testid="agent-scroll" className="create-settings-page">
      <header className="create-settings-heading">
        <h1>Build your agent</h1>
        {channelAction}
      </header>
      <WorkerAgent />
      <EveCatalog>{null}</EveCatalog>
    </div>
  ) : (
    <AgentConfiguration
      onConfigureSetup={configure}
      headingAction={channelAction}
    />
  );
};

const AppWorkspace = ({ view, open, configure }: WorkspaceProps) => {
  const { ui } = useInstallation();
  return (
    <Tabs.Root
      value={view}
      onValueChange={(value) => {
        const tab = appSections.find(({ id }) => id === value);
        if (tab) {
          open(tab.id);
        }
      }}
      className="create-workspace"
    >
      <Tabs.List className="create-app-nav" aria-label="App settings">
        {appSections
          .filter(({ id }) => ui !== "none" || id === "app")
          .map(({ id, label, Icon }) => (
            <Tabs.Tab key={id} value={id}>
              <Icon size={16} />
              {label}
            </Tabs.Tab>
          ))}
      </Tabs.List>
      <aside
        className="builder-inspector create-inspector"
        aria-label="App configuration"
      >
        <h1 className="sr-only">App configuration</h1>
        <Tabs.Panel
          key={ui + view}
          value={view}
          className="create-sidebar-panel"
        >
          <AppOverview view={view} open={open} configure={configure} />
        </Tabs.Panel>
        {ui !== "none" && (
          <footer className="builder-panel-footer">
            <InstallationRequirements onConfigureSetup={configure} />
          </footer>
        )}
      </aside>
      <main
        className="builder-stage create-stage"
        aria-label="Application preview"
      >
        <header className="builder-stage-head">
          <div className="builder-stage-label">
            <Monitor size={16} />
            {ui === "none"
              ? "Worker preview"
              : `${interfaceLabels[ui]} preview`}
          </div>
          {ui !== "none" && (
            <div className="builder-preview-tools">
              <PreviewTools />
            </div>
          )}
        </header>
        <div className="builder-surface">
          {ui === "none" ? <LiveWorker /> : <CreateSurface />}
        </div>
      </main>
    </Tabs.Root>
  );
};

const parentSection = {
  app: "app",
  appearance: "app",
  plugins: "app",
  agent: "agent",
  channels: "agent",
  setup: "setup",
} as const;

export const CreateWorkspace = () => {
  const { ui, installation } = useInstallation();
  const [tab, setTab] = useQueryState("tab", parser);
  const [request, setRequest] = useState<{
    view: View;
    destination?: SetupDestination;
  }>();
  const view =
    ui === "none" && (tab === "appearance" || tab === "plugins") ? "app" : tab;
  const section = parentSection[view];
  const open = (next: View) => {
    setRequest(undefined);
    void setTab(next);
  };
  const configure: ConfigureSetup = (destination) => {
    let next: View = "setup";
    if (destination === "plugins") {
      next = "plugins";
    } else if (
      destination === "tools" ||
      destination === "model" ||
      destination === "sandbox"
    ) {
      next = "agent";
    }
    setRequest({ view: next, destination });
    void setTab(next);
  };
  useEffect(() => {
    if (!request?.destination || request.view !== view) {
      return;
    }
    const node = document.querySelector(`#${view}-${request.destination}`);
    node?.scrollIntoView({ block: "start" });
    node
      ?.querySelector<HTMLElement>("input,select,button")
      ?.focus({ preventScroll: true });
  }, [request, view]);

  if (ui === "none" && !installation) {
    return <InvalidInstallation />;
  }
  return (
    <PreviewOverrideProvider>
      <Tabs.Root
        value={section}
        onValueChange={(value) => {
          const next = sections.find(({ id }) => id === value);
          if (next) {
            open(next.id);
          }
        }}
        className="chatjs-create-shell group/layout builder-root carbon-page create-root"
        data-slot="layout"
      >
        <header className="builder-header create-header">
          <div className="chatjs-section-nav">
            <Brand />
            <span aria-hidden="true">/</span>
            <span>Create</span>
          </div>
          <Tabs.List aria-label="Create workspace" className="create-nav">
            {sections.map(({ id, label, Icon }) => (
              <Tabs.Tab value={id} key={id}>
                <Icon size={15} />
                {label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <div className="builder-header-actions">
            <ModeSwitcher keyboardShortcut />
            {view === "setup" && ui !== "none" && (
              <SetupSummary onConfigureSetup={configure} />
            )}
            <ShareButton tab={view === "channels" ? "agent" : view} />
            {ui === "none" ? (
              <WorkerCode />
            ) : (
              <ProjectForm onConfigureSetup={configure} />
            )}
          </div>
        </header>
        <Tabs.Panel
          value="app"
          keepMounted
          className={
            section === "app" ? "flex min-h-0 flex-1 flex-col" : "hidden"
          }
        >
          <AppWorkspace
            view={section === "app" ? view : "app"}
            open={open}
            configure={configure}
          />
        </Tabs.Panel>
        {section !== "app" && (
          <Tabs.Panel
            value={section}
            key={view + ui}
            className="create-settings"
            aria-label={
              section === "agent" ? "Agent configuration" : "Project setup"
            }
          >
            <SettingsWorkspace view={view} open={open} configure={configure} />
          </Tabs.Panel>
        )}
        <PresetHandler />
      </Tabs.Root>
    </PreviewOverrideProvider>
  );
};
