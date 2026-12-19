"use client";

import {
  applications,
  hasAppPlugins,
} from "../../../../packages/registry/applications";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUpRight,
  Boxes,
  Bot,
  LayoutGrid,
  Palette,
  Puzzle,
  Server,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import {
  startTransition,
  useOptimistic,
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
} from "react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useMounted } from "@/vendor/shadcn-create/hooks/use-mounted";
import { Brand } from "@/components/brand";
import { PreviewControlsProvider } from "./preview-controls";
import { CreateSurface } from "./create-surface";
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
import { AppAccess } from "./app-access";
import { ConfigurationSection } from "./configuration-section";
import { useInstallation } from "@/components/create-preview/installation-provider";
import { AgentConfiguration } from "@/components/create-preview/agent-configuration";
import { SetupConfiguration } from "@/components/create-preview/setup-configuration";
import { ProjectForm } from "@/components/create-preview/project-form";
import type {
  ConfigureSetup,
  SetupDestination,
} from "@/components/create-preview/setup-guidance";
import { ModeSwitcher } from "@/vendor/shadcn-create/components/mode-switcher";
import { PresetHandler } from "@/vendor/shadcn-create/components/preset-handler";
import { PreviewOverrideProvider } from "@/vendor/shadcn-create/components/preview-override";
import { Worker, WorkerAgent } from "./worker-workspace";
import { SelectedChannels } from "./channels";
import { Customizer } from "@/vendor/shadcn-create/components/customizer";
import { uiBases } from "../../../../packages/registry/ui-bases";
import { hasVisualPreview, previewScenes } from "./preview-capabilities";
import { InstallationPanel, InvalidInstallation } from "./installation-panel";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/vendor/shadcn-create/styles/base-nova/ui/tabs";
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
const sections = [
  { id: "app", label: "App", Icon: LayoutGrid },
  { id: "agent", label: "Agent", Icon: Bot },
  { id: "setup", label: "Setup", Icon: Server },
] as const;
const parser = parseAsStringLiteral(views)
  .withDefault("app")
  .withOptions({ history: "push", clearOnDefault: false });
const allAppSections = [
  { id: "app", label: "Interface", Icon: LayoutGrid },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "plugins", label: "Plugins", Icon: Puzzle },
] as const;

const WorkspaceTabList = ({
  label,
  items,
}: {
  readonly label: string;
  readonly items: readonly { id: View; label: string; Icon: LucideIcon }[];
}) => (
  <TabsList aria-label={label} variant="line" className="create-tabs">
    {items.map(({ id, label: title, Icon }) => (
      <TabsTrigger key={id} value={id}>
        <Icon aria-hidden="true" className="size-[16px]" />
        {title}
      </TabsTrigger>
    ))}
  </TabsList>
);

