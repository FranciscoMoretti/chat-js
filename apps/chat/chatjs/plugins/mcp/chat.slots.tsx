"use client";

import type { SettingsLinks as Target } from "@/integrations/chat/slots";
import { Plug } from "lucide-react";
import type { ComponentProps } from "react";

export { ConnectorsControl as ComposerExtensions } from "./composer";

export const SettingsLinks = ({ render }: ComponentProps<typeof Target>) =>
  render({ icon: Plug, href: "/settings/connectors", label: "Connectors" });
