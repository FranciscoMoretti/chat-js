"use client";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { PreviewDefinition, Scene } from "../create-project";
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
import { previewFor, visibleScenes } from "./preview-capabilities";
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
  const preview = previewFor(ui);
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
          {preview ? `${interfaceLabel(ui)} preview` : "Worker preview"}
        </div>
      )}
      {children}
      <div className="preview-actions">
        {preview && <PreviewTools />}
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

const usePreviewScene = (
  preview: PreviewDefinition | undefined,
  plugins: readonly string[]
) => {
  const [params, setParams] = useDesignSystemSearchParams();
  const items = preview ? visibleScenes(preview, plugins) : [];
  const selected = preview?.scenes.find(({ name }) => name === params.item);
  const [lastScene, setLastScene] = useState<Scene | undefined>(
    selected?.plugin === undefined ? selected : undefined
  );
  // An interface can display its default while the URL names another
  // interface's scene. Only an explicit selection changes the return tab.
  if (selected && selected.plugin === undefined && lastScene !== selected) {
    setLastScene(selected);
  }
  // Disabling a plugin must return directly to the previous scene. Even one
  // intermediate navigation to the default conversation discards its draft.
  const disabled = selected !== undefined && !items.includes(selected);
  const fallback =
    lastScene && items.includes(lastScene) ? lastScene : preview?.scenes[0];
  const item = disabled ? fallback : (selected ?? preview?.scenes[0]);
  useEffect(() => {
    if (disabled && item) {
      void setParams({ item: item.name }, { history: "replace" });
    }
  }, [disabled, item, setParams]);
  return { items, item, params, setParams };
};

export const CreateSurface = () => {
  const { resolution, ui, activeSelection } = useInstallation();
  const { folded, setFolded, guest, setGuest, guestEnabled, supported } =
    usePreviewControls();
  const preview = previewFor(ui);
  const { items, item, params, setParams } = usePreviewScene(
    supported ? preview : undefined,
    resolution?.selection.plugins ?? []
  );
  const stage = {
    className: "builder-stage create-stage",
    "data-folded": folded,
    "aria-label": "Application preview",
  };
  if (!preview || !item) {
    return (
      <main {...stage}>
        <PreviewToolbar folded={folded} setFolded={setFolded} />
        <div className="builder-surface">
          {preview ? (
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
    preview.desktopFrame === true &&
    params.size <= 100 &&
    activeSelection?.targets?.includes("electron") === true;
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
          {items.map(({ name, title, shortTitle }) => (
            <TabsTrigger
              value={name}
              key={name}
              aria-label={title}
              className="cursor-pointer"
            >
              <span className="scene-long">{title}</span>
              <span className="scene-short">{shortTitle ?? title}</span>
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
            {interfaceLabel(ui)}
          </header>
        )}
        <Preview enabled={items} item={item.name} guest={guest} />
      </TabsContent>
    </Tabs>
  );
};
