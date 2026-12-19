"use client";
import type { ReactNode } from "react";
import { usePreviewControls } from "./preview-controls";
import { Monitor, Smartphone, ChevronDown, ChevronUp } from "lucide-react";
import { useIsMobile } from "../../../chat/hooks/use-mobile";
import { Preview } from "@/vendor/shadcn-create/components/preview";
import { HistoryButtons } from "@/vendor/shadcn-create/components/history-buttons";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { useDesignSystemSearchParams } from "@/vendor/shadcn-create/lib/search-params";
import { useInstallation } from "./installation-provider";

import { interfaceLabel } from "@/components/create-interfaces";
import { WorkerPreview } from "./worker-workspace";
import {
  boardExamples,
  galleryPreviewScene,
  galleryPlugin,
  hasVisualPreview,
  previewScenes,
} from "./preview-capabilities";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/vendor/shadcn-create/styles/base-nova/ui/tabs";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/vendor/shadcn-create/styles/base-nova/ui/toggle-group";
import { Separator } from "@/vendor/shadcn-create/styles/base-nova/ui/separator";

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

const PreviewTools = () => {
  const [params, setParams] = useDesignSystemSearchParams();
  const isMobile = useIsMobile();
  const mobilePreview = params.size === 0 ? isMobile : params.size !== 100;
  return (
    <div className="builder-preview-tools">
      <HistoryButtons />
      <Separator orientation="vertical" className="mx-1 data-vertical:h-4" />
      <ToggleGroup
        aria-label="Preview device"
        size="sm"
        spacing={1}
        value={[mobilePreview ? "mobile" : "desktop"]}
        onValueChange={([device]) => {
          if (device) {
            void setParams({ size: device === "mobile" ? 390 : 100 });
          }
        }}
      >
        <ToggleGroupItem value="desktop" aria-label="Desktop preview">
          <Monitor className="size-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="mobile" aria-label="Mobile preview">
          <Smartphone className="size-4" />
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
};

const PreviewToolbar = ({
  children,
  folded,
  setFolded,
  guest,
  setGuest,
}: {
  readonly children?: ReactNode;
  readonly folded: boolean;
  readonly setFolded: (folded: boolean) => void;
  readonly guest?: boolean;
  readonly setGuest?: (guest: boolean) => void;
}) => {
  const { ui } = useInstallation();
  return (
    <header className="builder-stage-head">
      {setGuest ? (
        <fieldset aria-label="Preview identity" className="preview-identity">
          {[
            { label: "Signed in", value: false },
            { label: "Guest", value: true },
          ].map(({ label, value }) => (
            <Button
              key={label}
              variant="ghost"
              size="sm"
              aria-pressed={guest === value}
              className="aria-pressed:bg-background h-7 px-1.5 text-xs"
              onClick={() => {
                setGuest(value);
              }}
            >
              {label}
            </Button>
          ))}
        </fieldset>
      ) : (
        <div className="builder-stage-label">
          <Monitor size={16} />
          {hasVisualPreview(ui)
            ? `${interfaceLabel(ui)} preview`
            : "Worker preview"}
        </div>
      )}
      {children}
      <div className="preview-actions">
        {hasVisualPreview(ui) && <PreviewTools />}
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
      </div>
    </header>
  );
};

const shortTitles: Readonly<Record<string, string>> = {
  "preview-02": "Chat",
  "preview-tools": "Tools",
};
const library = { name: galleryPreviewScene, title: "Library" };

export const CreateSurface = () => {
  const [params, setParams] = useDesignSystemSearchParams();
  const { resolution, ui, catalog } = useInstallation();
  const { folded, setFolded, guest, setGuest, guestEnabled, supported } =
    usePreviewControls();
  const plugins = resolution?.selection.plugins;
  const galleryEnabled =
    ui === "chat" && plugins?.includes(galleryPlugin) === true;
  const stage = {
    className: "builder-stage create-stage",
    "data-folded": folded,
    "aria-label": "Application preview",
  };
  if (!hasVisualPreview(ui) || !supported) {
    return (
      <main {...stage}>
        <PreviewToolbar folded={folded} setFolded={setFolded} />
        <div className="builder-surface">
          {hasVisualPreview(ui) ? (
            <div
              role="alert"
              className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-2 overflow-y-auto rounded-2xl border p-2 text-center sm:gap-4 sm:p-6"
            >
              <h1 className="text-sm font-semibold sm:text-xl">
                This setup is not available yet.
              </h1>
              <p className="hidden sm:block">
                This preview uses Next.js and Base UI.
              </p>
              <Button
                className="shrink-0"
                onClick={() => {
                  void setParams({ base: "base", template: "next" });
                }}
              >
                Use Base UI and Next.js
              </Button>
            </div>
          ) : (
            <LiveWorker />
          )}
        </div>
      </main>
    );
  }
  const desktop =
    ui === "board" &&
    params.size <= 100 &&
    boardExamples(catalog, plugins ?? []).some(
      ({ example }) => example === "desktop"
    );
  const scenes = previewScenes[ui];
  const items = galleryEnabled ? [...scenes, library] : scenes;
  const item = items.find(({ name }) => name === params.item) ?? scenes[0];
  return (
    <Tabs
      render={<main {...stage} />}
      className="gap-0"
      value={item.name}
      onValueChange={(value) => {
        if (typeof value === "string") {
          void setParams({ item: value });
        }
      }}
    >
      <PreviewToolbar
        folded={folded}
        setFolded={setFolded}
        guest={guest}
        setGuest={guestEnabled ? setGuest : undefined}
      >
        <TabsList
          aria-label="Preview scene"
          className="preview-scenes"
          data-guest={guest}
        >
          {items.map(({ name, title }) => (
            <TabsTrigger
              value={name}
              key={name}
              aria-label={title}
              className="cursor-pointer"
            >
              <span className="scene-long">{title}</span>
              <span className="scene-short">{shortTitles[name] ?? title}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </PreviewToolbar>
      <TabsContent
        value={item.name}
        className="builder-surface data-[desktop=true]:flex-col"
        data-desktop={desktop}
      >
        {desktop && (
          <header
            aria-label="Desktop window preview"
            className="bg-muted relative flex h-9 shrink-0 items-center justify-center border-b text-xs font-medium"
          >
            <span aria-hidden="true" className="absolute start-3 flex gap-1.5">
              <span className="size-2.5 rounded-full bg-[#fc625d]" />
              <span className="size-2.5 rounded-full bg-[#fdbc40]" />
              <span className="size-2.5 rounded-full bg-[#34c749]" />
            </span>
            Board
          </header>
        )}
        <Preview
          ui={ui}
          item={item.name}
          galleryEnabled={galleryEnabled}
          guest={guest}
        />
      </TabsContent>
    </Tabs>
  );
};
