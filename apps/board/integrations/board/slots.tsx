"use client";

import type { MessageView } from "@vercel/board";
import type { RefObject } from "react";
import type { BoardAgentRequest, SavedAgent } from "./agents";
import type { BoardMember } from "../../lib/workspace/member";
import { defineSlot } from "@/chatjs/core/ui/slots";
import type { BoardSearchReaders } from "../../lib/board/client/search";
import type { BoardClient } from "../../lib/board/client/transport";

export const ThreadSearch = defineSlot<{
  readonly channelPrefix: string;
  readonly queryRoot: readonly string[];
  readonly channels: readonly { path: string; label: string }[];
  readonly selected?: string;
  readonly findReply: BoardSearchReaders["findReply"];
  readonly shortcuts: readonly {
    id: string;
    title: string;
    open: () => void;
  }[];
  readonly loadThreads: BoardSearchReaders["loadThreads"];
  readonly onClose: () => void;
  readonly onSelect: (
    message: Pick<MessageView, "id" | "channel"> & { target?: string }
  ) => void;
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

export const BoardDeliveryControls = defineSlot<{
  readonly request: BoardClient["request"];
  readonly channel: string;
  readonly thread?: string;
  readonly disabled: boolean;
  readonly boardOnly: boolean;
  readonly onBoardOnlyChange: (value: boolean) => void;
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

export const BoardMessageActions = defineSlot<{
  readonly message: MessageView;
  readonly actor?: string;
  readonly pending: boolean;
  readonly canReact: boolean;
  readonly onReact: (emoji: string, remove: boolean) => void;
}>();

export const BoardNotificationControls = defineSlot<{
  readonly userId: string;
}>();

export const BoardLiveEvents = defineSlot<{
  readonly workspaceId: string;
  readonly userId: string;
  readonly actor: string;
  readonly subscribe: (
    receive: (data: string) => void,
    signal: AbortSignal
  ) => void;
  readonly loadThread: BoardClient["thread"];
  readonly messageHref: (
    message: Pick<MessageView, "channel" | "id" | "re">
  ) => string;
}>();

export const BoardAgentSettings = defineSlot<{
  readonly initial: readonly SavedAgent[];
  readonly audiences: readonly {
    id: string;
    name: string;
    kind: "person" | "workspace";
  }[];
  readonly available: boolean;
  readonly request?: BoardAgentRequest;
}>();

export const BoardSidebarAgents = defineSlot<{
  readonly agents: readonly BoardMember[];
  readonly active?: string;
  readonly onOpen: (agent: BoardMember) => void;
  readonly onTasks: (agent: BoardMember) => void;
  readonly onManage?: () => void;
  readonly manageHref?: string;
}>();
