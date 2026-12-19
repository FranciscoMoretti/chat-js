"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { ModelSettingsLink } from "@/integrations/chat/slots";
import { Cpu } from "lucide-react";

export const appUi = definePlugin({
  id: "model-preferences",
  slots: [
    slot(ModelSettingsLink, ({ render }) =>
      render({ icon: Cpu, href: "/settings/models", label: "Models" })
    ),
  ],
});
