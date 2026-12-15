"use client";
import React, { useState } from "react";
import type { ConversationPage } from "@/components/eve/eve-history-list";
import { ChatHeaderView } from "@/components/chat-header-view";
import { cn } from "@/lib/utils";
import { NewConversation } from "@/components/eve/new-conversation";
import {
  ConversationList,
  useConversationHistory,
} from "@/components/eve/eve-history-list";

export const ConversationWorkspace = ({
  ownerId,
  creationInput,
  initialPage,
  children,
  empty,
}: {
  readonly ownerId: string;
  readonly creationInput: Readonly<{ projectId?: string }>;
  readonly initialPage: ConversationPage;
  readonly children: React.ReactNode;
  readonly empty: React.ReactNode;
}): React.JSX.Element => {
  const [sending, setSending] = useState(false);
  const history = useConversationHistory({
    ownerId,
    input: creationInput,
    initialPage,
  });
  const shouldCenter =
    history.data?.pages.every(
      (page: Readonly<{ items: readonly unknown[] }>) => page.items.length === 0
    ) ?? false;
  const contentPosition = shouldCenter ? "row-start-2" : "mt-4";
  return (
    <section className="@container flex h-full min-h-0 flex-col">
      <ChatHeaderView breadcrumb={null} />
      <div className="flex flex-1 justify-center overflow-y-auto">
        <div
          className={cn(
            "mx-auto flex h-full min-h-0 w-full flex-col p-2 md:max-w-3xl @[500px]:px-4 @[500px]:pb-4 @[500px]:md:pb-6",
            shouldCenter && !sending && "grid grid-rows-[1fr_auto_1fr]"
          )}
        >
          <div
            className={cn(
              "space-y-4",
              sending ? "flex min-h-0 flex-1 flex-col" : contentPosition
            )}
          >
            {!sending && children}
            <NewConversation
              ownerId={ownerId}
              creationInput={creationInput}
              onPendingChange={setSending}
            />
          </div>
          <div
            className={cn(
              sending && "hidden",
              shouldCenter ? "row-start-3 mt-6" : "mt-4 min-h-0 flex-1"
            )}
          >
            <ConversationList history={history} variant="list" empty={empty} />
          </div>
        </div>
      </div>
    </section>
  );
};
