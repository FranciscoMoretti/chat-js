import React, { Suspense } from "react";

import { ChatLoadingShell } from "@/components/chat-loading-shell";
import { EveChatPage } from "@/components/eve/eve-chat-page";

const ConversationPage = async ({
  params,
  searchParams,
}: {
  readonly searchParams?: Promise<
    Record<string, string | string[] | undefined>
  >;
  readonly params: Readonly<
    Promise<{
      readonly chatId: string;
    }>
  >;
}): Promise<React.JSX.Element> => {
  const { chatId } = await params;
  const query = await searchParams;
  const branch = query?.branch;
  return (
    <EveChatPage
      chatId={chatId}
      branch={typeof branch === "string" ? branch : null}
    />
  );
};

const ChatPageRoute = ({
  params,
  searchParams,
}: {
  readonly searchParams?: Promise<
    Record<string, string | string[] | undefined>
  >;
  readonly params: Readonly<
    Promise<{
      readonly chatId: string;
    }>
  >;
}): React.JSX.Element => (
  <Suspense fallback={<ChatLoadingShell />}>
    <ConversationPage params={params} searchParams={searchParams} />
  </Suspense>
);
export default ChatPageRoute;
