"use client";

import { usePathname } from "next/navigation";
import type { JSX, ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Composer } from "./composer/composer";
import {
  ChatConversation,
  ChatConversationBody,
  ChatConversationFooter,
} from "./chat/chat-conversation";
import { ChatHeader } from "./chat/chat-header";
import { ChatWelcomeView } from "./chat/chat-welcome-view";

const inactive = (): void => {
  // The loading form is inert.
};

export const TranscriptSkeleton = (): JSX.Element => (
  <div className="space-y-8" aria-hidden="true">
    <Skeleton className="ml-auto h-14 w-2/3 max-w-lg rounded-2xl" />
    <div className="space-y-3">
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  </div>
);

export const ChatLoadingShell = ({
  children,
  header,
}: {
  readonly children?: ReactNode;
  readonly header?: ReactNode;
}): JSX.Element => {
  const home = usePathname() === "/";
  const composer = (
    <div inert aria-hidden="true">
      <Composer
        draft=""
        readOnly
        disabled
        onDraftChange={inactive}
        onSubmit={inactive}
        tools={
          <Skeleton className="bg-foreground/5 h-8 w-40 rounded-lg @[500px]:h-10" />
        }
      />
    </div>
  );
  return (
    <ChatConversation aria-busy="true" aria-label="Loading conversation">
      {header ?? (
        <ChatHeader>
          <Skeleton className="h-5 w-36" />
          <Skeleton className="size-8" />
        </ChatHeader>
      )}
      {home ? (
        <ChatWelcomeView>{composer}</ChatWelcomeView>
      ) : (
        <ChatConversationBody>
          <div className="mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-hidden p-4">
            {children === false ||
            children === null ||
            children === undefined ? (
              <TranscriptSkeleton />
            ) : (
              children
            )}
          </div>
          <ChatConversationFooter>{composer}</ChatConversationFooter>
        </ChatConversationBody>
      )}
    </ChatConversation>
  );
};
