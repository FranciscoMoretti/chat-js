import { cookies, headers } from "next/headers";
import React, { Suspense } from "react";

import { getChatModels } from "@/app/actions/get-chat-models";
import { sidebarRuntime } from "@/components/chat/sidebar-runtime";
import { ConnectedChatApplication } from "@/components/chat/connected-chat-application";
import { ChatLoadingShell } from "@/components/chat-loading-shell";
import { EveRuntimeProvider } from "@/components/eve/eve-runtime-provider";
import {
  getConfiguredWebChatModel,
  getDefaultWebChatModelId,
} from "@/lib/ai/web-chat-models";
import { isPlaywrightTestEnvironment } from "@/lib/constants";
import { resolveEvePrincipal } from "@/lib/eve/principal";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";
import { ChatModelsProvider } from "@/providers/chat-models-provider";
import { DefaultModelProvider } from "@/providers/default-model-provider";
import { SessionProvider, SessionSeed } from "@/providers/session-provider";
import { TRPCReactProvider } from "@/trpc/react";
import { HydrateClient } from "@/trpc/server";

import { getAppSession } from "@/lib/auth";

const ChatLayoutDynamic = async ({
  children,
}: {
  readonly children: ReadonlyReactNode;
}): Promise<React.JSX.Element> => {
  const [cookieStore, headersRes, chatModels] = await Promise.all([
    cookies(),
    headers(),
    getChatModels(),
  ]);
  const session = isPlaywrightTestEnvironment
    ? null
    : await getAppSession({ headers: headersRes });
  const principal = isPlaywrightTestEnvironment
    ? null
    : await resolveEvePrincipal(headersRes);

  const cookieModel = cookieStore.get("chat-model")?.value;

  const defaultModel =
    chatModels.find((model) => model.id === cookieModel)?.id ??
    getDefaultWebChatModelId(chatModels) ??
    getConfiguredWebChatModel();

  return (
    <HydrateClient>
      <SessionSeed session={session} />

      <ChatModelsProvider models={chatModels}>
        <DefaultModelProvider defaultModel={defaultModel}>
          <EveRuntimeProvider
            key={principal?.ownerId ?? "anonymous"}
            ownerId={principal?.ownerId}
          >
            {children}
          </EveRuntimeProvider>
        </DefaultModelProvider>
      </ChatModelsProvider>
    </HydrateClient>
  );
};

const ChatLayout = async ({
  children,
}: {
  readonly children: ReadonlyReactNode;
}): Promise<React.JSX.Element> => {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value === "true";

  return (
    <TRPCReactProvider>
      <SessionProvider>
        <ConnectedChatApplication
          defaultOpen={defaultOpen}
          sidebar={sidebarRuntime()}
        >
          <Suspense fallback={<ChatLoadingShell />}>
            <ChatLayoutDynamic>{children}</ChatLayoutDynamic>
          </Suspense>
        </ConnectedChatApplication>
      </SessionProvider>
    </TRPCReactProvider>
  );
};
export default ChatLayout;
