"use client";

import React from "react";
import { EveChatError } from "./eve-chat-error";
import type { ReactNode } from "react";
import type { ComposerSubmission } from "@/components/composer/submission";
import { hasText } from "@/components/text-value";
import {
  ChatConversationBody,
  ChatConversationFooter,
} from "../chat/chat-conversation";
import { ChatWelcomeView } from "@/components/chat/chat-welcome-view";
import {
  MessageScroller,
  MessageScrollerProvider,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerButton,
} from "@/components/ui/message-scroller";

/** Submission owns recovery and optimistic rendering; this view only places them. */
export const NewConversationView = ({
  composer,
  contextual,
  inlineRecovery = false,
  submission,
}: {
  readonly composer: ReactNode;
  readonly contextual: boolean;
  readonly inlineRecovery?: boolean;
  readonly submission: ComposerSubmission;
}): ReactNode => {
  const { recovery } = submission;
  if (recovery && !inlineRecovery) {
    return recovery;
  }
  const input = (
    <>
      {composer}
      {!recovery && hasText(submission.error) && (
        <EveChatError message={submission.error} />
      )}
    </>
  );
  if (submission.pending || recovery) {
    return (
      <ChatConversationBody>
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="flex-1 overflow-clip">
            <MessageScrollerViewport>
              <MessageScrollerContent className="mx-auto w-full max-w-3xl">
                {recovery ?? (
                  <div className="flex flex-col gap-8 p-4">
                    {submission.preview}
                    <output className="sr-only">Sending…</output>
                  </div>
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
        <ChatConversationFooter>{input}</ChatConversationFooter>
      </ChatConversationBody>
    );
  }
  return contextual ? input : <ChatWelcomeView>{input}</ChatWelcomeView>;
};
