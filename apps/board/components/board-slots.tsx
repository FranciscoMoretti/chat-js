"use client";

import type { MessageView } from "@vercel/board";
import type { RefObject } from "react";
import { defineSlot } from "@/chatjs/core/ui/slots";
import type { FactoryBoardClient } from "./factory-board/board-client";
import type { BoardSearchProps } from "./factory-board/board-search-props";

export const ThreadSearch = defineSlot<BoardSearchProps>();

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
  readonly loadThreads: FactoryBoardClient["threads"];
  readonly loadThread: FactoryBoardClient["thread"];
  readonly attachmentUrl: FactoryBoardClient["attachmentUrl"];
  readonly onOpen: (message: MessageView) => void;
}>();
