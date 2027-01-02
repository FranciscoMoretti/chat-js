import { rootChatId } from "@/chatjs/core/chat/contracts";
import { loadChatBootstrap } from "@/lib/conversations/chat-bootstrap";
import { hasText } from "@/components/text-value";
import { projectCreationScope } from "@/lib/conversations/project-creation";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { JSX as ReactJSX } from "react";
import { z } from "zod";

import { ChatHeaderView } from "@/components/chat-header-view";
import { getEveChatPageConversation } from "@/lib/db/eve-queries";
import type { CreationScope } from "@/lib/conversations/pending-create";
import { resolveEvePrincipal } from "@/lib/eve/principal";

import { TurnModelPicker } from "@/chatjs/generated/installed-turn-models";
import { SignedOutScreen } from "@/integrations/auth/signed-out";
import { ConversationRecovery } from "./conversation-recovery";
import { EveRuntimeRoute } from "./eve-runtime-provider";
import {
  HomeConversation,
  LocalCreation,
  NewConversation,
} from "./new-conversation";

type PageConversation = Awaited<ReturnType<typeof getEveChatPageConversation>>;

const creationRecoveryScope = (
  selected: NonNullable<PageConversation>
): CreationScope => {
  if (hasText(selected.parentBranchId)) {
    return { branchId: selected.parentBranchId };
  }
  const context = projectCreationScope(selected.initialRequest);
  if (context) {
    return { context };
  }
  return { operationId: selected.operationId };
};

const creationContent = (
  ownerId: string,
  routeId: string | undefined,
  selected: PageConversation | undefined
): ReactJSX.Element => {
  if (!selected) {
    return hasText(routeId) ? (
      <LocalCreation key={routeId} ownerId={ownerId} chatId={routeId} />
    ) : (
      <HomeConversation key={ownerId} ownerId={ownerId} />
    );
  }
  const scope = creationRecoveryScope(selected);
  if (
    hasText(scope.operationId) &&
    rootChatId(ownerId, scope.operationId) === routeId
  ) {
    return (
      <NewConversation
        key={selected.operationId}
        ownerId={ownerId}
        resume={{
          operationId: selected.operationId,
          firstMessage: selected.firstMessage,
        }}
      />
    );
  }
  return (
    <ConversationRecovery
      firstMessage={selected.firstMessage}
      key={selected.id}
      operationId={selected.operationId}
      ownerId={ownerId}
      scope={scope}
    />
  );
};

export const EveChatPage = async ({
  chatId,
  branch = null,
}: {
  readonly branch?: string | null;
  readonly chatId?: string;
}): Promise<ReactJSX.Element> => {
  const principal = await resolveEvePrincipal(await headers());
  if (!principal) {
    if (hasText(chatId)) {
      redirect("/");
    }
    if (!SignedOutScreen) {
      redirect("/login");
    }
    return <SignedOutScreen Picker={TurnModelPicker} />;
  }
  if (hasText(chatId) && !z.uuid().safeParse(chatId).success) {
    notFound();
  }
  const selected = hasText(chatId)
    ? await getEveChatPageConversation(principal.ownerId, chatId)
    : undefined;
  if (
    hasText(chatId) &&
    !selected &&
    !z.uuid({ version: "v5" }).safeParse(chatId).success
  ) {
    notFound();
  }
  const header = (
    <ChatHeaderView
      breadcrumb={
        selected ? (
          <h1 className="ml-2 truncate text-sm font-medium">
            {selected.title ?? selected.firstMessage.slice(0, 100)}
          </h1>
        ) : null
      }
    />
  );
  if (hasText(selected?.sessionId) && selected.state === "bound") {
    const bootstrap = await loadChatBootstrap({
      ownerId: principal.ownerId,
      chatId: selected.chatId,
      routeId: chatId ?? selected.chatId,
      branch,
    });
    return (
      <EveRuntimeRoute
        bootstrap={bootstrap}
        id={selected.id}
        chatId={selected.chatId}
        sessionId={selected.sessionId}
        creationOperationId={selected.operationId}
        ownerId={principal.ownerId}
        title={selected.title}
      />
    );
  }

  return (
    <section className="flex h-full min-h-0 flex-col">
      {header}
      {creationContent(principal.ownerId, chatId, selected)}
    </section>
  );
};
