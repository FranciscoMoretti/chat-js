"use client";

import type { ReactNode } from "react";
import type { ReadonlyEveMessage } from "@/lib/eve/readonly-message-types";
import { ChatMessageList } from "@/components/chat/chat-message-list";
import { TranscriptViewport } from "@/components/chat/transcript-viewport";

export interface ChatTranscriptProps {
  readonly messages: readonly ReadonlyEveMessage[];
  readonly modelId?: string;
  readonly showLastActions?: boolean;
  readonly children?: ReactNode;
}

/** Display only. Callers supply messages already safe for the viewer. */
export const ChatTranscript = ({
  messages,
  modelId,
  showLastActions = false,
  children,
}: ChatTranscriptProps) => (
  <TranscriptViewport>
    <ChatMessageList
      isReadonly
      disabled={!showLastActions}
      messages={messages}
      modelForMessage={() => modelId}
    />
    {children}
  </TranscriptViewport>
);
