"use client";

import type { MessageView } from "@vercel/board";
import { defineSlot } from "@/chatjs/core/ui/slots";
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
