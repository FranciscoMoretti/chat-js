"use client";
import { useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { useIsMobile } from "../../../chat/hooks/use-mobile";
import { isUiBase } from "../../../../packages/registry/ui-bases";
import { Preview } from "@/vendor/shadcn-create/components/preview";
import { HistoryButtons } from "@/vendor/shadcn-create/components/history-buttons";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { useDesignSystemSearchParams } from "@/vendor/shadcn-create/lib/search-params";
import { useInstallation } from "./installation-provider";

export const CreateSurface = () => {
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

export const PreviewTools = () => {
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
