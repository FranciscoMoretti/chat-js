"use client";

import {
  Boxes,
  Bot,
  LayoutGrid,
  Monitor,
  ChevronDown,
  ChevronUp,
  Palette,
  Puzzle,
  Server,
} from "lucide-react";
import { useCallback, useMemo, useEffect, useRef, useState } from "react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useMounted } from "@/vendor/shadcn-create/hooks/use-mounted";
import { Brand } from "@/components/brand";
import { CreateSurface, PreviewTools } from "./create-surface";
import { interfaceLabels } from "@/components/create-interfaces";
import { EveCatalog } from "@/components/create-preview/eve-catalog";
import { InterfacePicker } from "@/components/create-preview/interface-options";
import {
  WorkspaceFooter,
  WorkspaceNavigation,
  views,
} from "./workspace-navigation";
import type { View } from "./workspace-navigation";
import { RegistryCapabilityForm } from "./registry-capability-form";
import { RegistrySourcesPanel } from "./registry-sources-panel";
import { Separator } from "@/vendor/shadcn-create/styles/base-nova/ui/separator";
import { CategoryNavigation } from "./category-navigation";
import { ConfigurationSection } from "./configuration-section";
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
import { SelectedChannels } from "./channels";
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
    <DialogTrigger render={<Button id="create-get-code" />}>
      Get Code
    </DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-auto">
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
const parser = parseAsStringLiteral(views)
  .withDefault("app")
  .withOptions({ history: "push", clearOnDefault: false });
const appSections = [
  { id: "app", label: "Interface", Icon: LayoutGrid },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "plugins", label: "Plugins", Icon: Puzzle },
] as const;

const AppOverview = ({ open, configure, view }: WorkspaceProps) => {
  const { ui, setUi, channels, installation, factoryAgent } = useInstallation();
  const appCapabilities =
    ui === "board" ? factoryAgent.capabilities : (installation?.eve ?? []);
  const selectedChannels = new Set([
    ...channels.map((channel) => `channel/${channel}`),
    ...appCapabilities.filter((id) => id.startsWith("channel/")),
  ]);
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
        <InterfacePicker ui={ui} setUi={setUi} />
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

const SettingsWorkspace = ({ view, configure }: WorkspaceProps) => {
  const { ui } = useInstallation();
  if (view === "setup") {
    return ui === "none" ? (
      <CategoryNavigation
        label="Setup sections"
        prefix="setup"
        sections={[
          { id: "local", title: "Local setup", icon: <Server /> },
          { id: "check", title: "Check discovery", icon: <Boxes /> },
        ]}
      >
        <WorkerSetup />
      </CategoryNavigation>
    ) : (
      <SetupConfiguration />
    );
  }
  return ui === "none" ? (
    <EveCatalog
      factoryModel={
        <ConfigurationSection prefix="agent" id="model" title="Model">
          <WorkerAgent />
        </ConfigurationSection>
      }
    >
      {null}
    </EveCatalog>
  ) : (
    <AgentConfiguration onConfigureSetup={configure} />
  );
};

const AppWorkspace = ({ view, open, configure }: WorkspaceProps) => {
  const [folded, setFolded] = useState(false);
  const index = appSections.findIndex((item) => item.id === view);
  const step = (position: number) => {
    const item = appSections[position];
    return position >= 0 && position < appSections.length
      ? {
          title: item.label,
          handleClick: () => {
            open(item.id);
          },
        }
      : undefined;
  };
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
        <WorkspaceFooter
          previous={step(index - 1)}
          next={
            (ui === "none" ? undefined : step(index + 1)) ?? {
              title: "Agent",
              handleClick: () => {
                open("agent");
              },
            }
          }
        />
      </aside>
      <main
        className="builder-stage create-stage"
        data-folded={folded}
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
          <Button
            size="icon"
            variant="ghost"
            className="create-fold"
            aria-label={folded ? "Show preview" : "Collapse preview"}
            aria-expanded={!folded}
            onClick={() => {
              setFolded(!folded);
            }}
          >
            {folded ? <ChevronDown /> : <ChevronUp />}
          </Button>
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
  const mounted = useMounted();
  const { ui, installation } = useInstallation();
  const [tab, setTab] = useQueryState("tab", parser);
  const [request, setRequest] = useState<{
    view: View;
    destination?: SetupDestination;
    section?: string;
  }>();
  const view =
    ui === "none" && (tab === "appearance" || tab === "plugins") ? "app" : tab;
  const section = parentSection[view];
  const memory = useRef(new Map<string, string>());
  const remember = useCallback(
    (key: string, id: string) => {
      memory.current.set(ui + key, id);
    },
    [ui]
  );
  useEffect(() => {
    remember(`${parentSection[view]}-view`, view);
  }, [remember, view]);
  const open = useCallback(
    (next: View, destination?: string) => {
      setRequest({ view: next, section: destination });
      void setTab(next);
    },
    [setTab]
  );
  const configure = useCallback<ConfigureSetup>(
    (destination) => {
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
    },
    [setTab]
  );
  useEffect(() => {
    if (!request?.destination || request.view !== view) {
      return;
    }
    const anchor =
      request.destination === "tools" ? "tool" : request.destination;
    const node = document.querySelector(`#${view}-${anchor}`);
    node?.scrollIntoView({ block: "start" });
    node
      ?.querySelector<HTMLElement>("input,select,button")
      ?.focus({ preventScroll: true });
  }, [request, view]);

  const navigation = useMemo(
    () => ({
      view,
      open,
      configure,
      remember,
      destination:
        request?.view === view
          ? (request.section ?? request.destination)
          : undefined,
    }),
    [view, open, configure, remember, request]
  );
  if (ui === "none" && !installation) {
    return <InvalidInstallation />;
  }
  return (
    <WorkspaceNavigation.Provider value={navigation}>
      <PreviewOverrideProvider>
        <Tabs.Root
          inert={!mounted}
          aria-busy={!mounted}
          value={section}
          onValueChange={(value) => {
            const next = sections.find(({ id }) => id === value);
            if (next) {
              const last = memory.current.get(`${ui + next.id}-view`);
              const target = views.find((id) => id === last) ?? next.id;
              open(target, memory.current.get(ui + target));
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
              <Separator
                orientation="vertical"
                className="create-registry-separator"
              />
              <Dialog>
                <DialogTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Registries"
                      className="create-registries"
                    />
                  }
                >
                  <Boxes />
                  <span>Registries</span>
                </DialogTrigger>
                <DialogContent className="max-h-[85dvh] overflow-auto p-5 sm:max-w-xl">
                  <DialogTitle className="sr-only">Registries</DialogTitle>
                  {ui === "board" ? (
                    <>
                      <h2 className="font-semibold">Board registries</h2>
                      <p>
                        Board uses the built-in ChatJS and EVE catalogs. Custom
                        registries are available for Chat and standalone
                        workers.
                      </p>
                    </>
                  ) : (
                    <>
                      <RegistrySourcesPanel />
                      <RegistryCapabilityForm />
                    </>
                  )}
                </DialogContent>
              </Dialog>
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
              <ShareButton tab={view} />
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
              <SettingsWorkspace
                view={view}
                open={open}
                configure={configure}
              />
            </Tabs.Panel>
          )}
          {ui !== "none" && <PresetHandler />}
        </Tabs.Root>
      </PreviewOverrideProvider>
    </WorkspaceNavigation.Provider>
  );
};
