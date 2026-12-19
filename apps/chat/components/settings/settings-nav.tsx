"use client";
import { Settings } from "@/components/app-icons";
import { ModelSettingsLink, SettingsLinks } from "@/integrations/chat/slots";
import { SettingsLink } from "@/components/settings/settings-navigation-link";
import { cn } from "@/lib/utils";

import type { ComponentProps } from "react";

const renderLink: ComponentProps<typeof SettingsLinks>["render"] = ({
  href,
  label,
  icon: Icon,
}) => (
  <SettingsLink href={href}>
    <Icon className="size-4" />
    {label}
  </SettingsLink>
);

export const SettingsNav = ({
  orientation = "vertical",
}: {
  readonly orientation?: "horizontal" | "vertical";
}) => (
  <nav
    className={cn(
      "flex gap-1 sm:overflow-auto sm:pb-2",
      orientation === "vertical" ? "w-56 flex-col" : "flex-row flex-wrap"
    )}
  >
    <SettingsLink href="/settings">
      <Settings className="size-4" />
      General
    </SettingsLink>
    <ModelSettingsLink render={renderLink} />
    <SettingsLinks render={renderLink} />
  </nav>
);
