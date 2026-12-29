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
import { HomeConversation } from "./new-conversation";

const creationRecoveryScope = (
  selected: Awaited<ReturnType<typeof getEveChatPageConversation>> | undefined
): CreationScope | undefined => {
  if (hasText(selected?.parentBranchId)) {
    return { branchId: selected.parentBranchId };
  }
  const context = projectCreationScope(selected?.initialRequest);
  if (context) {
    return { context };
  }
  return selected ? { operationId: selected.operationId } : undefined;
};

export const EveChatPage = async ({
  chatId,
}: {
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
  if (hasText(chatId) && !selected) {
    notFound();
  }
  const recoveryScope = creationRecoveryScope(selected);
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
    return (
      <EveRuntimeRoute
        id={selected.id}
        chatId={selected.chatId}
        sessionId={selected.sessionId}
        creationOperationId={selected.operationId}
        ownerId={principal.ownerId}
        title={selected.title}
      />
    );
  }

  let content = (
    <HomeConversation key={principal.ownerId} ownerId={principal.ownerId} />
  );
  if (selected) {
    content = (
      <ConversationRecovery
        firstMessage={selected.firstMessage}
        key={selected.id}
        operationId={selected.operationId}
        ownerId={principal.ownerId}
        scope={recoveryScope}
      />
    );
  }
  return (
    <section className="flex h-full min-h-0 flex-col">
      {header}
      {content}
    </section>
  );
};
