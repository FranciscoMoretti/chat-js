"use client";
import { defineSlot } from "@/chatjs/core/ui/slots";
import type {
  ChatActionProps,
  ChatSuggestionsProps,
  ChatMessageProps,
  ChatResponseProps,
} from "@/chatjs/core/chat/contracts";
import type { ComposerControlProps } from "@/components/composer/control";

import type { ComponentType, ReactElement, ReactNode } from "react";
import type { Route } from "next";

interface Action {
  readonly label: string;
  readonly icon: ComponentType<{ className?: string; size?: number }>;
}
interface LinkAction extends Action {
  readonly href: Route;
}
type SidebarAction =
  | LinkAction
  | (Action & { readonly shortcut?: string } & (
        | { readonly onSelect: () => void }
        | {
            readonly wrapTrigger: (
              trigger: ReactElement<{ children?: ReactNode }>
            ) => ReactElement | null;
          }
      ));
export interface MessageActionItem extends Action {
  readonly id: string;
  readonly onSelect: () => void;
  readonly pressed?: boolean;
  readonly disabled?: boolean;
}
interface LinkProps {
  readonly render: (link: LinkAction) => ReactElement | null;
}

export const SidebarSections = defineSlot<{
  readonly chatId?: string;
  readonly allowManagement?: boolean;
  readonly onProjectSelect?: (id: string) => void;
}>();
export const SidebarActions = defineSlot<{
  readonly render: (action: SidebarAction) => ReactElement | null;
  readonly ownerId?: string;
  readonly onChatSelect: (id: string) => void;
}>();
export const ChatActions = defineSlot<ChatActionProps>();
export const ChatBreadcrumbs = defineSlot<{
  readonly chatId: string;
  readonly onProjectSelect?: (id: string) => void;
}>();
export const ChatHeaderActions = defineSlot<ChatActionProps>();
export const MessageResponses = defineSlot<ChatResponseProps>();
export const MessageActions = defineSlot<
  ChatMessageProps & {
    readonly render: (action: MessageActionItem) => ReactElement | null;
  }
>();
export const ChatSuggestions = defineSlot<ChatSuggestionsProps>();
export const ComposerAttachments = defineSlot<ComposerControlProps>();
export const ComposerExtensions = defineSlot<ComposerControlProps>();
export const SettingsLinks = defineSlot<LinkProps>();
export const ModelSettingsLink = defineSlot<LinkProps>();
