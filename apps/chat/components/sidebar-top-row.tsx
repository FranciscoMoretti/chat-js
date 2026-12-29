"use client";

import { PanelLeft } from "@/components/app-icons";

import Image from "next/image";
import chatIcon from "../app/icon.svg";

import { InternalLink } from "@/components/internal-link";
import React from "react";

import type { JSX as ReactJSX } from "react";

import { SidebarToggle } from "@/components/sidebar-toggle";
import { Button } from "@/components/ui/button";
import { config } from "@/lib/config";

import { useSidebar } from "@/components/ui/sidebar";

export const SidebarTopRow = (): ReactJSX.Element => {
  const { isMobile, openMobile, setOpenMobile, state, toggleSidebar } =
    useSidebar();
  const isExpanded = isMobile ? openMobile : state === "expanded";

  return (
    <div className="flex w-full items-center justify-between gap-2">
      {isExpanded ? (
        <InternalLink
          className="flex flex-row items-center gap-2"
          href="/"
          onNavigate={() => {
            setOpenMobile(false);
          }}
        >
          <span className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded-md p-1 text-lg font-semibold">
            <Image
              alt=""
              className="h-5 w-5"
              height={20}
              src={chatIcon}
              width={20}
            />
            {config.appName}
          </span>
        </InternalLink>
      ) : (
        <Button
          aria-label="Expand sidebar"
          className="group-hover/sidebar:bg-muted relative size-8 rounded-md"
          onClick={toggleSidebar}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <Image
            alt={config.appName}
            className="h-5 w-5 transition-opacity duration-150 group-hover/sidebar:opacity-0"
            height={20}
            src={chatIcon}
            width={20}
          />
          <PanelLeft className="absolute size-4 opacity-0 transition-opacity duration-150 group-hover/sidebar:opacity-100" />
        </Button>
      )}

      {isExpanded && (
        <SidebarToggle className="md:h-fit md:px-2" showTooltip={!isMobile} />
      )}
    </div>
  );
};
