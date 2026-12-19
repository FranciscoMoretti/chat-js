"use client";
import { connectorResult } from "./result-view";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ComposerExtensions, SettingsLinks } from "@/integrations/chat/slots";
import { ConnectorsControl } from "./composer";
import { Plug } from "lucide-react";

export const appUi = definePlugin({
  id: "mcp",
  toolResults: [connectorResult],
  slots: [
    slot(ComposerExtensions, ConnectorsControl),
    slot(SettingsLinks, ({ render }) =>
      render({ icon: Plug, href: "/settings/connectors", label: "Connectors" })
    ),
  ],
});
