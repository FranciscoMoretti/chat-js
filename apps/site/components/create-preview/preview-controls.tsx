"use client";

import { createContext, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Tooltip, TooltipTrigger, TooltipContent } from "./ui/base/tooltip";
import { Eye } from "lucide-react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { useDesignSystemSearchParams } from "@/vendor/shadcn-create/lib/search-params";
import { isUiBase } from "../../../../packages/registry/ui-bases";
import { useInstallation } from "./installation-provider";
import { catalogItemAddress } from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import {
  boardExample,
  galleryPlugin,
  galleryPreviewScene,
} from "./preview-capabilities";

const useControls = () => {
  const { resolution, ui } = useInstallation();
  const [params, setParams] = useDesignSystemSearchParams();
  const supported = isUiBase(params.base) && params.template === "next";
  const guestEnabled =
    supported &&
    ui === "chat" &&
    resolution?.selection.plugins.includes("guest-chat") === true;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [folded, setFolded] = useState(false);
  const [guest, setGuest] = useState(false);
  if (guest && !guestEnabled) {
    setGuest(false);
  }
  return useMemo(
    () => ({
      iframeRef,
      folded,
      setFolded,
      guest,
      setGuest,
      guestEnabled,
      supported,
      ui,
      showExample: (source: string) => {
        setFolded(false);
        if (ui === "chat") {
          setGuest(false);
          void setParams({ item: galleryPreviewScene });
          return;
        }
        iframeRef.current?.contentWindow?.postMessage(
          { type: "chatjs:create-show-example", source },
          window.location.origin
        );
      },
    }),
    [folded, guest, guestEnabled, supported, ui, setParams]
  );
};

const Controls = createContext<ReturnType<typeof useControls> | null>(null);

export const PreviewControlsProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const value = useControls();
  return <Controls value={value}>{children}</Controls>;
};

export const usePreviewControls = () => {
  const controls = useContext(Controls);
  if (!controls) {
    throw new Error("Preview controls require PreviewControlsProvider");
  }
  return controls;
};

export const PluginPreviewButton = ({
  item,
  checked,
}: {
  checked: boolean;
  item: InstallationCatalogItem;
}) => {
  const { showExample, supported, ui } = usePreviewControls();
  const source = catalogItemAddress(item);
  const example = boardExample(item);
  const available =
    ui === "board"
      ? example !== undefined && example !== "desktop"
      : ui === "chat" && source === galleryPlugin;
  if (!supported || !available || item.definition?.kind !== "plugin") {
    return null;
  }
  // Keep the title and description width constant when the eye appears.
  if (!checked) {
    return <span className="size-7" aria-hidden="true" />;
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            className="text-muted-foreground hover:text-foreground relative size-7"
            type="button"
            size="icon"
            variant="ghost"
          />
        }
        aria-label={`Show ${item.title} in preview`}
        onClick={() => {
          showExample(source);
        }}
      >
        <Eye className="size-4" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent
        className="rounded-md px-2.5 py-1.5 text-xs shadow-sm"
        side="bottom"
      >
        Show in preview
      </TooltipContent>
    </Tooltip>
  );
};
