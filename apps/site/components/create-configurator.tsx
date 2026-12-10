"use client";

import { useIsMobile } from "../../chat/hooks/use-mobile";
import { isUiBase, uiBases } from "../../../packages/registry/ui-bases";
import { createSections } from "../../../packages/registry/create-catalog";
import { Suspense, useEffect, useState } from "react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import dynamic from "next/dynamic";
import { Brand } from "./brand";
import { Monitor, Smartphone } from "lucide-react";
import { CreateSkeleton } from "@/vendor/shadcn-create/components/create-skeleton";
import { Customizer } from "@/vendor/shadcn-create/components/customizer";
import { Preview } from "@/vendor/shadcn-create/components/preview";
import { PreviewOverrideProvider } from "@/vendor/shadcn-create/components/preview-override";
import { PresetHandler } from "@/vendor/shadcn-create/components/preset-handler";
import { HistoryButtons } from "@/vendor/shadcn-create/components/history-buttons";
import { ModeSwitcher } from "@/vendor/shadcn-create/components/mode-switcher";
import { ShareButton } from "@/vendor/shadcn-create/components/share-button";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { HistoryProvider } from "@/vendor/shadcn-create/hooks/use-history";
import { LocksProvider } from "@/vendor/shadcn-create/hooks/use-locks";
import { useDesignSystemSearchParams } from "@/vendor/shadcn-create/lib/search-params";
import {
  InstallationProvider,
  useInstallation,
} from "./create-preview/installation-provider";
import type { InstallationCatalogItem } from "../../../packages/registry/installation-catalog";
import type {
  ConfigureSetup,
  SetupDestination,
} from "./create-preview/setup-guidance";
import {
  SetupConfiguration,
  SetupSummary,
} from "./create-preview/setup-configuration";
import type { AppInterface } from "./create-interfaces";
import { agentOnlyCommand, agentOnlySelection } from "./create-model";
import { copyToClipboardWithMeta } from "./create-preview/copy-clipboard";
import { InterfaceOptions } from "./create-preview/interface-options";
import { previewScenes } from "./create-preview/preview-capabilities";
import { AgentConfiguration } from "./create-preview/agent-configuration";
import {
  InvalidInstallation,
  InstallationPanel,
  InstallationRequirements,
} from "./create-preview/installation-panel";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/vendor/shadcn-create/styles/base-nova/ui/tabs";

const ProjectForm = dynamic(
  async () => {
    const imported = await import("@/components/create-preview/project-form");
    return imported.ProjectForm;
  },
  { ssr: false, loading: () => <Button disabled>Get Code</Button> }
);
const CreateSurface = () => {
  const [params, setParams] = useDesignSystemSearchParams();
  const { resolution, ui } = useInstallation();
  const [guest, setGuest] = useState(false);
  const guestEnabled =
    resolution?.selection.plugins.includes("guest-chat") === true;
  const galleryEnabled =
    resolution?.selection.plugins.includes("image-gallery") === true;
  if (guest && !guestEnabled) {
    setGuest(false);
  }
  if (ui === "none") {
    return null;
  }
  if (isUiBase(params.base) && params.template === "next") {
    return (
      <Preview
        ui={ui}
        galleryEnabled={ui === "chat" && galleryEnabled}
        guestEnabled={ui === "chat" && guestEnabled}
        guest={ui === "chat" && guest && guestEnabled}
        onGuestChange={setGuest}
      />
    );
  }
  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 rounded-2xl border p-6 text-center"
    >
      <h1 className="text-xl font-semibold">
        This setup is not available yet.
      </h1>
      <p>This preview uses Next.js and Base UI.</p>
      <Button
        onClick={() => {
          void setParams({ base: "base", template: "next" });
        }}
      >
        Use Base UI and Next.js
      </Button>
    </div>
  );
};

