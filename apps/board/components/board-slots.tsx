"use client";

import type { MessageView } from "@vercel/board";
import type { RefObject } from "react";
import { defineSlot } from "@/chatjs/core/ui/slots";
import type { BoardClient } from "./board/client";

export const ThreadSearch = defineSlot<{
  readonly queryRoot: readonly string[];
  readonly channels: readonly { path: string; label: string }[];
  readonly selected?: string;
  readonly loadThreads: BoardClient["threads"];
  readonly onClose: () => void;
  readonly onSelect: (message: Pick<MessageView, "id" | "channel">) => void;
}>();

export const BoardThreadTitle = defineSlot<{
  readonly root: MessageView;
  readonly preview?: boolean;
}>();

export const AgentReplyActions = defineSlot<{
  readonly root: MessageView;
  readonly reply: MessageView;
  readonly preview?: boolean;
  readonly onSuggest: (text: string) => void;
}>();

export const BoardAttachmentControls = defineSlot<{
  readonly target: RefObject<HTMLDivElement | null>;
  readonly disabled: boolean;
  readonly maxFiles: number;
  readonly maxBytes: number;
  readonly count: number;
  readonly onFiles: (files: readonly File[], error?: string) => void;
}>();

export const BoardChannelActions = defineSlot<{
  readonly channel: string;
  readonly queryRoot: readonly string[];
  readonly loadThreads: BoardClient["threads"];
  readonly loadThread: BoardClient["thread"];
  readonly attachmentUrl: BoardClient["attachmentUrl"];
  readonly onOpen: (message: MessageView) => void;
}>();
