"use client";

import type { ComponentProps, ReactNode } from "react";
import { ChatWelcomeView } from "./chat-welcome-view";
import { ChatMessageList } from "./chat-message-list";
import {
  ChatConversation,
  ChatConversationBody,
  ChatConversationFooter,
} from "./chat-conversation";
import { EveThinkingMessage } from "../eve/eve-thinking-message";
import {
  MessageScroller,
  MessageScrollerProvider,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerButton,
} from "@/components/ui/message-scroller";

import { ChatHeaderView } from "../chat-header-view";
import { EveChatHeader } from "../eve/eve-chat-header";
import { ChatSuggestions } from "../chat-slots";
import type { ChatSuggestionsProps } from "@/chatjs/core/chat/contracts";
import type { ReadonlyEveMessage } from "@/lib/eve/readonly-message-types";

export type ConversationHeader = ComponentProps<typeof EveChatHeader>;
type Transcript = Omit<
  ComponentProps<typeof ChatMessageList>,
  "suggestions" | "onEdit"
> & {
  readonly suggestions?: Omit<ChatSuggestionsProps, "disabled">;
  readonly onEdit?: (
    message: ReadonlyEveMessage,
    response?: ReadonlyEveMessage
  ) => void;
};

// An edit inherits the first answer within this turn, never a later user's reply.
const editResponse = (
  messages: readonly ReadonlyEveMessage[],
  message: ReadonlyEveMessage
) => {
  const index = messages.findIndex((item) => item.id === message.id);
  const following = index === -1 ? [] : messages.slice(index + 1);
  const nextUser = following.findIndex((item) => item.role === "user");
  return following
    .slice(0, nextUser === -1 ? following.length : nextUser)
    .find((item) => item.role === "assistant");
};

const TranscriptView = ({ suggestions, onEdit, ...props }: Transcript) => {
  const disabled = props.actionsDisabled ?? props.disabled;
  return (
    <ChatMessageList
      {...props}
      onEdit={
        onEdit && !props.isReadonly
          ? (message) => {
              onEdit(message, editResponse(props.messages, message));
            }
          : undefined
      }
      suggestions={
        suggestions &&
        !props.isReadonly && (
          <ChatSuggestions {...suggestions} disabled={disabled} />
        )
      }
    />
  );
};

/** Shared message-list layout. Runtime-owned recovery and composer
 * controllers occupy fixed slots; callers cannot replace message rendering. */
export const ChatConversationScreen = ({
  branchId,
  welcome = false,
  header,
  messageList,
  status,
  composer,
  notices,
  leading,
  trailing,
}: {
  readonly branchId: string;
  readonly welcome?: boolean;
  readonly header?: ConversationHeader;
  readonly messageList: Transcript;
  readonly status: string;
  readonly composer: ReactNode;
  readonly notices?: ReactNode;
  readonly leading?: ReactNode;
  readonly trailing?: ReactNode;
}) => (
  <ChatConversation>
    {header ? (
      <EveChatHeader {...header} />
    ) : (
      <ChatHeaderView breadcrumb={null} />
    )}
    {welcome ? (
      <ChatWelcomeView>
        {composer}
        {notices}
      </ChatWelcomeView>
    ) : (
      <ChatConversationBody>
        <MessageScrollerProvider autoScroll key={branchId}>
          <MessageScroller className="flex-1">
            <MessageScrollerViewport preserveScrollOnPrepend>
              <MessageScrollerContent className="mx-auto w-full max-w-3xl p-4">
                {leading}
                <TranscriptView {...messageList} />
                <EveThinkingMessage
                  messages={messageList.messages}
                  status={status}
                />
                {trailing}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
        <ChatConversationFooter>
          {notices}
          {composer}
        </ChatConversationFooter>
      </ChatConversationBody>
    )}
  </ChatConversation>
);