const PreviewTools = () => {
  const [params, setParams] = useDesignSystemSearchParams();
  const isMobile = useIsMobile();
  const mobilePreview = params.size === 0 ? isMobile : params.size !== 100;
  return (
    <div className="flex w-full items-center justify-end gap-2 md:w-auto">
      <HistoryButtons />
      <div className="bg-border mx-1 h-4 w-px" />
      <Button
        aria-label="Desktop preview"
        aria-pressed={!mobilePreview}
        variant="ghost"
        size="icon"
        onClick={() => {
          void setParams({ size: 100 });
        }}
      >
        <Monitor className="size-4" />
      </Button>
      <Button
        aria-label="Mobile preview"
        aria-pressed={mobilePreview}
        variant="ghost"
        size="icon"
        onClick={() => {
          void setParams({ size: 390 });
        }}
      >
        <Smartphone className="size-4" />
      </Button>
    </div>
  );
};

const CreateEditor = ({
  configureSetup,
  selectInterface,
  view,
}: Readonly<{
  configureSetup: ConfigureSetup;
  selectInterface: (ui: AppInterface) => void;
  view: string;
}>) => {
  const { ui } = useInstallation();
  if (ui === "none") {
    return null;
  }
  const previewItems = previewScenes[ui].map((scene) => ({
    ...scene,
    type: "registry:block" as const,
  }));
  return (
    <main
      className={
        view === "agent" || view === "setup"
          ? "hidden"
          : "section-soft relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden [--customizer-width:--spacing(80)] [--gap:--spacing(4)] md:[--gap:--spacing(6)]"
      }
    >
      <div className="flex min-h-11 shrink-0 items-center justify-between gap-3 px-4 py-2 md:px-6">
        <span className="text-muted-foreground hidden min-w-0 text-xs md:block">
          {ui === "board"
            ? "Customize the Factory Board and preview your preset."
            : "Choose your look and capabilities. Preview examples, then get the code."}
        </span>
        <PreviewTools />
      </div>
      <div
        data-slot="designer"
        className="flex min-h-0 flex-1 flex-col gap-(--gap) p-(--gap) pt-[calc(var(--gap)*0.25)] md:flex-row-reverse"
      >
        <PreviewOverrideProvider>
          <CreateSurface />
          <aside
            aria-label="App configuration"
            className="flex min-h-0 w-full shrink-0 flex-col gap-3 md:h-full md:w-(--customizer-width)"
          >
            <TabsContent
              value="app"
              className={
                view === "app"
                  ? "max-h-[40svh] min-h-0 overflow-y-auto md:max-h-none"
                  : "hidden"
              }
            >
              <InterfaceOptions ui={ui} setUi={selectInterface} />
            </TabsContent>
            <TabsContent
              keepMounted
              value="appearance"
              className={
                view === "appearance"
                  ? "flex min-h-0 flex-none flex-col overflow-hidden md:flex-1"
                  : "hidden"
              }
            >
              <Customizer
                itemsByBase={Object.fromEntries(
                  uiBases.map((base) => [base, previewItems])
                )}
              />
            </TabsContent>
            <TabsContent
              keepMounted
              value="plugins"
              className={
                view === "plugins"
                  ? "h-[min(22rem,42svh)] min-h-0 flex-none overflow-hidden md:h-auto md:flex-1"
                  : "hidden"
              }
            >
              <InstallationPanel onConfigureSetup={configureSetup} />
            </TabsContent>
            <section
              aria-label="Installation status"
              className="hidden shrink-0 md:block"
            >
              <InstallationRequirements onConfigureSetup={configureSetup} />
            </section>
          </aside>
        </PreviewOverrideProvider>
      </div>
    </main>
  );
};

const createTabValues = [
  "app",
  ...createSections.map(({ value }) => value),
] as const;
const createTabParser = parseAsStringLiteral(createTabValues)
  .withDefault("appearance")
  .withOptions({ history: "push", clearOnDefault: false });