const AppOverview = ({ open, configure, view }: WorkspaceProps) => {
  const { ui, setUi } = useInstallation();
  const manageChannels = () => {
    open("channels");
  };
  if (view === "appearance" && ui !== "none") {
    const scenes = (hasVisualPreview(ui) ? previewScenes[ui] : []).map(
      (scene) => ({
        ...scene,
        type: "registry:block" as const,
      })
    );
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
      <SelectedChannels onEdit={manageChannels} />
      <AppAccess />
      {ui === "none" && (
        <div className="space-y-2 border-t p-4 text-sm">
          <h2 className="font-medium">Add a web interface later</h2>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Get Code creates the worker only. These guides set up a separate
            frontend.
          </p>
          <div className="flex flex-wrap gap-4">
            {[
              ["EVE Web Chat", "eve"],
              ["assistant-ui", "assistant-ui"],
            ].map(([name, slug]) => (
              <a
                key={slug}
                className="inline-flex items-center gap-1 text-xs hover:underline"
                target="_blank"
                rel="noreferrer"
                href={`https://eve.dev/integrations/${slug}`}
              >
                {name}
                <ArrowUpRight aria-hidden="true" className="size-3" />
              </a>
            ))}
          </div>
        </div>
      )}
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
    return <SetupConfiguration />;
  }
  return ui === "none" ? (
    <EveCatalog
      modelSection={
        <ConfigurationSection
          prefix="agent"
          id="model"
          title="Model"
          description="EVE uses Vercel AI Gateway for this standalone worker."
        >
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
  const { ui } = useInstallation();
  const appSections = allAppSections.filter(
    ({ id }) =>
      id === "app" ||
      (applications[ui].web &&
        (id !== "plugins" || hasAppPlugins(applications[ui])))
  );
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
  return (
    <Tabs
      value={view}
      onValueChange={(value) => {
        const tab = appSections.find(({ id }) => id === value);
        if (tab) {
          open(tab.id);
        }
      }}
      className="create-workspace gap-0"
    >
      <WorkspaceTabList label="App settings" items={appSections} />
      <aside
        className="builder-inspector create-inspector"
        aria-label="App configuration"
      >
        <h1 className="sr-only">App configuration</h1>
        <TabsContent
          key={ui + view}
          value={view}
          className="create-sidebar-panel"
        >
          <AppOverview view={view} open={open} configure={configure} />
        </TabsContent>
        <WorkspaceFooter
          previous={step(index - 1)}
          next={
            step(index + 1) ?? {
              title: "Agent",
              handleClick: () => {
                open("agent");
              },
            }
          }
        />
      </aside>
      <CreateSurface />
    </Tabs>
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
  // A pending settings write can briefly replay the previous query. Keep
  // the requested editor mounted until the router commits the tab change.
  const search = useSearchParams();
  const [, writeTab] = useQueryState("tab", parser);
  const [tab, selectTab] = useOptimistic(
    parser.parse(search.get("tab") ?? "") ?? parser.defaultValue
  );
  const setTab = useCallback(
    (next: View) => {
      const committed = writeTab(next);
      startTransition(async () => {
        selectTab(next);
        await committed;
      });
    },
    [selectTab, writeTab]
  );
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [request, setRequest] = useState<{
    view: View;
    destination?: SetupDestination;
    section?: string;
    focusPanel?: boolean;
  }>();
  const view =
    (tab === "appearance" && !applications[ui].web) ||
    (tab === "plugins" && !hasAppPlugins(applications[ui]))
      ? "app"
      : tab;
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
      const returning = view === "channels" && next === "agent";
      if (parentSection[next] !== "agent") {
        setSelectedOnly(false);
      }
      setRequest({
        view: next,
        section:
          destination ??
          (returning ? memory.current.get(ui + next) : undefined),
        focusPanel: Boolean(
          document.activeElement?.closest(
            ".create-steps, .create-categories, .create-channels-page"
          )
        ),
      });
      setTab(next);
    },
    [setTab, ui, view]
  );
  const configure = useCallback<ConfigureSetup>(
    (destination) => {
      let next: View = "setup";
      if (destination === "plugins") {
        next = "plugins";
      } else if (
        destination === "tools" ||
        destination === "model" ||
        destination === "gateway"
      ) {
        setSelectedOnly(false);
        next = "agent";
      }
      setRequest({ view: next, destination });
      setTab(next);
    },
    [setTab]
  );
  useEffect(() => {
    if (request?.view !== view) {
      return;
    }
    if (request.focusPanel === true) {
      const selector =
        parentSection[view] === "app"
          ? ".create-sidebar-panel"
          : ".create-settings";
      document
        .querySelector<HTMLElement>(selector)
        ?.focus({ preventScroll: true });
    }
    if (!request.destination) {
      return;
    }
    const anchor =
      request.destination === "tools" ? "tool" : request.destination;
    const node = document.querySelector(`#${view}-${anchor}`);
    const invalid = node?.querySelector<HTMLElement>(
      'input:invalid, input[aria-invalid="true"]'
    );
    if (invalid) {
      invalid.scrollIntoView({ block: "center" });
      invalid.focus({ preventScroll: true });
      return;
    }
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
      selectedOnly,
      setSelectedOnly,
      remember,
      destination: request?.view === view ? request.section : undefined,
    }),
    [view, open, configure, selectedOnly, remember, request]
  );
  if (ui === "none" && !installation) {
    return <InvalidInstallation />;
  }
  return (
    <WorkspaceNavigation.Provider value={navigation}>
      <PreviewOverrideProvider>
        <Tabs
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
            <WorkspaceTabList label="Create workspace" items={sections} />
            <div className="builder-header-actions">
              <ModeSwitcher keyboardShortcut />
              {ui === "none" ? (
                <WorkerCode />
              ) : (
                <ProjectForm onConfigureSetup={configure} />
              )}
            </div>
          </header>
          <TabsContent
            value="app"
            keepMounted
            className={
              section === "app" ? "flex min-h-0 flex-1 flex-col" : "hidden"
            }
          >
            <PreviewControlsProvider>
              <AppWorkspace
                view={section === "app" ? view : "app"}
                open={open}
                configure={configure}
              />
            </PreviewControlsProvider>
          </TabsContent>
          {section !== "app" && (
            <TabsContent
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
            </TabsContent>
          )}
          {ui !== "none" && <PresetHandler />}
        </Tabs>
      </PreviewOverrideProvider>
    </WorkspaceNavigation.Provider>
  );
};
