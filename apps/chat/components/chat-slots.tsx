"use client";
import { defineSlot } from "@/chatjs/core/ui/slots";
import type {
  ChatActionProps,
  ChatSuggestionsProps,
  ChatMessageProps,
  ChatResponseProps,
} from "@/chatjs/core/chat/contracts";
import type { ComposerControlProps } from "@/components/composer/control";

export const SidebarSections = defineSlot<{
  readonly chatId?: string;
  readonly allowManagement?: boolean;
  readonly onProjectSelect?: (id: string) => void;
}>();
export const SidebarHeaderItems = defineSlot<{
  readonly ownerId?: string;
  readonly onChatSelect?: (id: string) => void;
}>();
export const ChatActions = defineSlot<ChatActionProps>();
export const ChatBreadcrumbs = defineSlot<{
  readonly chatId: string;
  readonly onProjectSelect?: (id: string) => void;
}>();
export const ChatHeaderActions = defineSlot<ChatActionProps>();
export const MessageResponses = defineSlot<ChatResponseProps>();
export const MessageActions = defineSlot<ChatMessageProps>();
export const ChatSuggestions = defineSlot<ChatSuggestionsProps>();
export { AccountSummary } from "./account-slots";
export const ComposerAttachments = defineSlot<ComposerControlProps>();
export const ComposerExtensions = defineSlot<ComposerControlProps>();
export const SettingsLinks = defineSlot();
export const ModelSettingsLink = defineSlot<{
  readonly surface: "sidebar" | "settings" | "picker";
}>();