const CreateWorkspace = () => {
  const [view, setView] = useQueryState("tab", createTabParser);
  const { ui, setUi, channels, installation } = useInstallation();
  const selectInterface = (next: AppInterface) => {
    setUi(next);
    void setView("app");
  };
  const [setupRequest, setSetupRequest] = useState<{
    destination?: SetupDestination;
  } | null>(null);
  const configureSetup: ConfigureSetup = (destination) => {
    const setupTab = destination === "plugins" ? "plugins" : "setup";
    void setView(
      destination === "tools" ||
        destination === "sandbox" ||
        destination === "model"
        ? "agent"
        : setupTab
    );
    setSetupRequest({ destination });
  };
  useEffect(() => {
    if (!setupRequest?.destination || (view !== "setup" && view !== "agent")) {
      return;
    }
    const section = document.querySelector(
      `#${view === "agent" ? "agent" : "setup"}-${setupRequest.destination}`
    );
    section?.scrollIntoView({ block: "start" });
    section
      ?.querySelector<HTMLElement>('input, select, button, [role="radio"]')
      ?.focus({ preventScroll: true });
  }, [setupRequest, view]);
  if (ui === "none") {
    if (!installation) {
      return <InvalidInstallation />;
    }
    const command = agentOnlyCommand(
      agentOnlySelection(installation, [...channels])
    );
    return (
      <main className="bg-background text-foreground min-h-svh">
        <header className="flex items-center justify-between border-b px-6 py-3">
          <div className="chatjs-section-nav">
            <Brand />
            <span aria-hidden="true">/</span>
            <span>Create</span>
          </div>
          <div className="flex gap-2">
            <ModeSwitcher keyboardShortcut />
            <ShareButton tab="app" />
          </div>
        </header>
        <div className="mx-auto grid max-w-4xl items-start gap-6 p-6 md:grid-cols-2">
          <InterfaceOptions ui={ui} setUi={selectInterface} />
          <section className="grid min-w-0 gap-4 rounded-xl border p-4">
            <h1 className="font-semibold">Create your agent</h1>
            <pre className="bg-muted overflow-x-auto rounded-md p-3 text-sm">
              <code data-testid="agent-command">{command}</code>
            </pre>
            <Button
              onClick={() => {
                void copyToClipboardWithMeta(command, {
                  name: "copy_chatjs_create",
                });
              }}
            >
              Copy command
            </Button>
          </section>
        </div>
      </main>
    );
  }
  return (
    <Tabs
      value={view}
      onValueChange={(value) => {
        const nextView = createTabValues.find((tab) => tab === value);
        if (nextView !== undefined) {
          void setView(nextView);
        }
      }}
      className="chatjs-create-shell group/layout bg-background text-foreground relative z-10 flex h-svh min-h-0 flex-col gap-0 overflow-hidden"
      data-slot="layout"
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b px-4 py-3 md:px-6 lg:grid lg:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)]">
        <div className="chatjs-section-nav mr-auto">
          <Brand />
          <span aria-hidden="true">/</span>
          <span>Create</span>
        </div>
        <TabsList
          aria-label="Create workspace"
          className="order-last w-full lg:order-none lg:w-[29rem]"
        >
          <TabsTrigger value="app">App</TabsTrigger>
          {createSections.map(({ value, label }) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="flex max-w-full flex-wrap items-center justify-end gap-2 lg:flex-nowrap">
          <ModeSwitcher keyboardShortcut />
          <section
            aria-label="Installation status"
            className={view === "setup" ? "hidden" : "md:hidden"}
          >
            <InstallationRequirements
              compact
              onConfigureSetup={configureSetup}
            />
          </section>
          <ShareButton tab={view} />
          {view === "setup" && (
            <SetupSummary onConfigureSetup={configureSetup} />
          )}
          <ProjectForm onConfigureSetup={configureSetup} />
        </div>
      </header>
      <CreateEditor
        configureSetup={configureSetup}
        selectInterface={selectInterface}
        view={view}
      />
      <TabsContent
        keepMounted
        value="agent"
        className={
          view === "agent" ? "min-h-0 flex-1 overflow-hidden" : "hidden"
        }
      >
        <AgentConfiguration onConfigureSetup={configureSetup} />
      </TabsContent>
      <TabsContent
        keepMounted
        value="setup"
        className={
          view === "setup" ? "min-h-0 flex-1 overflow-hidden" : "hidden"
        }
      >
        <SetupConfiguration />
      </TabsContent>
      <PresetHandler />
    </Tabs>
  );
};

export const CreateConfigurator = ({
  catalog,
}: Readonly<{
  catalog: readonly InstallationCatalogItem[];
}>) => (
  <Suspense fallback={<CreateSkeleton />}>
    <LocksProvider>
      <HistoryProvider>
        <InstallationProvider catalog={catalog}>
          <CreateWorkspace />
        </InstallationProvider>
      </HistoryProvider>
    </LocksProvider>
  </Suspense>
);
