"use client";

import { useEffect } from "react";
import type { RefObject } from "react";
import { pluginExamples } from "./preview-capabilities";
import { useInstallation } from "./installation-provider";

export const PreviewSync = ({
  iframeRef,
  guest,
}: Readonly<{
  iframeRef: RefObject<HTMLIFrameElement | null>;
  guest: boolean;
}>) => {
  const { resolution, scenario, catalog } = useInstallation();
  const installation = resolution?.selection ?? null;
  useEffect(() => {
    const iframe = iframeRef.current;
    const examples = installation
      ? pluginExamples(
          installation.app?.kind ?? "chat",
          catalog,
          installation.plugins
        )
      : undefined;
    const send = () =>
      iframe?.contentWindow?.postMessage(
        {
          type: "chatjs:create-installation",
          installation,
          examples,
          guest,
          scenario,
        },
        window.location.origin
      );
    const ready = (event: MessageEvent<{ type?: string }>) => {
      if (
        event.origin === window.location.origin &&
        event.source === iframe?.contentWindow &&
        event.data?.type === "chatjs:create-preview-ready"
      ) {
        send();
      }
    };
    send();
    iframe?.addEventListener("load", send);
    window.addEventListener("message", ready);
    return () => {
      iframe?.removeEventListener("load", send);
      window.removeEventListener("message", ready);
    };
  }, [iframeRef, installation, guest, scenario, catalog]);
  return null;
};
