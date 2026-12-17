"use client";

import type { RefObject } from "react";
import { defineSlot } from "@/chatjs/core/ui/slots";
import type { BoardSearchProps } from "./factory-board/board-search-props";

export const ThreadSearch = defineSlot<BoardSearchProps>();

export const BoardAttachmentControls = defineSlot<{
  readonly target: RefObject<HTMLDivElement | null>;
  readonly disabled: boolean;
  readonly maxFiles: number;
  readonly maxBytes: number;
  readonly count: number;
  readonly onFiles: (files: readonly File[], error?: string) => void;
}>();
