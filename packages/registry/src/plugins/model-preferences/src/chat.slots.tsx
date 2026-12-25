"use client";

import type { ModelSettingsLink as Target } from "@/integrations/chat/slots";
import { Cpu } from "lucide-react";
import type { ComponentProps } from "react";

export const ModelSettingsLink = ({ render }: ComponentProps<typeof Target>) =>
  render({ icon: Cpu, href: "/settings/models", label: "Models" });
