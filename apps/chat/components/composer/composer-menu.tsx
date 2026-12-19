"use client";
import { useAvailableTools } from "./tool-availability";

import { MenuButton } from "@/components/menu-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import type { ComposerControlProps } from "./control";

import { Plus } from "@/components/app-icons";

import React from "react";

import type { JSX as ReactJSX } from "react";
import {
  ComposerAttachments,
  ComposerExtensions,
} from "@/integrations/chat/slots";
import { composerControls } from "@/composer-controls";

import { composerTools } from "@/integrations/tools/composer";
import { ToolControl } from "./tool-controls";
import { getToolDisplay } from "./tool-display";

import { useIsMobile } from "@/hooks/use-mobile";

export const ComposerMenu = (
  props: ComposerControlProps & { readonly toolsDisabled?: boolean }
): ReactJSX.Element | null => {
  const mobile = useIsMobile();
  const available = useAvailableTools();
  const hasAttachments = ComposerAttachments.useHasContent();
  const hasExtensions = ComposerExtensions.useHasContent();
  const controls = composerControls.filter(
    ({
      Component,
    }: {
      readonly Component: Readonly<
        Pick<(typeof composerControls)[number]["Component"], "isAvailable">
      >;
    }) => Component.isAvailable?.(mobile, available) ?? true
  );
  const menuTools = Object.keys(composerTools).filter(
    (name) => composerTools[name]?.placement === "menu" && available.has(name)
  );
  const hasControls =
    controls.length > 0 ||
    menuTools.length > 0 ||
    hasAttachments ||
    hasExtensions;
  const toolsDisabled = props.disabled === true || props.toolsDisabled === true;
  if (!hasControls && props.selectedTool === null) {
    return null;
  }
  return (
    <DropdownMenu>
      <MenuButton
        aria-label="Composer options"
        className="h-8 gap-2 px-2 @[500px]:h-10"
        disabled={props.disabled}
        size="sm"
        variant="ghost"
      >
        <Plus className="size-4" />
        Add
      </MenuButton>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuGroup>
          <ComposerAttachments {...props} />
          {controls.map(
            ({
              id,
              Component,
            }: Readonly<Pick<(typeof composerControls)[number], "id">> & {
              readonly Component: React.JSXElementConstructor<ComposerControlProps>;
            }): React.JSX.Element => (
              <Component key={id} {...props} disabled={toolsDisabled} />
            )
          )}
          {menuTools.map((name) => (
            <ToolControl
              key={name}
              {...props}
              tool={name}
              disabled={toolsDisabled}
            />
          ))}
          <ComposerExtensions {...props} disabled={toolsDisabled} />
          {props.selectedTool !== null && (
            <>
              {hasControls && <DropdownMenuSeparator />}
              <DropdownMenuItem
                disabled={toolsDisabled}
                onClick={() => {
                  props.onToolChange(null);
                }}
              >
                Clear{" "}
                {getToolDisplay(props.selectedTool, available)?.shortName ??
                  "unavailable tool"}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
